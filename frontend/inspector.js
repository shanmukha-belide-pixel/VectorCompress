// The same lossless working PNG displayed in the studio supplies the RGB samples.
// Coordinates shown in the interface start at one. Arrays start at zero.
let region=null;
const channelNames=["Red","Green","Blue"];
function channelName(){return I.channels===1?"Gray":channelNames[channel]}
function channelPicker(){
  if(I.channels===1)return '<span class="monoChannel">Grayscale</span>';
  return `<div class="tabs rgb" role="group" aria-label="Color channel">${channelNames.map((name,i)=>`<button aria-pressed="${i===channel}" class="${i===channel?'on':''}" onclick="channel=${i};render()"><i></i>${name}</button>`).join("")}</div>`;
}
function channels(){
  return `<div class="row between wrap"><div class="file"><span class="ico">${icon("image")}</span><div><b>${esc(I.name)}</b><p>${I.h} rows × ${I.w} columns · ${I.channels===1?"Grayscale":"RGB"}</p></div></div>${channelPicker()}</div>`;
}
function mat(a,d=3){
  const cols=a[0]?.length||1;
  const format=x=>Math.abs(x)<.5*10**-d?fmt(0,d):fmt(x,d);
  const max=Math.max(0,...a.flat().map(Math.abs));
  const cells=a.map((row,i)=>row.map((x,j)=>{
    const opacity=max?6+Math.round(Math.abs(x)*18/max):3;
    const value=format(x);
    return `<span title="Row ${i+1}, column ${j+1} · ${x}" style="--amount:${opacity}%;--tone:${x<0?"#06b6b3":"#8963fd"}">${value}</span>`;
  }).join("")).join("");
  const digits=Math.max(...a.flat().map(x=>format(x).length),4);
  return `<div class="matrixFit"><div class="numberMatrix${a.length===1?" series":""}" style="--cols:${cols};--digits:${digits}">${cells}</div></div>`;
}
function analyzer(){
  const r=I.ranks[channel], m=I.h, n=I.w;
  const basis=I.basis[channel].map(row=>row.slice(0,r));
  const count=Math.min(6,n), rows=Math.min(6,m);
  return `<div class="metrics vectorStats">
  ${metric("grid-3x3","#7353ea","Ambient dimension",m,"","Entries per column")}
  ${metric("layers","#1c93eb","Matrix rank",r,"","Independent directions")}
  ${metric("axis-3d","#0ba88e","Basis size",r,"","Dimension of the span")}
  ${metric("columns-2","#f48b36","Nullity",n-r,"","Free coefficients")}</div>
  <section class="card inspector">
   <div class="row between wrap inspectTitle">
   <div class="row"><div><h2>Pixel inspector</h2><p class="sourceLine" title="${esc(I.name)}">${esc(I.name)} · ${n} × ${m} px</p></div></div>
   ${channelPicker()}</div>
   <div class="inspectGrid">
     <div class="scanSide">
       <div class="scanArea"><div id="patchSource" tabindex="0" role="button" aria-label="Choose a pixel region. Use the arrow keys to move." style="--shape:${n/m}">
       <img draggable="false" id="sampledImage" alt="${esc(I.name)}" src="${png(I.source)}">
       <span id="anchor" hidden><i></i></span></div></div>
       <div class="inspectFoot row">${icon("crosshair")}<span>Click a region or move with the arrow keys.</span></div>
     </div>
     <div class="heatSide">
       <div class="row between"><h3>${channelName()} channel</h3><small id="extent">${rows} × ${count} pixels</small></div>
       <div class="heat" id="pixelBlock" style="--cols:${count};--rows:${rows};--heat:${I.channels===1?'#8493aa':['#ff4668','#05bd86','#4383ff'][channel]}" aria-label="Pixel intensities"></div>
       <div class="row between inspectFoot"><div class="ramp">0 <i style="--heat:${I.channels===1?'#8493aa':['#ff4668','#05bd86','#4383ff'][channel]}"></i> 255</div>
       <button id="useSelection" class="link" disabled>Open in lab ${icon("arrow-right")}</button></div>
     </div>
   </div>
  </section>
  <div class="grid">
   ${card("Orthonormal column basis", r ? `<p>First ${basis.length} entries of ${Math.min(6,r)} basis vectors from U. Each column has unit length in the full matrix.</p>${mat(basis)}<button onclick="send('basis',{channel})">${icon('download')} Full basis CSV</button>` : "<p>The zero space has the empty basis and dimension zero.</p>")}
   ${card("Are the columns independent?",`<div class="note"><b>${r===n?"Independent":"Dependent"} columns</b> · Rank ${r} of ${n} columns</div>
   <p>The columns belong to ℝ<sup>${m}</sup>. Their span consists of all possible linear combinations Ax. A basis needs ${r} vectors to generate that span.</p><p>Each row belongs to ℝ<sup>${n}</sup>. The rows are ${r===m?"independent":"dependent"}.</p>
   <details><summary>View the NumPy calculation</summary><pre>U, s, Vt = np.linalg.svd(A, full_matrices=False)
tol = s[0] * max(A.shape) * np.finfo(float).eps
rank = np.count_nonzero(s > tol)
basis = U[:, :rank]
independent = rank == A.shape[1]</pre></details><button class="link" onclick="go(5)">Try your own vectors ${icon("arrow-right")}</button>`)}
  </div>
  <section class="card stack"><h2>Rows and columns as vectors</h2><p id="vectors" aria-live="polite"></p></section>`;
}
async function initInspector(){
  const img=$("#sampledImage"), surface=$("#patchSource"), heat=$("#pixelBlock");
  try {await img.decode()}catch{if(img.isConnected)toast("Unable to decode the pixel preview.");return}
  if(!img.isConnected)return;
  const n=I.w, m=I.h, rows=Math.min(6,m), cols=Math.min(6,n);
  const buffer=document.createElement("canvas");buffer.width=n;buffer.height=m;
  const ctx=buffer.getContext("2d",{willReadFrequently:true});
  ctx.drawImage(img,0,0);
  function choose(x,y){
    x=Math.max(0,Math.min(n-cols,Math.round(x)));
    y=Math.max(0,Math.min(m-rows,Math.round(y)));
    const raw=ctx.getImageData(x,y,cols,rows).data;
    const matrix=Array.from({length:rows},(_,i)=>Array.from({length:cols},(_,j)=>raw[(i*cols+j)*4+channel]));
    region={x,y};
    const anchor=$("#anchor");
    anchor.hidden=false;
    anchor.style.left=(x+cols/2)/n*100+"%";
    anchor.style.top=(y+rows/2)/m*100+"%";
    $("#extent").textContent=`Rows ${y+1}–${y+rows} · Cols ${x+1}–${x+cols}`;
    heat.innerHTML=matrix.map((row,i)=>row.map((val,j)=>`<span style="--opacity:${(4+val*0.19).toFixed(2)}%" title="Row ${y+i+1}, column ${x+j+1}">${val}</span>`).join("")).join("");
    $("#vectors").innerHTML=`Row ${y+1}, columns ${x+1}–${x+cols} &nbsp; <b>[${matrix[0].join(", ")}]</b><br>Column ${x+1}, rows ${y+1}–${y+rows} &nbsp; <b>[${matrix.map(r=>r[0]).join(", ")}]ᵀ</b>`;
    $("#useSelection").disabled=false;
    $("#useSelection").onclick=()=>studyBlock(matrix);
  }
  function point(e){
    const r=surface.getBoundingClientRect();
    choose((e.clientX-r.left)*n/r.width-cols/2,(e.clientY-r.top)*m/r.height-rows/2);
  }
  if(!region)choose(n*.5,m*.49);else choose(region.x,region.y);
  surface.onpointerdown=e=>{if(e.button!==0)return;surface.setPointerCapture(e.pointerId);point(e)};
  surface.onpointermove=e=>{if(surface.hasPointerCapture(e.pointerId)&&e.buttons)point(e)};
  surface.onkeydown=e=>{
    const diff={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key];
    if(diff){e.preventDefault();const step=e.shiftKey?10:1;choose(region.x+step*diff[0],region.y+step*diff[1])}
    if(["Enter"," "].includes(e.key)){e.preventDefault();$("#useSelection").click()}
    if(e.key==="Home"){e.preventDefault();choose(0,0)}
    if(e.key==="End"){e.preventDefault();choose(n-cols,m-rows)}
  };
}
