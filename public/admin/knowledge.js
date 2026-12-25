async function loadFiles() {
  const response = await fetch("/admin/api/knowledge");
  const payload = await response.json();
  const list = document.getElementById("file-list");
  const files = payload.files || [];
  if (files.length === 0) {
    list.innerHTML = "<li class='empty'>还没有上传文件</li>";
    return;
  }
  list.innerHTML = files
    .map(
      (file) =>
        `<li><strong>${escapeHtml(file.filename)}</strong><div class="meta">${file.sizeBytes} 字节 · ${escapeHtml(formatTime(file.uploadedAt))}</div></li>`,
    )
    .join("");
}

function formatTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleString("zh-CN", { hour12: false });
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

document.getElementById("upload-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const input = document.getElementById("file-input");
  const result = document.getElementById("upload-result");
  if (!input.files || input.files.length === 0) {
    result.textContent = "请先选择文件";
    return;
  }
  const form = new FormData();
  form.append("file", input.files[0]);
  const response = await fetch("/admin/api/knowledge", { method: "POST", body: form });
  const payload = await response.json();
  result.textContent = payload.ok ? payload.note || "上传成功" : payload.error || "上传失败";
  await loadFiles();
});

loadFiles().catch((error) => {
  document.getElementById("upload-result").textContent = `加载失败：${error.message}`;
});
