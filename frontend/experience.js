// Interface preferences are kept on this computer. No image data is persisted.
const preferenceKey = "vectorcompress:theme";
let tour = null;
try {
  const saved=localStorage.getItem(preferenceKey);
  document.body.classList.toggle("dark",saved === "dark" || (!saved && matchMedia("(prefers-color-scheme: dark)").matches));
} catch { /* Browsers may disable preference storage. */ }

function drawHeader(){
  const dark=document.body.classList.contains("dark");
  const choices=["Light","Dark"].map((label,i)=>{
    const active=dark===!!i;
    return `<button class="themeOption" title="${active?label+' mode':'Switch theme'}" aria-label="${label} mode" aria-pressed="${active}" onclick="setTheme(${i})">${icon(i?"moon":"sun")}<span>${label}</span></button>`;
  }).join("");
  if(page===0){$("header").innerHTML=frontHeader(dark,choices);return;}
  $("header").innerHTML=`<div class="row headStart">${sym("panel-left","Toggle sidebar","toggleNav()")}<button class="miniBrand" title="VectorCompress home" onclick="go(0)"><img src="mark.svg" alt="VectorCompress"></button><i class="divider"></i><span class="crumb">${page<5?"Workspace":"Resources"}</span>${icon("chevron-right")}<b>${names[page]}</b></div>
  <div class="row headTools">
  <button class="demoButton" onclick="startTour()" title="Rank demo" aria-label="Rank demo">${icon("circle-play")}<span>Rank demo</span></button>
  <button class="ghost guide" onclick="guide()" title="Quick guide" aria-label="Quick guide">${icon("book-open")}<span>Quick guide</span></button>
  <i class="divider"></i>
  <div class="themes" role="group" aria-label="Color theme">${choices}</div></div>`;
}
function setTheme(dark) {
  if(document.body.classList.contains("dark")===!!dark)return;
  document.body.classList.toggle("dark",!!dark);
  try {localStorage.setItem(preferenceKey,dark?"dark":"light")} catch {}
  drawHeader();
  const css=getComputedStyle(document.body);
  const get=k=>css.getPropertyValue(k).trim();
  $$(".js-plotly-plot").forEach(el=>{
    const style={"font.color":get("--sub"),"hoverlabel.bgcolor":get("--paper"),"hoverlabel.bordercolor":get("--line"),
      "hoverlabel.font.color":get("--ink"),"xaxis.gridcolor":get("--line"),"yaxis.gridcolor":get("--line")};
    if(el.id==="span"){
      style.plot_bgcolor=get("--hover");
      const axes=el.data.some(t=>t.type==="scatter3d")?["scene.xaxis","scene.yaxis","scene.zaxis"]:["xaxis","yaxis"];
      for(const axis of axes){
        style[axis+".gridcolor"]=get("--line");style[axis+".zerolinecolor"]=get("--sub");style[axis+".color"]=get("--muted");
        if(axis.startsWith("scene"))style[axis+".backgroundcolor"]=get("--paper");
      }
    }
    Plotly.relayout(el,style);
  });
  $(page===0?'.themeOption[aria-pressed="false"]':'.themeOption[aria-pressed="true"]').focus({preventScroll:true});
}
function previewRank(el){
  const k=Number(el.value);
  showRankState(k,false);
  $("#num").value=k;
  el.style.setProperty("--progress",pct(k)+"%");
  const energy=I.energy[k-1];
  $(".energyReadout").textContent=energyText(energy)+"% energy";
  el.setAttribute("aria-valuetext",`${k} components, ${fmt(energy)} percent energy`);
}

