async function exportSessionFile(url, name, control, connection) {
  const bridge = window.ShiguangExport;
  if (!bridge.begin(name)) throw Error("有文件正在分享，或文件名无效。");
  const original = control.textContent;
  let reader;
  try {
    control.textContent = "准备分享…";
    const reply = await fetch(url, { headers: connection.headers, redirect: "error", signal: AbortSignal.timeout(180000) });
    if (!reply.ok || !reply.body) throw Error("无法下载附件，请检查主机连接。");
    const total = reply.headers.get("content-encoding") ? null : reply.headers.get("content-length");
    reader = reply.body.getReader();
    while (true) {
      const { value, done } = await reader.read();
      if (!connection.valid()) throw Error("连接已切换，请重新选择文件。");
      if (done) break;
      for (let i = 0; i < value.length; i += 24576) {
        const chunk = value.subarray(i, i + 24576);
        if (!bridge.append(btoa(String.fromCharCode(...chunk)))) throw Error("保存失败，请检查存储空间或文件大小（上限 512 MB）。");
      }
    }
    if (!bridge.finish(total === null ? -1 : Number(total))) throw Error("文件不完整，请重试。");
  } catch (error) {
    bridge.cancel();
    await reader?.cancel().catch(() => {});
    throw error;
  } finally {
    control.textContent = original;
  }
}
