"use strict";
const $ = (s) => document.querySelector(s),
  $$ = (s) => Array.from(document.querySelectorAll(s));
const icon = (n) =>
  `<svg class="icon" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[n] || icons.info}</svg>`;
const esc = (x) =>
  String(x).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const sym = (n, label, act, cls = "ghost square") =>
  `<button title="${label}" aria-label="${label}" class="${cls}" onclick="${act}">${icon(n)}</button>`;
const bytes = (b) =>
  b >= 1048576
    ? (b / 1048576).toFixed(2) + " MiB"
    : b >= 1024
      ? (b / 1024).toFixed(1) + " KiB"
      : b + " B";
const fmt = (v, n = 2) => (v === null ? "∞" : Number(v).toFixed(n));
const png = (x) => "data:image/png;base64," + x;
const names = [
  "Home",
  "Compression Studio",
  "Vector Space Analyzer",
  "SVD Visualizer",
  "Performance Analytics",
  "Math Learning Lab",
  "About the Project",
];
const pics = [
  "house",
  "image",
  "axis-3d",
  "layers",
  "chart-no-axes-combined",
  "graduation-cap",
  "info",
];
const descriptions = [
  "Compressing Images Through the Power of Linear Algebra",
  "Compress and compare images using Singular Value Decomposition (SVD).",
  "Explore how image columns form a vector space.",
  "See how singular vectors and values rebuild an image.",
  "Compare storage and reconstruction quality across ranks.",
  "Experiment with vectors, subspaces and low-rank matrices.",
  "The mathematics and design behind VectorCompress.",
];
const dlg = $("dialog");
const workspace = $("#app");
// Keep edits separate from the last computed matrix until Calculate succeeds.
let labDraft = {}, queuedRank = null, constraints = {};
workspace.addEventListener("input", ({target}) => {
  if (["matrix","coef","lk"].includes(target.id)) labDraft[target.id] = target.value;
});
function topOfPage() {
  workspace.scrollTop = 0;
  workspace.focus({ preventScroll: true });
}
let I,
  C,
  comparison,
  lab,
  span,
  channel = 0,
  page = 0,
  view = 0,
  zoom = 1,
  cut = 50,
  waiting = null,
  ack = null,
  timer,
  uploadedImage = null,
  liveUrlPromise = null;
const isStandaloneWeb =
  parent === window && /^https?:$/.test(location.protocol);
