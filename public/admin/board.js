const STATUS_LABELS = {
  PENDING: "待跟进",
  IN_PROGRESS: "跟进中",
  DONE: "已完成",
  SKIPPED: "暂不跟进",
};

const INTENT_LABELS = {
  HIGH: "高意向",
  MEDIUM: "中意向",
  LOW: "低意向",
};

const TRIGGER_LABELS = {
  silence: "会话静默",
  handoff: "转人工",
  manual: "手动提取",
};

async function loadBoard() {
  const response = await fetch("/admin/api/tickets");
  const payload = await response.json();
  for (const intent of ["HIGH", "MEDIUM", "LOW"]) {
    const column = document.getElementById(`col-${intent}`);
    const tickets = (payload.tickets || []).filter((ticket) => ticket.intentLevel === intent);
    if (tickets.length === 0) {
      column.innerHTML = '<p class="empty">暂无需求单</p>';
      continue;
    }
    column.innerHTML = tickets
      .map(
        (ticket) => `
        <button class="card" data-id="${ticket.id}">
          <strong>${escapeHtml(ticket.demandSummary)}</strong>
          <div class="meta">${escapeHtml(ticket.openid)} · ${STATUS_LABELS[ticket.followUpStatus] || ticket.followUpStatus}</div>
          <div class="meta">${escapeHtml(ticket.contactInfo || "未留联系方式")}</div>
        </button>
      `,
      )
      .join("");
  }

  document.querySelectorAll(".card").forEach((card) => {
    card.addEventListener("click", () => openTicket(card.getAttribute("data-id")));
  });
}

async function openTicket(id) {
  const response = await fetch(`/admin/api/tickets/${id}`);
  const ticket = await response.json();
  const drawer = document.getElementById("drawer");
  const body = document.getElementById("drawer-body");
  document.getElementById("drawer-title").textContent = INTENT_LABELS[ticket.intentLevel] || "需求详情";
  const messages = (ticket.session && ticket.session.messages) || [];
  body.innerHTML = `
    <p><strong>需求摘要：</strong>${escapeHtml(ticket.demandSummary)}</p>
    <p><strong>联系方式：</strong>${escapeHtml(ticket.contactInfo || "未提取到")}</p>
    <p><strong>建议动作：</strong>${escapeHtml(ticket.suggestedAction)}</p>
    <p><strong>触发原因：</strong>${escapeHtml(TRIGGER_LABELS[ticket.triggerReason] || ticket.triggerReason)}</p>
    <label>
      跟进状态
      <select id="status-select">
        ${Object.entries(STATUS_LABELS)
          .map(
            ([value, label]) =>
              `<option value="${value}" ${ticket.followUpStatus === value ? "selected" : ""}>${label}</option>`,
          )
          .join("")}
      </select>
    </label>
    <div class="chat">
      ${messages
        .map(
          (message) =>
            `<div class="bubble ${message.role}"><strong>${message.role === "CUSTOMER" ? "客户" : "AI"}</strong><div>${escapeHtml(message.content)}</div></div>`,
        )
        .join("")}
    </div>
  `;
  drawer.classList.remove("hidden");
  document.getElementById("status-select").addEventListener("change", async (event) => {
    await fetch(`/admin/api/tickets/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ followUpStatus: event.target.value }),
    });
    await loadBoard();
  });
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

document.getElementById("drawer-close").addEventListener("click", () => {
  document.getElementById("drawer").classList.add("hidden");
});

loadBoard().catch((error) => {
  document.getElementById("board").insertAdjacentHTML("beforebegin", `<p class="hint">加载失败：${escapeHtml(error.message)}</p>`);
});
