export type ExtractedIntent = 'HIGH' | 'MEDIUM' | 'LOW';

export interface ChatTurn {
  role: 'CUSTOMER' | 'ASSISTANT';
  content: string;
}

export interface ExtractedDemand {
  intentLevel: ExtractedIntent;
  demandSummary: string;
  contactInfo: string | null;
  suggestedAction: string;
}

const HANDOFF_KEYWORDS = ['人工', '转人工', '真人', '找客服'];
const HIGH_KEYWORDS = ['下单', '购买', '买', '定制', '礼盒', '起订', '报价单', '合同', '付款', '订'];
const MEDIUM_KEYWORDS = ['价格', '多少钱', '产品', '发货', '物流', '售后', '退货', '发票', '笔记本', '笔筒'];

function includesAny(text: string, keywords: string[]): boolean {
  return keywords.some((keyword) => text.includes(keyword));
}

export function isHandoffRequest(text: string): boolean {
  return includesAny(text, HANDOFF_KEYWORDS);
}

export function extractContactInfo(text: string): string | null {
  const found: string[] = [];
  const phone = text.match(/1[3-9]\d{9}/);
  if (phone) {
    found.push(`手机 ${phone[0]}`);
  }
  const email = text.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
  if (email) {
    found.push(`邮箱 ${email[0]}`);
  }
  const wechat = text.match(/(?:微信|wx|wechat)[:：\s]*([a-zA-Z][-_a-zA-Z0-9]{5,19})/i);
  if (wechat) {
    found.push(`微信 ${wechat[1]}`);
  }
  const order = text.match(/订单号[:：\s]*([A-Za-z0-9-]{4,})/);
  if (order) {
    found.push(`订单号 ${order[1]}`);
  }
  return found.length > 0 ? found.join('；') : null;
}

export function extractDemandFromChat(messages: ChatTurn[]): ExtractedDemand {
  const customerTexts = messages
    .filter((message) => message.role === 'CUSTOMER')
    .map((message) => message.content.trim())
    .filter(Boolean);
  const joined = customerTexts.join('\n');
  const contactInfo = extractContactInfo(joined);
  const handoff = customerTexts.some((text) => isHandoffRequest(text));

  let intentLevel: ExtractedIntent = 'LOW';
  if (handoff || includesAny(joined, HIGH_KEYWORDS) || Boolean(contactInfo)) {
    intentLevel = 'HIGH';
  } else if (includesAny(joined, MEDIUM_KEYWORDS)) {
    intentLevel = 'MEDIUM';
  }

  const summarySource = customerTexts.slice(0, 4).join('；') || '客户尚未说明具体需求。';
  const demandSummary = summarySource.length > 180 ? `${summarySource.slice(0, 180)}…` : summarySource;

  let suggestedAction = '保持观察，必要时补充产品介绍。';
  if (intentLevel === 'HIGH' && contactInfo) {
    suggestedAction = '尽快按留下的联系方式回访，确认数量、交期和是否需要定制。';
  } else if (intentLevel === 'HIGH') {
    suggestedAction = '优先回访并补齐联系方式，确认购买意向和起订量。';
  } else if (intentLevel === 'MEDIUM') {
    suggestedAction = '发送对应报价或资料，约定再次沟通时间。';
  }

  return { intentLevel, demandSummary, contactInfo, suggestedAction };
}
