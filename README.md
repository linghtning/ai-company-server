# ai-company-server

微信小程序客服消息 → NestJS 中转 → Dify 知识库回复，并把聊天入库、整理成客户需求单。

当前仓库**没有**接入真实微信或 Dify。默认 `WECHAT_MODE=stub`、`DIFY_MODE=stub`，没有真实密钥也能在本机跑通消息中转、入库、需求提取和轻量中台。拿到真实密钥后，再按下文切换到 `live`。

## 技术栈

- Node.js + pnpm + NestJS
- Prisma + PostgreSQL
- Docker Compose：PostgreSQL 16 + Redis 7
- Redis：消息去重、OpenID ↔ Dify `conversation_id`、会话最后活跃时间
- 轻量中台：需求看板、知识库上传（不必安装 Vue Pure Admin）

## 虚构测试资料

本地 stub 回复依据 [`docs/qinghe-workshop-knowledge.md`](docs/qinghe-workshop-knowledge.md)。这是虚构小公司「青禾工坊」的产品介绍、价格区间和常见售后，可在接入 Dify 后上传到知识库。

## 本地启动

需要 Node.js 20+、pnpm。推荐用 Docker 启动 PostgreSQL 和 Redis。本机 `5432` 若已被占用，Compose 把 PostgreSQL 映射到宿主机 **5433**，应用默认也连 5433。

```bash
cp .env.example .env
docker compose up -d
pnpm install
pnpm prisma:migrate
pnpm start:dev
```

服务默认监听 `http://127.0.0.1:3000`。

- 需求看板：http://127.0.0.1:3000/admin
- 知识库管理：http://127.0.0.1:3000/admin/knowledge

`.env.example` 里的 Token 是本地占位值 `local-dev-token`，不是微信后台的真实 Token。不要把真实 AppSecret 或 Dify Key 写进仓库。

没有 Docker 时，也可以自行在 5433 启动 PostgreSQL、在 6379 启动 Redis，并保证 `DATABASE_URL` 指向 5433。

### 用 curl 测 stub 链路

另开一个终端：

```bash
pnpm smoke
```

脚本会依次检查：

1. `GET /health`（含 PostgreSQL）
2. `GET /wechat` 签名校验并原样返回 `echostr`
3. 错误签名返回 403
4. `POST /wechat` 立刻返回 `success`
5. 同一 `MsgId` 再推一次不会产生第二条回复
6. 同一 OpenID 的第二轮对话复用 Redis 中的 `conversation_id`
7. 客户消息和 AI 回复入库，Redis 写入最后活跃时间
8. 提取需求单，看板可改跟进状态
9. 无 Dify 密钥时知识库上传保存到本地并返回成功
10. 转人工后立即生成需求单

若把 `SESSION_SILENCE_MS` 调到 5000 及以下再启动服务，smoke 还会等待静默扫描并检查需求单。

查看 stub 发出的客服文本和会话映射：

```bash
curl -s http://127.0.0.1:3000/dev/status
curl -s http://127.0.0.1:3000/dev/outbox
curl -s http://127.0.0.1:3000/dev/conversations/openid_local_tester
curl -s http://127.0.0.1:3000/dev/sessions/openid_local_tester
```

`/dev/*` 只用于本地检查。准备对外暴露服务时，把 `ENABLE_DEV_ENDPOINTS` 设为 `false`。

### 单元测试

```bash
pnpm test
```

## 阶段二行为

1. 客户发消息和 AI 回复写入 `chat_sessions`、`chat_messages`。
2. 每次入库后更新 Redis `session:last_active:{sessionId}`。
3. 会话静默超过 `SESSION_SILENCE_MS`（默认 5 分钟），或客户提出转人工后，本地 stub 工作流提取意向度、需求摘要、联系方式、建议跟进动作，写入 `demand_tickets`。
4. 需求看板按高 / 中 / 低意向展示卡片，可查看原始聊天并标记跟进状态。
5. 知识库管理页可上传文件。没有 Dify 密钥或 Dataset ID 时，文件保存到 `uploads/knowledge/` 并返回成功。

## 接口说明