const standaloneSession = (() => {
  try {
    let id = sessionStorage.getItem("vc-session-id");
    if (!id) {
      id = Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
      sessionStorage.setItem("vc-session-id", id);
    }
    return id;
  } catch {
    return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
  }
})();
async function fetchWithTimeout(url, options = {}, ms = 25000) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(id);
  }
}
async function ensureLiveUrl() {
  if (!isStandaloneWeb) return liveURL;
  if (liveURL) return liveURL;
  if (!liveUrlPromise) {
    liveUrlPromise = fetchWithTimeout("/api/event", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        session_id: standaloneSession,
        event: { action: "room_host", id: "host-" + Date.now() },
      }),
    }, 10000)
      .then((res) => (res.ok ? res.json() : {}))
      .then((data) => {
        if (data.live_url) liveURL = data.live_url;
        return liveURL;
      })
      .catch(() => "")
      .finally(() => {
        liveUrlPromise = null;
      });
  }
  return liveUrlPromise;
}
async function bootWeb() {
  $("main").innerHTML = "<p>Loading your workspace…</p>";
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const pending = window.__vcBoot;
      window.__vcBoot = null;
      const args = pending
        ? await pending
        : await fetchWithTimeout("/api/init", {}, 20000).then((res) => {
            if (!res.ok) throw new Error("HTTP " + res.status);
            return res.json();
          });
      handleRender(args);
      return;
    } catch {
      window.__vcBoot = null;
    }
  }
  $("main").innerHTML =
    `<section class="card stack" style="max-width:460px;margin:40px auto"><h2>Could not load VectorCompress</h2><p>The connection timed out or dropped. Tap Retry to reload the workspace.</p><button class="primary" onclick="bootWeb()">Retry</button></section>`;
}
async function sendWebEvent(ev) {
  if (ev.action === "upload") uploadedImage = { name: ev.name, data: ev.data };
  else if (ev.action === "sample") uploadedImage = null;
  const bodyEvent = I?.imageId ? { imageId: I.imageId, ...ev } : ev;
  try {
    let res = await fetchWithTimeout("/api/event", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session_id: standaloneSession, event: bodyEvent }),
    });
    if (res.status === 409 && uploadedImage && ev.action !== "upload") {
      const reupload = await fetchWithTimeout("/api/event", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          session_id: standaloneSession,
          event: { action: "upload", id: "reup-" + Date.now(), ...uploadedImage },
        }),
      });
      if (reupload.ok) {
        const upArgs = await reupload.json();
        if (upArgs.info) I = upArgs.info;
        res = await fetchWithTimeout("/api/event", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            session_id: standaloneSession,
            event: { ...ev, imageId: I?.imageId },
          }),
        });
      }
    }
    if (res.status === 413) {
      throw new Error("Image exceeds the cloud request limit (~3 MiB). Try a smaller photo.");
    }
    if (!res.ok) throw new Error("HTTP " + res.status);
    handleRender(await res.json());
  } catch (err) {
    handleRender({
      live_url: liveURL,
      reply: {
        error:
          err?.message?.includes("cloud request limit")
            ? err.message
            : "Could not reach the server. Please try again.",
      },
      ack: ev.id,
    });
  }
}
function post(type, params = {}) {
  if (isStandaloneWeb) {
    if (type === "componentReady") bootWeb();
    else if (type === "setComponentValue") sendWebEvent(params.value);
    return;
  }
  parent.postMessage(
    { isStreamlitMessage: true, type: "streamlit:" + type, ...params },
    "*",
  );
}
function send(action, data = {}, message = "Computing…") {
  if (waiting) {
    // Arrow keys can generate more input while NumPy is still working.
    if (action === "rank" && waiting.action === "rank") queuedRank = data;
    return;
  }
  if (action === "recommend") constraints = data;
  if (!tour && action!=="league") dlg.close();
  $("#toast").hidden = true;
  waiting = { action, id: Date.now() + "-" + Math.random(), ...data };
  document.body.classList.add("pending");
  $("#busy").textContent = message;
  $("#busy").hidden = false;
  post("setComponentValue", { value: waiting, dataType: "json" });
}
window.addEventListener("message", (e) => {
  if (e.source !== parent || e.data.type !== "streamlit:render") return;
  handleRender(e.data.args);
});
function handleRender(a) {
  if(a.live_url)liveURL=a.live_url;
  if (a.ack === ack || (waiting && a.ack !== waiting.id)) return;
  ack = a.ack;
  const action = waiting?.action,
    r = a.reply || {};
  waiting = null;
  $("#busy").hidden = true;
  document.body.classList.remove("pending");
  if (action==="league") {leagueReply(r);return;}
  if (a.info) I = a.info;
  if (a.current) C = a.current;
  if (action === "rank" && queuedRank) {
    const next = queuedRank;
    queuedRank = null;
    send("rank",next,"Updating image and metrics…");
    return;
  }
  if (r.error) {
    if(tour) dlg.close();
    if (action === "recommend") {
      recommend(r.error);
      return;
    }
    if (action === "compare") {
      aDownload = false;
      const retry = $("#retryComparison");
      if (retry) retry.hidden = false;
    }
    toast(r.error);
    if (!action || action === "rank") render();
    return;
  }
  if (["sample", "upload"].includes(action)) {
    region = null;
    view = channel = 0;
    cut = 50;
    constraints = {};
    page = 1;
    comparison = null;
    topOfPage();
  }
  if (["rank", "recommend"].includes(action)) comparison = null;
  if (action === "recommend") {
    page = 1;
    topOfPage();
    toast("Applied recommended rank " + C.k + ".");
  }
  if (action === "rank" && tour && dlg.open) {
    updateTour();
    return;
  }
  if (action === "compare") {
    comparison = r;
    if (aDownload) {
      download("performance.csv", r.csv);
      aDownload = false;
    }
  }
  if (action === "lab") {
    labDraft = {};
    lab = r.lab;
    span = r.plot;
  }
  if (action === "npz" || action === "jpg")
    return download("VectorCompress-k" + C.k + "." + action, r.file, true);
  if (action === "basis")
    return download("column-basis-" + channel + ".csv", r.text);
  if (action === "report") return report(r.profile);
  render();
}
function toast(t) {
  clearTimeout(timer);
  $("#toast").textContent = t;
  $("#toast").hidden = false;
  timer = setTimeout(() => ($("#toast").hidden = true), 6000);
}
function download(name, data, encoded = false) {
  const bytes = encoded
    ? Uint8Array.from(atob(data), (x) => x.charCodeAt(0))
    : data;
  const url = URL.createObjectURL(
    new Blob([bytes], { type: "application/octet-stream" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
function mesh() {
  let lines = "";
  for (let j = 0; j < 42; j++) {
    let d = "";
    for (let i = -5; i <= 255; i += 3) {
      const y =
        99 +
        1.92 * j +
        Math.sin(i * 0.022 + j * 0.042 - 1.65) * 32 +
        Math.sin(i * 0.012 - j * 0.038) * 31 -
        j * 0.27;
      d += (d ? "L" : "M") + i + " " + y.toFixed(1);
    }
    lines += `<path d="${d}" stroke="url(#wave)" fill="none" opacity="${0.18 + 0.6 * Math.sin(j * 0.075)}" stroke-width=".84"/>`;
  }
  return `<svg viewBox="0 0 244 236" preserveAspectRatio="none"><defs><linearGradient id="wave" x1="0%" y1="40%" x2="100%" y2="65%"><stop stop-color="#487eff"/><stop offset=".45" stop-color="#8046fc"/><stop offset=".7" stop-color="#9165ff"/><stop offset="1" stop-color="#2fcdff"/></linearGradient></defs>${lines}</svg>`;
}
function toggleNav() {
  document.body.classList.toggle(innerWidth <= 980 ? "expanded" : "collapsed");
  if (document.body.classList.contains("expanded"))
    $("nav .active")?.focus({preventScroll:true});
  else workspace.focus({preventScroll:true});
  window.dispatchEvent(new Event("resize"));
}
window.addEventListener("resize",()=>{
  if(innerWidth>980)document.body.classList.remove("expanded");
});
document.addEventListener("keydown",e=>{
  if(e.key==="Escape" && document.body.classList.contains("expanded") && !dlg.open)
    toggleNav();
});
function go(i) {
  dlg.close();
  document.body.classList.remove("expanded");
  page = i;
  topOfPage();
  render();
}
function render() {
  const focusId = document.activeElement.id;
  const previousTop = workspace.scrollTop;
  // Dispose of Plotly's resize handlers before replacing their containers.
  if (window.Plotly) $$(".js-plotly-plot").forEach(el=>Plotly.purge(el));
  document.body.classList.toggle("landing",page===0);
  $("aside").innerHTML =
    `<button class="brand" onclick="go(0)" title="VectorCompress home">${identity}</button>
 <nav>${names.map((n, i) => (i == 0 ? "<small>WORKSPACE</small>" : i == 5 ? "<small>RESOURCES</small>" : "") + `<button class="${page === i ? "active" : ""}" onclick="go(${i})">${icon(pics[i])}${n}</button>`).join("")}</nav>
 <button class="blindLink" onclick="beginChallenge()">${icon("scan-eye")} Pixel Challenge</button>
 <div class="mesh">${mesh()}</div><div class="local"><span class="ico">${icon("shield-check")}</span><div>Local processing<small>Images stay on this device</small></div></div>`;
  drawHeader();
  const actions = `<div class="tools"><button onclick="upload()">${icon("upload")} Upload image</button><button class="primary" onclick="exportsMenu()">${icon("download")} Export ${icon("chevron-down")}</button></div>`;
  $("main").innerHTML = page===0 ? home() :
    `<div class="title"><div><h1>${page === 0 ? "VectorCompress" : names[page]}</h1><p>${descriptions[page]}</p></div>${page < 5 ? actions : ""}</div>` +
    [home, studio, analyzer, visualizer, analytics, learning, about][page]();
  if (page === 0) homeViewer();
  if (page === 1) {drawViewer($(".compare .viewer")); initProof();}
  if (page === 2) initInspector();
  if (page === 5) {
    for (const [id, text] of Object.entries(labDraft)) {
      const field = document.getElementById(id);
      if (field) field.value = text;
    }
  }
  initPage();
  workspace.scrollTop = previousTop;
  if (focusId === "rank" || focusId === "num")
    document.getElementById(focusId)?.focus({preventScroll:true});
  else if (document.activeElement === document.body && navigator.userActivation?.isActive)
    workspace.focus({preventScroll:true});
}
function studio() {
  return `<section class="card compare"><div class="row between"><div class="file grow"><span class="ico">${icon("file-image")}</span><div class="grow"><strong>${esc(I.name)}</strong><div class="meta">${I.original.join(" × ")} px <i></i> ${bytes(I.fileSize)} <i></i> ${I.channels === 3 ? "RGB" : "Grayscale"}${I.original[0] !== I.w || I.original[1] !== I.h ? " <i></i> Working at " + I.w + " × " + I.h : ""}</div></div></div>
 <div class="tools"><div class="tabs">${["Side by side", "Slider", "Difference"].map((t, i) => `<button class="${i === view ? "on" : ""}" onclick="view=${i};render()">${icon(["columns-2", "square-split-horizontal", "contrast"][i])}${t}</button>`).join("")}</div>${sym("maximize", "Expand and zoom comparison", "expandView()", "square")}</div></div>
 <div class="viewer"></div><div id="proofLine" class="evidence">Comparing pixels…</div></section>
 ${I.restored ? `<div class="note">Restored the saved k = ${I.restored} approximation. The decoded image is the new reference. Its original source cannot be recovered from discarded components.</div>` : ""}
 ${controls()}${metrics()}
 <section class="card stack"><div class="row between wrap"><h2>Compression breakdown</h2><button class="link" onclick="go(4)">View analytics ${icon("arrow-right")}</button></div>${breakdown()}</section>`;
}
function controls() {
  const modes = [
    "Manual",
    "Maximum compression",
    "Balanced",
    "High quality",
    "Auto energy",
    ...(C.mode === "Recommended" ? ["Recommended"] : []),
  ];
  return `<section class="card controls"><div><div class="controlTitle"><span>Compression mode</span></div>
 <div class="select">${icon(["sliders-horizontal", "minimize-2", "scale", "gem", "zap", "sparkles"][modes.indexOf(C.mode)])}${C.mode}<select aria-label="Compression mode" onchange="changeRank(${C.k},this.value)">${modes.map((m) => `<option ${m === C.mode ? "selected" : ""}>${m}</option>`).join("")}</select>${icon("chevron-down")}</div></div>
 <div><div class="controlTitle"><div class="row">Rank (k) ${sym("info", "How rank works", "guide()", "ghost hint")}</div><div class="row"><input id="num" aria-label="Selected rank" type="number" value="${C.k}" min="1" max="${I.limit}" onchange="changeRank(+this.value)"><span class="subtle">/ ${I.limit}</span>${sym("rotate-ccw", "Reset to balanced", "changeRank(1,'Balanced')")}</div></div>
 <input type="range" id="rank" aria-label="Rank" min="1" max="${I.limit}" value="${C.k}" style="--progress:${pct(C.k)}%" oninput="previewRank(this)" onchange="changeRank(+this.value)">
 <div class="ends"><span>1</span><span class="energyReadout">${energyText(C.energy)}% energy</span><span>${I.limit}</span></div></div></section>
 ${C.mode === "Auto energy" ? `<div class="note row wrap">Minimum retained energy <div class="tabs">${[80, 90, 95, 99].map((t) => `<button class="${C.target === t ? "on" : ""}" onclick="changeRank(1,'Auto energy',${t})">${t}%</button>`).join("")}</div>Smallest rank that meets the target. Even 95% energy can lose fine details.</div>` : ""}
 ${C.explanation ? `<div class="note">${esc(C.explanation)}</div>` : ""}
 ${C.byteReduction < 0 ? '<div class="note">Float32 factors use ' + fmt(-C.byteReduction, 1) + "% more memory than the raw 8-bit pixels.</div>" : ""}`;
}
function energyText(value) {
  return value < 100 && value >= 99.995 ? ">99.99" : fmt(value);
}
function pct(k) {
  return (100 * (k - 1)) / Math.max(1, I.limit - 1);
}
function changeRank(k, mode = "Manual", target = C.target) {
  if (!Number.isInteger(k) || k < 1 || k > I.limit) {
    toast("Choose a whole number from 1 to " + I.limit);
    render();
    return;
  }
  if (!waiting && k===C.k && mode===C.mode && target===C.target) {
    // A gallery thumbnail can open a different page at the same rank.
    if (page===1 && !$(".compare")) render();
    else showRankState(k,false);
    return;
  }
  if(!tour) showRankState(mode==="Manual"?k:I.presets[mode],true);
  send("rank", { k, mode, target }, "Updating image and metrics…");
}
function drawViewer(el, mode = view) {
  const a = `<img alt="Original" src="${png(I.source)}">`,
    b = `<img alt="Compressed" src="${png(C.preview)}">`;
  const original = '<span class="tag">Original</span>',
    processed = `<span class="tag purple ${mode === 1 ? "right" : ""}">Compressed · k = ${C.k}</span>`;
  el.className = "viewer" + (mode ? " single" : "");
  el.innerHTML =
    mode === 0
      ? `<div class="pane">${a + original}</div><div class="pane">${b + processed}</div>`
      : mode === 1
        ? `<div class="pane" style="--cut:${cut}%">${a + b + original + processed}<div class="cut" role="slider" tabindex="0" aria-label="Image divider" aria-valuenow="${cut}"><span>${icon("move-horizontal")}</span></div></div>`
        : '<div class="pane"><canvas></canvas><span class="tag">Absolute difference · 4× intensity</span></div>';
  if (mode !== 0) {
    el.style.setProperty("--image-aspect",I.w+"/"+I.h);
    el.style.setProperty("--aspect-number",I.w/I.h);
  }
  if (mode === 1) {
    const bar = el.querySelector(".cut"),
      move = (v) => {
        cut = Math.min(100, Math.max(0, v));
        positionDividers();
        if (dlg.open) magnify(zoomPoint.x, zoomPoint.y);
      };
    bar.onpointerdown = (e) => {
      if(e.button!==0 && e.type==="pointerdown")return;
      bar.setPointerCapture(e.pointerId);
      const {left,width}=bar.getBoundingClientRect();
      const span=visibleFraction(bar);
      move(50+((e.clientX-left)/width-.5)*100/span);
    };
    bar.onpointermove = (e) => {
      if (bar.hasPointerCapture(e.pointerId)) bar.onpointerdown(e);
    };
    bar.onkeydown = (e) => {
      if(["Home","End"].includes(e.key)){
        e.preventDefault(); move(e.key==="Home"?0:100);
      }
      if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
        e.preventDefault();
        move(cut + (e.key === "ArrowLeft" ? -2 : 2));
      }
    };
    positionDividers();
  }
  if (mode === 2) {
    const c = el.querySelector("canvas"),
      ctx = c.getContext("2d", { willReadFrequently: true });
    c.width = I.w;
    c.height = I.h;
    const inputs = [I.source, C.preview].map((data) => {
      let x = new Image();
      x.src = png(data);
      return x;
    });
    Promise.all(inputs.map((x) => x.decode())).then(() => {
      let [x, y] = inputs.map((img) => {
        ctx.drawImage(img, 0, 0);
        return ctx.getImageData(0, 0, c.width, c.height);
      });
      for (let i = 0; i < x.data.length; i++)
        if (i % 4 !== 3) x.data[i] = 4 * Math.abs(x.data[i] - y.data[i]);
      ctx.putImageData(x, 0, 0);
    });
  }
}
// Map the divider to the actual photo, including letterboxed portrait images.
function visibleFraction(divider) {
  if(divider.closest(".liveVisual")) return 1;
  if (divider.closest("dialog") && zoom>1) return 1;
  return Math.min(1, (divider.clientHeight*I.w)/(divider.clientWidth*I.h)) || 1;
}
function positionDividers() {
  $$(".cut").forEach(divider=>{
    const position=50+(cut-50)*visibleFraction(divider);
    divider.parentNode.style.setProperty("--cut",position+"%");
    divider.setAttribute("aria-valuenow",Math.round(cut));
  });
}
window.addEventListener("resize",positionDividers);
function modal(title, content, wide = false) {
  dlg.className = wide ? "wide" : "";
  dlg.innerHTML = `<div class="stack"><div class="row between"><h2>${title}</h2>${sym("x", "Close", "dlg.close()")}</div>${content}</div>`;
  if (!dlg.open) dlg.showModal();
  dlg.scrollTop = 0;
  dlg.querySelector("button")?.focus({preventScroll:true});
}
dlg.onclick = (e) => {
  if (e.target === dlg) {
    const r = dlg.getBoundingClientRect();
    if (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    )
      dlg.close();
  }
};
let zoomPoint = {x:50,y:50};
function expandView() {
  zoom = 1;
  zoomPoint = {x:50,y:50};
  modal(
    "Image comparison",
    `<div class="row between wrap"><div class="tabs">${[1, 2, 4, 8].map((x) => `<button class="${x === 1 ? "on" : ""}" onclick="zoom=${x};$$('dialog .tabs button').forEach(b=>b.classList.toggle('on',b===this));magnify(50,50)">${x}×</button>`).join("")}</div><small>Move over the image to inspect details</small></div><div class="viewer"></div>`,
    true,
  );
  drawViewer($("dialog .viewer"));
  $$("dialog .pane").forEach((p) => {
    p.onpointermove = (e) => {
      let r = p.getBoundingClientRect();
      magnify(
        ((e.clientX - r.x) / r.width) * 100,
        ((e.clientY - r.y) / r.height) * 100,
      );
    };
  });
}
function magnify(x, y) {
  zoomPoint = {x,y};
  if(view===1)positionDividers();
  $$("dialog .pane img,dialog .pane canvas").forEach((el) => {
    el.style.transformOrigin = x + "% " + y + "%";
    el.style.transform = "scale(" + zoom + ")";
    if (view === 1 && el.alt === "Compressed")
      el.style.clipPath = zoom===1 ? "" : "inset(0 0 0 " + (x + (cut - x) / zoom) + "%)";
  });
}
function upload() {
  modal(
    "Upload image",
    `<div id="drop" tabindex="0" role="button" onclick="$('#file').click()" onkeydown="if(event.key==='Enter')this.click()">${icon("image-up")}<h3>Drop a file or browse</h3><p>JPG or PNG up to 12 MiB · Saved NPZ up to 24 MiB</p></div><p>Images up to 20 megapixels are accepted. The longest edge is limited to 1,024 pixels for analysis.</p><button onclick="send('sample',{},'Loading Alpine Lake…')">${icon("image")} Use sample image</button>`,
  );
  const drop = $("#drop");
  drop.ondragover = (e) => {
    e.preventDefault();
    drop.classList.add("over");
  };
  drop.ondragleave = () => drop.classList.remove("over");
  drop.ondrop = (e) => {
    e.preventDefault();
    read(e.dataTransfer.files[0]);
  };
}
$("#file").onchange = (e) => {
  read(e.target.files[0]);
  e.target.value = "";
};
function read(f) {
  if (!f) return;
  if (
    !/\.(png|jpe?g|npz)$/i.test(f.name) ||
    f.size > (/\.npz$/i.test(f.name) ? 24 : 12) * 1048576
  ) {
    dlg.close();
    toast("Select a JPG or PNG up to 12 MiB or an NPZ up to 24 MiB.");
    return;
  }
  const reader = new FileReader();
  reader.onload = () =>
    send(
      "upload",
      { name: f.name, data: reader.result.split(",")[1] },
      "Reading and decomposing image…",
    );
  reader.onerror = () => {
    dlg.close();
    toast("File could not be read.");
  };
  reader.readAsDataURL(f);
}
let aDownload = false;
function exportsMenu() {
  const items = [
    [
      "image",
      "Compressed PNG",
      bytes(C.pngSize),
      "download('compressed.png',C.preview,true)",
    ],
    ["image", "Compressed JPEG", bytes(C.jpegSize), "send('jpg')"],
    ["file-archive", "SVD factors", "NPZ", "send('npz')"],
    [
      "file-text",
      "Analysis report",
      "HTML",
      "send('report',{},'Building report…')",
    ],
    ["file-spreadsheet", "Rank comparison", "CSV", "exportCsv()"],
    ["braces", "Mathematical results", "JSON", "exportMath()"],
  ];
  modal(
    "Export results",
    `<p>${esc(I.name)} · k = ${C.k}</p>` +
      items
        .map(
          ([ic, t, s, fn]) =>
            `<button class="option" onclick="dlg.close();${fn}">${icon(ic)}${t}<small>${s}</small></button>`,
        )
        .join("") +
      "<small>PNG and JPEG sizes depend on the encoder. Factor storage measures the numerical arrays before ZIP compression.</small>",
  );
}
function exportCsv() {
  if (comparison) download("performance.csv", comparison.csv);
  else {
    aDownload = true;
    send("compare", {}, "Measuring ranks…");
  }
}
function exportMath() {
  const { source, ...image } = I,
    { preview, ...result } = C;
  download(
    "mathematics.json",
    JSON.stringify(
      { image, result, lab, psnrNote: "null means positive infinity" },
      null,
      2,
    ),
  );
}
function guide() {
  modal(
    "Quick guide",
    `<p><b>1. Choose an image.</b> Start with Alpine Lake or upload a photo. Each color channel becomes a matrix.</p><p><b>2. Change rank k.</b> Each step adds another weighted pattern. Balanced keeps about one tenth of the available components, high quality about a third, and maximum compression keeps one. Auto energy picks the smallest k that reaches your target.</p><p><b>3. Inspect the result.</b> Drag the divider in Slider view, or use Difference to reveal errors at four times their intensity. Choose Inspect detail to compare matching crops and amplify the differences. Expand for linked zoom.</p><p><b>4. Check storage.</b> The ratio counts scalar values. Each saved factor value uses four bytes. See Analytics for actual sizes and quality measures.</p><button class="primary" onclick="recommend()">${icon("sparkles")} Recommend a rank</button>`,
  );
}
function recommend(error="") {
  const fields = [
    ["energy", "Energy (%)", 95, 0.01, 100],
    ["ratio", "Minimum scalar ratio", 3, 0.01, 10000],
    [
      "budget",
      "Factor budget (KiB)",
      Math.max(1, Math.ceil(C.raw / 1024)),
      0.01,
      100000,
    ],
    ["psnr", "Minimum PSNR (dB)", 24, 0, 120],
    ["ssim", "Minimum SSIM", 0.7, -1, 1],
  ];
  modal(
    "Recommend a rank",
    `${error?'<div class="note" role="alert">'+esc(error)+'</div>':''}<p>Search up to 14 ranks that meet your energy, ratio and memory limits. Choose the first that also meets your quality targets.</p><form class="stack" onsubmit="event.preventDefault();send('recommend',Object.fromEntries(new FormData(this)),'Checking quality targets…')"><div class="grid">${fields.map(([key, label, v, lo, hi]) => `<label><span>${label}</span><input type="number" step="any" required name="${key}" value="${esc(constraints[key]??v)}" min="${lo}" max="${hi}"></label>`).join("")}</div><button class="primary">Find and apply rank</button></form>`,
  );
}
if (parent === window && !isStandaloneWeb) {
  // The component requires the Python backend even when opened from disk.
  document.getElementById("rail").hidden = true;
  document.getElementById("rail").style.display = "none";
  workspace.style.marginLeft = "0";
  workspace.innerHTML = `<main><section class="card stack"><img width="52" src="vectorcompress.svg" alt=""><h1>VectorCompress</h1><p>This interface uses the local Python app for image calculations.</p><a class="btn primary" href="http://127.0.0.1:8521/">Open the local website</a></section></main>`;
} else {
  post("componentReady", { apiVersion: 1 });
  post("setFrameHeight", { height: 900 });
}
