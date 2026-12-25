"use strict";

window.attachmentTools = (() => {
  const get = id => document.getElementById(id);
  const sources = get("attachment-sources");
  const camera = get("attachment-camera");
  const album = get("attachment-album");
  const photos = get("album-input");
  const phone = () => androidApp || (!desktopApp && (navigator.userAgentData?.mobile ||
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)));
  const dialog = get("photo-tools");
  const video = get("photo-video");
  const stage = get("photo-stage");
  const status = get("photo-status");
  const shot = get("camera-shot");
  const done = get("photo-done");
  const original = get("photo-original");
  const inputs = new Set([entryFile, detailFileInput, taskFile, chatFiles]);
  let destination, stream, job, image, rotation, crop, drag, facing;

  function draft(input) {
    if (input.id === "avatar-input") return get("avatar-dialog").open ? input : null;
    if (input.id === "ai-file") return get("ai-dialog").open ? aiSources : null;
    if (input === chatFiles) return currentView === "assistant" && !input.disabled ? selectedThread : null;
    if (input === taskFile) return taskEditor.open ? pendingTaskFiles : null;
    if (input === entryFile) return editor.open ? pendingEntryFiles : null;
    if (input === detailFileInput && currentView === "detail") return pendingDetailFiles;
    return null;
  }

  function deliver(input) {
    const target = draft(input);
    return files => {
      if (!files.length) return;
      if (target === null || target !== draft(input)) return announce("已离开原编辑页，请重新添加");
      attachmentHandlers.get(input)(files);
    };
  }

  function choose(input) {
    const enabled = inputs.has(input);
    const allowAlbum = enabled || input.id === "ai-file" || input.id === "avatar-input";
    const picker = window.pickPhoneFile ? get("file-sources") : sources;
    const local = window.pickPhoneFile ? get("file-local") : get("attachment-device");
    camera.hidden = !enabled || !phone();
    album.hidden = !allowAlbum;
    local.after(album, camera);
    const ink = get("attachment-mojian");
    if (ink) {
      ink.hidden = !enabled;
      camera.after(ink);
    }
    if (!allowAlbum) return false;
    destination = input;
    if (window.pickPhoneFile) window.pickPhoneFile(input);
    else picker.showModal();
    return true;
  }
  get("attachment-device").onclick = () => { sources.close(); destination.click(); };
  album.onclick = () => {
    const input = destination;
    const target = draft(input);
    album.closest("dialog").close();
    photos.multiple = input.multiple;
    photos.value = "";
    photos.onchange = () => {
      if (target === null || target !== draft(input)) return announce("已离开原编辑页，请重新添加");
      // Reuse the original input's validation, avatar cropper or attachment editor.
      const selection = new DataTransfer();
      for (const file of photos.files) selection.items.add(file);
      input.files = selection.files;
      photos.value = "";
      if (input.files.length) input.dispatchEvent(new Event("change", { bubbles: true }));
    };
    photos.click();
  };
  camera.onclick = () => {
    if (!phone()) return;
    camera.closest("dialog").close();
    facing = "environment";
    start(deliver(destination), [], true);
  };

  function stopCamera() {
    stream?.getTracks().forEach(track => track.stop());
    video.srcObject = stream = null;
  }
  function clean() {
    stopCamera();
    image?.close?.();
    image = drag = null;
    stage.width = stage.height = 1;
  }
  function active(item) { return job === item && dialog.open; }
  async function openCamera(item) {
    clean();
    dialog.classList.add("capturing");
    stage.hidden = get("photo-controls").hidden = get("photo-apply").hidden = true;
    video.hidden = get("camera-controls").hidden = false;
    get("photo-title").textContent = "拍照";
    shot.disabled = get("camera-switch").disabled = true;
    status.textContent = "正在打开相机…";
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: facing }, width: { ideal: 2560 }, height: { ideal: 1920 } }, audio: false
      });
      if (!active(item)) { media.getTracks().forEach(track => track.stop()); return; }
      stream = media;
      video.srcObject = media;
      await video.play();
      if (!active(item)) return;
      status.textContent = "";
      shot.disabled = false;
      const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
      if (active(item)) get("camera-switch").disabled = devices.filter(d => d.kind === "videoinput").length < 2;
    } catch {
      if (active(item)) {
        stopCamera();
        status.textContent = "相机不可用。请检查摄像头和相机权限，或关闭后从设备选择照片。";
      }
    }
  }

  function dimensions() {
    return rotation % 2 ? [image.height, image.width] : [image.width, image.height];
  }
  function paint(canvas, region, limit) {
    const [w, h] = dimensions();
    const scale = Math.min(1, limit / Math.max(region.w, region.h));
    canvas.width = Math.max(1, Math.round(region.w * scale));
    canvas.height = Math.max(1, Math.round(region.h * scale));
    const ctx = canvas.getContext("2d");
    ctx.save();
    ctx.scale(canvas.width / region.w, canvas.height / region.h);
    ctx.translate(w / 2 - region.x, h / 2 - region.y);
    ctx.rotate(rotation * Math.PI / 2);
    ctx.drawImage(image, -image.width / 2, -image.height / 2);
    ctx.restore();
    return ctx;
  }
  function preview() {
    const [w, h] = dimensions();
    const ctx = paint(stage, {x:0, y:0, w, h}, 1280);
    const sx = stage.width / w, sy = stage.height / h;
    const x = crop.x * sx, y = crop.y * sy, a = crop.w * sx, b = crop.h * sy;
    ctx.fillStyle = "#110d22a8";
    ctx.beginPath();
    ctx.rect(0, 0, stage.width, stage.height);
    ctx.rect(x, y, a, b);
    ctx.fill("evenodd");
    ctx.lineWidth = Math.max(1, stage.width / 320);
    ctx.strokeStyle = "#fff";
    ctx.strokeRect(x, y, a, b);
    const r = Math.max(1, stage.width / 70);
    ctx.fillStyle = "#9769fc";
    for (const u of [x,x+a]) for (const v of [y,y+b]) {
      ctx.beginPath(); ctx.arc(u,v,r,0,2*Math.PI); ctx.fill(); ctx.stroke();
    }
    status.textContent = "拖动四角或框选裁剪 · " + crop.w + " × " + crop.h;
  }
  function reset() {
    rotation = 0;
    crop = {x:0, y:0, w:image.width, h:image.height};
    preview();
  }
  function rotate(steps) {
    for (let i=0; i<steps; i++) {
      const [, h] = dimensions();
      crop = {x:h-crop.y-crop.h, y:crop.x, w:crop.h, h:crop.w};
      rotation = (rotation + 1) % 4;
    }
    preview();
  }
  get("photo-left").onclick = () => rotate(3);
  get("photo-right").onclick = () => rotate(1);
  get("photo-reset").onclick = reset;
  function point(event) {
    const bounds = stage.getBoundingClientRect();
    const [w,h] = dimensions();
    const clamp = n => Math.min(1, Math.max(0, n));
    return {x:Math.round(clamp((event.clientX-bounds.left)/bounds.width)*w),
      y:Math.round(clamp((event.clientY-bounds.top)/bounds.height)*h), rx:20*w/bounds.width, ry:20*h/bounds.height};
  }
  stage.onpointerdown = e => {
    if (!image || drag || e.button !== 0) return;
    stage.setPointerCapture(e.pointerId);
    const {x,y,rx,ry} = point(e);
    const a = crop.x + crop.w, b = crop.y + crop.h;
    const corner = Math.min(Math.abs(x-crop.x),Math.abs(a-x))<rx && Math.min(Math.abs(y-crop.y),Math.abs(b-y))<ry;
    drag = {id:e.pointerId, start:crop, move:!corner && x>crop.x && x<a && y>crop.y && y<b &&
      (crop.w !== dimensions()[0] || crop.h !== dimensions()[1]),
      x:corner ? (x<crop.x+crop.w/2 ? a : crop.x) : x,
      y:corner ? (y<crop.y+crop.h/2 ? b : crop.y) : y};
  };
  stage.onpointermove = e => {
    if (!drag || drag.id !== e.pointerId) return;
    const {x,y} = point(e);
    const [w,h] = dimensions();
    const dx = x-drag.x, dy = y-drag.y;
    if (drag.move) {
      crop = {...drag.start, x:Math.min(w-crop.w,Math.max(0,drag.start.x+dx)),
        y:Math.min(h-crop.h,Math.max(0,drag.start.y+dy))};
    } else {
      if (Math.abs(dx)<2 || Math.abs(dy)<2) return;
      crop = {x:Math.min(x,drag.x),y:Math.min(y,drag.y),w:Math.abs(dx),h:Math.abs(dy)};
    }
    preview();
  };
  stage.onlostpointercapture = () => { drag = null; };

  function showEditor(item, bitmap) {
    if (!active(item)) { bitmap.close?.(); return; }
    dialog.classList.remove("capturing");
    image = bitmap;
    video.hidden = get("camera-controls").hidden = true;
    stage.hidden = get("photo-controls").hidden = get("photo-apply").hidden = false;
    get("photo-title").textContent = "旋转与裁剪";
    get("photo-retake").hidden = !item.camera;
    original.hidden = item.camera;
    done.disabled = false;
    reset();
  }
  get("camera-switch").onclick = () => {
    facing = facing === "environment" ? "user" : "environment";
    openCamera(job);
  };
  get("photo-retake").onclick = () => openCamera(job);
  shot.onclick = () => {
    if (!video.videoWidth || !video.videoHeight) return;
    const canvas = document.createElement("canvas");
    // Match the centered object-fit: cover crop shown in the viewfinder.
    const aspect = video.clientWidth / video.clientHeight;
    canvas.width = Math.round(Math.min(video.videoWidth, video.videoHeight * aspect));
    canvas.height = Math.round(Math.min(video.videoHeight, video.videoWidth / aspect));
    canvas.getContext("2d").drawImage(video, (video.videoWidth - canvas.width) / 2,
      (video.videoHeight - canvas.height) / 2, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
    stopCamera();
    showEditor(job, canvas);
  };
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && stream) dialog.close();
  });
  function next(file) {
    if (file) job.ready.push(file);
    dialog.close();
  }
  original.onclick = () => next(job.file);
  done.onclick = async () => {
    const item = job;
    if (item.file && !rotation && crop.w === image.width && crop.h === image.height) return next(item.file);
    done.disabled = true;
    const canvas = document.createElement("canvas");
    const jpeg = item.camera || item.file.type === "image/jpeg";
    try {
      paint(canvas, crop, 8192);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, jpeg ? "image/jpeg" : "image/png", .94));
      if (!blob) throw Error();
      const name = (item.camera ? "拍照" : item.file.name.replace(/\.[^.]+$/, "") + "-编辑") +
        "-" + Date.now() + (jpeg ? ".jpg" : ".png");
      if (active(item)) next(new File([blob], name, {type:blob.type}));
    } catch {
      if (active(item)) { done.disabled = false; status.textContent = "处理失败，请缩小裁剪区域或使用原图。"; }
    }
  };
  function start(send, files, capture = false, ready = []) {
    const item = job = {send, files, camera:capture, ready};
    dialog.showModal();
    if (capture) return openCamera(item);
    item.file = files.shift();
    get("photo-title").textContent = "添加照片";
    status.textContent = "正在读取图片…";
    video.hidden = stage.hidden = get("photo-controls").hidden = get("camera-controls").hidden = true;
    get("photo-apply").hidden = original.hidden = false;
    get("photo-retake").hidden = done.disabled = true;
    createImageBitmap(item.file, { imageOrientation:"from-image" }).then(bitmap => showEditor(item, bitmap)).catch(() => {
      if (active(item)) status.textContent = "无法预览此图片，可直接添加原图。";
    });
  }
  dialog.addEventListener("close", () => {
    dialog.classList.remove("capturing");
    clean();
    const {send, files, ready} = job;
    job = null;
    if (files.length) start(send, files, false, ready);
    else send(ready);
  });
  function edit(input, files, send = deliver(input)) {
    if (!inputs.has(input) || job) return false;
    const images = files.filter(file => imageExtensions.has(fileExtension(file.name)));
    if (!images.length) return false;
    start(send, images, false, files.filter(file => !images.includes(file)));
    return true;
  }
  function current() {
    const input = destination;
    const send = deliver(input);
    return files => {
      if (!edit(input, files, send)) send(files);
    };
  }
  return {choose, edit, current};
})();