| 方法 | 路径 | 作用 |
| --- | --- | --- |
| GET | `/wechat` | 微信服务器有效性验证。校验 `signature` 后原样返回 `echostr`。 |
| POST | `/wechat` | 接收小程序客服消息。先验签，再用 Redis 按 `MsgId` 去重，回包 `success`，随后异步调用 Dify，并通过客服接口把纯文本发回用户。 |
| GET | `/health` | 进程、Redis 与 PostgreSQL 健康检查。 |
| GET | `/admin` | 客户需求看板。 |
| GET | `/admin/knowledge` | 知识库管理页。 |
| GET | `/admin/api/tickets` | 需求单列表。 |
| GET | `/admin/api/tickets/:id` | 需求单详情和原始聊天。 |
| PATCH | `/admin/api/tickets/:id` | 更新跟进状态。 |
| POST | `/admin/api/knowledge` | 上传知识库文件。 |

明文模式支持 JSON 和 XML。若配置了 `WECHAT_ENCODING_AES_KEY` 且推送为安全模式，会校验 `msg_signature` 并解密 `Encrypt`。

处理顺序：验签 → Redis `SET NX` 去重 → 立即返回 `success` → 后台读取/写入 `dify:conv:{openid}` → 调用 Dify → 入库 → 调用微信客服发文本。去重放在回包前，是因为 Redis 操作是毫秒级，并且能挡住微信重试造成的重复回复。

## 环境变量

见 [`.env.example`](.env.example)。

| 变量 | 含义 |
| --- | --- |
| `WECHAT_MODE` / `DIFY_MODE` | `stub` 或 `live` |
| `WECHAT_APP_ID` / `WECHAT_APP_SECRET` / `WECHAT_TOKEN` | 小程序凭证与消息推送 Token |
| `WECHAT_ENCODING_AES_KEY` | 安全模式可选 |
| `DIFY_API_BASE_URL` / `DIFY_API_KEY` | Dify 应用 API，Base URL 需包含 `/v1` |
| `DIFY_DATASET_ID` | 可选。有真实知识库时用于上传文件 |
| `REDIS_URL` | Redis 连接串 |
| `DATABASE_URL` | PostgreSQL 连接串，默认 `127.0.0.1:5433` |
| `SESSION_SILENCE_MS` | 静默多久后提取需求单，默认 300000 |
| `SESSION_SCAN_INTERVAL_MS` | 静默扫描间隔，默认 5000 |

## 真实联调（需要你提供密钥和真机）

下面这些步骤目前**还没有做**，因为仓库和本地环境都没有真实微信/Dify 凭证。

1. 在 Dify 创建聊天助手或 Chatflow，上传 `docs/qinghe-workshop-knowledge.md` 到知识库并关联到该应用。
2. 复制 Dify 应用 API 地址和 API Key，写入本机 `.env`：`DIFY_MODE=live`，填写 `DIFY_API_BASE_URL`、`DIFY_API_KEY`。若要用中台上传到真实知识库，再填写 `DIFY_DATASET_ID`。
3. 在微信公众平台拿到小程序 `AppID`、`AppSecret`，写入 `.env`：`WECHAT_MODE=live`。
4. 准备一台公网可访问、微信要求的 80 或 443 端口服务。本地 `localhost` 不能直接填进微信后台。
5. 小程序后台「开发 → 开发管理 → 消息推送」填写 URL（例如 `https://你的域名/wechat`）、Token，数据格式可选 JSON 或 XML。建议先用明文模式验证通路，再改安全模式并填写 `WECHAT_ENCODING_AES_KEY`。
6. 用真机打开小程序客服会话（如 `button open-type="contact"`），发送「A5 笔记本多少钱」，确认能收到知识库口径的文本回复，并且连续追问仍在同一轮上下文中。
7. 如需把需求提取换成真实 Dify 工作流，再提供对应工作流 API；当前无密钥时一直使用本地 stub 提取。

在完成上述配置前，不要把 `WECHAT_MODE` 或 `DIFY_MODE` 改成 `live`。`live` 模式缺少密钥时服务会拒绝启动。

## 明确未做

- 未连接真实微信服务器或真机
- 未连接真实 Dify 对话或知识库
- 未接入完整 Vue Pure Admin，中台是两个本地页面