// Each step uses the same Python pipeline as a manual rank change. The timer
// waits for the displayed image and only then starts the next interval.
function startTour(){
  if(waiting || tour)return;
  const steps=[...new Set([1,Math.max(1,Math.round(I.limit*.01)),I.presets.Balanced,I.presets["High quality"],I.limit])].sort((a,b)=>a-b);
  tour={steps,index:0,auto:false,timer:null};
  modal("Rank demo",'<section id="tour"></section>',true);
  dlg.classList.add("tourDialog");
  showStep(0);
}
function tourPause(){
  if(!tour)return;
  clearTimeout(tour.timer);
  tour.auto=false;
}
function showStep(index){
  if(!tour || waiting)return;
  clearTimeout(tour.timer);
  tour.index=Math.max(0, Math.min(index,tour.steps.length-1));
  const k=tour.steps[tour.index];
  if(C.k===k){updateTour();return}
  $("#tour").setAttribute("aria-busy","true");
  if(!$("#tour").childElementCount)$("#tour").innerHTML=`<div class="tourLoad">Building the first pattern…</div>`;
  send("rank",{mode:"Manual",k,target:C.target},`Building rank ${k}…`);
}
function manualStep(i){
  tourPause();
  showStep(i);
}
function playTour(){
  if(!tour||waiting)return;
  if(tour.auto){tourPause();updateTour();return}
  tour.auto=true;
  showStep(tour.index===tour.steps.length-1?0:tour.index+1);
}
function updateTour(){
  if(!tour || !dlg.open)return;
  const {steps,index}=tour;
  const last=index===steps.length-1;
  if(last)tourPause();
  const title=last?"Every component":index===0?"One weighted pattern":C.k===I.presets.Balanced?"The balanced preset":C.k===I.presets["High quality"]?"The high-quality preset":"Adding structure";
  const quality=C.mse===0?"Every displayed pixel matches the reference.":`Mean squared error is ${fmt(C.mse)}. Compare the edges and textures.`;
  const storage=C.factors>C.raw?`Factors now take ${fmt(C.factors/C.raw)}× the raw memory.`:`The factors save ${fmt(C.byteReduction,1)}% of the raw memory.`;
  const stats=[["Energy retained",energyText(C.energy)+"%"],["SSIM",fmt(C.ssim,3)],["Factor memory",bytes(C.factors)],["Raw pixels",bytes(C.raw)]];
  const btns=steps.map((k,i)=>`<button onclick="manualStep(${i})" aria-pressed="${i===index}" class="${i===index?'on':''}">k = ${k}</button>`).join("");
  const box=$("#tour");
  box.removeAttribute("aria-busy");
  box.innerHTML=`<div class="tourHeading row between wrap"><h3>${index+1} / ${steps.length} &nbsp; ${title}</h3><div class="tabs">${btns}</div></div>
  <div class="viewer"><div class="pane"><img src="${png(I.source)}" alt="Original working image"><span class="tag">Original</span></div><div class="pane"><img src="${png(C.preview)}" alt="Rank ${C.k} reconstruction"><span class="tag purple">Compressed · k = ${C.k}</span></div></div>
  <div class="tourStats">${stats.map(([name,value])=>`<div><small>${name}</small><strong>${value}</strong></div>`).join("")}</div>
  <p aria-live="polite">${quality} ${storage}</p>
  <div class="row between wrap tourButtons"><button onclick="manualStep(${index-1})" ${index===0?"disabled":""}>${icon("chevron-left")} Back</button>
  ${steps.length>1?`<button class="primary" onclick="playTour()">${icon(tour.auto?"pause":"play")}${tour.auto?"Pause":last?"Replay":"Play demo"}</button>`:""}
  <button onclick="${last?'dlg.close()':'manualStep('+(index+1)+')'}">${last?'Finish':'Next'} ${icon(last?"check":"chevron-right")}</button></div>
  <small>Each step updates the studio. Closing keeps the displayed rank.</small>`;
  if(tour.auto)tour.timer=setTimeout(()=>showStep(tour.index+1),3400);
}
document.addEventListener("keydown",e=>{
  if(!tour || !$("#tour") || !dlg.open || waiting)return;
  if(["ArrowLeft","ArrowRight"].includes(e.key)){
    e.preventDefault();
    manualStep(tour.index+(e.key==="ArrowLeft"?-1:1));
  }
});
document.addEventListener("DOMContentLoaded",()=>{
  dlg.addEventListener("close",()=>{
    if(!tour)return;
    tourPause();tour=null;
    dlg.innerHTML="";
    if(!waiting)render();
  });
});
