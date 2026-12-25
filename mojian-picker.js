"use strict";

// Read an explicitly selected export locally. Mojian noteArchive writes stored
// ZIP entries: one root Markdown document and files/<content id>/<name>.
(() => {
  const get = id => document.getElementById(id);
  const picker = get("mojian-picker"), input = get("ink-export"), list = get("ink-list");
  const choose = get("ink-choose"), add = get("ink-add"), status = get("ink-status");
  const limit = 256 * 1024 * 1024;
  const formats = {jpg:"image/jpeg",jpeg:"image/jpeg",jfif:"image/jpeg",png:"image/png",
    webp:"image/webp",avif:"image/avif",gif:"image/gif",bmp:"image/bmp",pdf:"application/pdf",
    md:"text/markdown",markdown:"text/markdown",txt:"text/plain",csv:"text/csv",html:"text/html",htm:"text/html",
    doc:"application/msword",docx:"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    xls:"application/vnd.ms-excel",xlsx:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"};
  input.accept = [...attachmentExtensions,"zip"].map(ext=>"."+ext).join(",");
  let deliver, version = 0, selected = [];
  const checked = () => selected.filter(row => row.box.checked).map(row => row.file);
  function update() {
    const count = checked().length;
    add.disabled = !count;
    add.textContent = count ? "添加附件 (" + count + ")" : "添加附件";
  }
  function reset() {
    version++;
    choose.disabled = false;
    input.value = "";
    selected = [];
    list.replaceChildren();
    status.textContent = "";
    update();
  }
  function safe(name) {
    return name.length < 256 && !/[\\/\x00-\x1f]/.test(name) && attachmentExtensions.has(fileExtension(name));
  }
  async function unpackNote(file) {
    let count = 0, budget = limit;
    const entries = fflate.unzipSync(new Uint8Array(await file.arrayBuffer()), {filter(entry) {
      if (++count > 512 || entry.compression !== 0 || entry.originalSize !== entry.size ||
          (budget -= entry.size) < 0) throw Error();
      return /^[^\\/]+\.md$/i.test(entry.name) || /^files\/[a-f0-9]{32}\/[^\\/]+$/.test(entry.name);
    }});
    const names = Object.keys(entries);
    const roots = names.filter(name => !name.includes("/"));
    if (roots.length !== 1 || !safe(roots[0])) throw Error();
    const files = [];
    for (const path of names) {
      const parts = path.split("/"), name = parts.at(-1);
      if (!safe(name)) continue;
      const part = new File([entries[path]],name,{type:formats[fileExtension(name)],lastModified:file.lastModified});
      if (parts.length === 3 && !(await fileHash(part)).startsWith(parts[1])) throw Error();
      files.push(part);
    }
    return files;
  }
  get("attachment-mojian").onclick = event => {
    event.currentTarget.closest("dialog").close();
    reset();
    deliver = window.attachmentTools.current();
    picker.showModal();
  };
  picker.addEventListener("close",()=>{ if (!picker.open) reset(); });
  choose.onclick = () => { input.value = ""; input.click(); };
  input.onchange = async () => {
    const choice = Array.from(input.files);
    if (!choice.length) return;
    reset();
    const id = version;
    choose.disabled = true;
    status.textContent = "正在读取…";
    try {
      if (choice.reduce((total,file)=>total+file.size,0)>limit) throw Error();
      const files = [];
      for (const file of choice) {
        if (fileExtension(file.name)==="zip") files.push(...await unpackNote(file));
        else if (safe(file.name)) files.push(file);
        if (files.length>512 || id!==version) throw Error();
      }
      if (!files.length) throw Error();
      const names = new Set();
      for (let file of files) {
        const ext = fileExtension(file.name);
        const base = file.name.slice(0,-ext.length-1);
        for (let n=2; names.has(file.name); n++) {
          file = new File([file],base + " (" + n + ")." + ext,{type:file.type,lastModified:file.lastModified});
        }
        names.add(file.name);
        const label = document.createElement("label"), box = document.createElement("input");
        box.type="checkbox";
        box.checked=files.length===1;
        box.onchange=update;
        label.append(box,document.createTextNode(file.name));
        list.append(label);
        selected.push({box,file});
      }
      status.textContent = "可添加 " + files.length + " 项，请确认要加入草稿的文件。";
      update();
    } catch {
      if (id===version) status.textContent = "请使用墨笺直接导出的笔记 ZIP 或支持的图片、文档，合计不超过 256 MB。";
    } finally { if (id===version) choose.disabled=false; }
  };
  add.onclick = () => {
    const files = checked();
    if (!files.length) return;
    picker.close();
    deliver(files);
  };
})();
