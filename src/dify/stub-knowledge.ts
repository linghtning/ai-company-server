export interface StubConversationState {
  conversationId: string;
  lastTopic: string;
  turns: number;
}

function includesAny(text: string, keywords: string[]): boolean {
  return keywords.some((keyword) => text.includes(keyword));
}

export function answerFromKnowledge(
  query: string,
  previous: StubConversationState | null,
): { answer: string; topic: string } {
  const text = query.trim();
  const followUp = Boolean(previous && previous.turns > 0);

  if (includesAny(text, ['人工', '转人工', '真人'])) {
    return {
      topic: 'handoff',
      answer: '已记录您的需求，工作日 9:30–18:00 会有同事按订单号联系您。',
    };
  }

  if (includesAny(text, ['礼盒', '伴手礼', '小票夹'])) {
    return {
      topic: 'gift',
      answer:
        '小票夹礼盒 128 元一盒，20 盒起订。每盒含 A5 日课笔记本、榫卯笔筒、签字笔两支和感谢卡。不足 20 盒请改买两件套或单品。',
    };
  }

  if (includesAny(text, ['定制', '烫印', 'logo', 'Logo'])) {
    return {
      topic: 'custom',
      answer:
        '企业定制目前只做日课笔记本封面烫印，50 本起订。零售单价之外每本加 8 元，含一次打样。打样 5 个工作日，大货 12 个工作日。定制订单不支持 7 天无理由退货。',
    };
  }

  if (includesAny(text, ['售后', '退货', '退款', '换货', '破损', '发票'])) {
    return {
      topic: 'aftersale',
      answer:
        '未拆封现货签收后 7 天内可无理由退货，运费由买家承担。质量问题请提供订单号和照片，优先补发，退货运费由青禾工坊承担。电子普通发票需在付款后 7 天内提交抬头。',
    };
  }

  if (includesAny(text, ['发货', '物流', '快递', '几天到', '运费', '包邮'])) {
    return {
      topic: 'shipping',
      answer:
        '现货付款后 2 个工作日内发出。单笔实付满 99 元包邮，未满收取 8 元运费；新疆、西藏、青海加收 12 元。不支持货到付款。',
    };
  }

  if (includesAny(text, ['价格', '多少钱', '便宜', '报价', '费用'])) {
    const prefix = followUp && previous?.lastTopic === 'product' ? '结合刚才介绍的产品，' : '';
    return {
      topic: 'price',
      answer: `${prefix}零售价：A5 日课笔记本 36 元，B5 日课笔记本 48 元，榫卯笔筒 59 元，A5 两件套 89 元，B5 两件套 99 元。零售价不能口头改价，满 99 元仅免运费。`,
    };
  }

  if (includesAny(text, ['产品', '卖什么', '有什么', '介绍', '笔记本', '笔筒', '公司'])) {
    return {
      topic: 'product',
      answer:
        '青禾工坊主要提供日课笔记本（A5/B5）、榫卯笔筒、桌面两件套和小票夹礼盒，也可做笔记本封面烫印定制。需要的话我可以继续说明价格或售后规则。',
    };
  }

  if (includesAny(text, ['时间', '上班', '客服', '工作日'])) {
    return {
      topic: 'hours',
      answer: '客服工作时间是工作日 9:30–18:00（北京时间）。周末和法定节假日只处理已付款订单的物流查询。',
    };
  }

  if (followUp && previous?.lastTopic === 'product' && includesAny(text, ['那个', '这款', '它', '呢'])) {
    return {
      topic: 'price',
      answer: '如果您问的是刚才的产品价格：A5 笔记本 36 元，B5 笔记本 48 元，笔筒 59 元，两件套 89 元或 99 元。',
    };
  }

  return {
    topic: previous?.lastTopic || 'fallback',
    answer:
      '我是青禾工坊的测试客服。您可以问产品介绍、价格区间、发货物流或售后退换。例如：「A5 笔记本多少钱」或「怎么退货」。',
  };
}
