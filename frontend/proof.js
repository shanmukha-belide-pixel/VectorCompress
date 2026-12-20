// Keep the last finished result identifiable while a new rank is selected.
function showRankState(k,loading){
  const pane=$("main .viewer .pane:last-child");
  if(!pane)return;
  let status=pane.querySelector(".rankState");
  if(!loading && k===C.k && !waiting){status?.remove();return;}
  if(!status){
    status=document.createElement("div");
    status.className="rankState";
    status.setAttribute("role","status");
    pane.append(status);
  }
  status.textContent=(loading?"Computing":"Release to apply")+(k?" k = "+k:" new rank")+"…";
}
async function initProof(){
  const line=$("#proofLine"),w=I.w,h=I.h;
  const source=[I.source,C.preview].map(data=>{
    const im=new Image(); im.src=png(data);return im;
  });
  try{
    await Promise.all(source.map(im=>im.decode()));
    if(!line.isConnected)return;
    const temp=document.createElement("canvas");
    temp.width=w;temp.height=h;
    const ctx=temp.getContext("2d",{willReadFrequently:true});
    const [a,b]=source.map(im=>{
      ctx.drawImage(im,0,0);
      return ctx.getImageData(0,0,w,h).data;
    });
    let count=0,sum=0,peak=0,hot=Math.floor(h/2)*w+Math.floor(w/2);
    for(let i=0;i<a.length;i+=4){
      const r=Math.abs(a[i]-b[i]),g=Math.abs(a[i+1]-b[i+1]),blue=Math.abs(a[i+2]-b[i+2]);
      const delta=Math.max(r,g,blue);
      if(delta)count++;
      sum+=r+g+blue;
      if(delta>peak){peak=delta;hot=i/4;}
    }
    const mean=sum/(w*h*3),avg=mean>0&&mean<.005?"&lt;0.01":fmt(mean);
    line.innerHTML=`<div class="scoreStack"><span>${icon("scan-eye")}<b>${count?count.toLocaleString("en-US"):"Exact match"}</b> ${count?count===1?"pixel changed":"pixels changed":""}</span>
    <span>Average change <b>${avg} / 255</b></span></div>
    <button class="link">${icon("zoom-in")} Inspect detail</button>`;
    line.querySelector("button").onclick=()=>inspectPixels({source,w,h,count,avg,peak,hot});
  }catch{if(line.isConnected)line.textContent="Could not read the preview pixels. Select the view again to retry.";}
}

function inspectPixels({source,w,h,count,avg,peak,hot}){
  const cw=Math.min(108,w,Math.max(1,Math.round(h*1.45))),ch=Math.min(h,Math.max(1,Math.round(cw/1.45)));
  let x,y,gain=8;
  modal("Pixel comparison · k = "+C.k,`<div class="proofFacts">
    <div><small>Pixels changed</small><b>${count.toLocaleString("en-US")} / ${(w*h).toLocaleString("en-US")}</b></div>
    <div><small>Average change per channel</small><b>${avg} / 255</b></div>
    <div><small>Largest change</small><b>${peak} / 255</b></div>
    <div><small>Structural similarity</small><b>${fmt(C.ssim,4)}</b></div></div>
    <div class="inspectCompare">${["Original","Compressed","Difference"].map(t=>`<figure><figcaption>${t}</figcaption><canvas width="${cw}" height="${ch}" aria-label="${t} detail"></canvas></figure>`).join("")}</div>
    <div class="proofTools"><span id="cropLocation"></span><div class="row">Amplify difference <div class="tabs">${[1,4,8,16].map(n=>`<button data-gain="${n}">${n}×</button>`).join("")}</div></div></div>
    <div class="proofMap"><canvas width="${w}" height="${h}" tabindex="0" aria-label="Select an area using the arrow keys"></canvas>
    <div><h3>${count?"Where did the pixels change?":"Every pixel matches."}</h3>
    <p>${count?"Select an area on the map or use the arrow keys. Black means no change. Only the difference panel is amplified.":"The compressed and original images have identical pixel values at this working resolution."}</p>
    ${count?`<button class="link">${icon("focus")} Find largest change</button>`:""}</div></div>`,true);
  dlg.classList.add("proofDialog");
  const map=$(".proofMap canvas"),m=map.getContext("2d");
  map.style.setProperty('--aspect',w/h);
  const ctx=$$(".inspectCompare canvas").map(c=>c.getContext("2d",{willReadFrequently:true}));
  function paint(cx,cy){
    x=Math.max(0,Math.min(w-cw,Math.round(cx-cw/2)));
    y=Math.max(0,Math.min(h-ch,Math.round(cy-ch/2)));
    m.drawImage(source[0],0,0);
    m.lineWidth=Math.max(1,w/100);m.strokeStyle="#141536";m.strokeRect(x,y,cw,ch);
    m.lineWidth=Math.max(1,w/170);m.strokeStyle="white";m.strokeRect(x,y,cw,ch);
    const [a,b]=source.map((im,i)=>{
      ctx[i].drawImage(im,x,y,cw,ch,0,0,cw,ch);
      return ctx[i].getImageData(0,0,cw,ch);
    });
    for(let i=0;i<a.data.length;i++)if(i%4!==3)a.data[i]=gain*Math.abs(a.data[i]-b.data[i]);
    ctx[2].putImageData(a,0,0);
    $("#cropLocation").textContent=`${cw} × ${ch} px at (${x}, ${y})`;
    $$("[data-gain]").forEach(el=>{
      el.classList.toggle("on",Number(el.dataset.gain)===gain);
      el.setAttribute("aria-pressed",Number(el.dataset.gain)===gain);
    });
  }
  $$("[data-gain]").forEach(el=>el.onclick=()=>{gain=Number(el.dataset.gain);paint(x+cw/2,y+ch/2);});
  map.onclick=e=>{
    const r=map.getBoundingClientRect();
    paint(w*(e.clientX-r.left)/r.width,h*(e.clientY-r.top)/r.height);
  };
  map.onkeydown=e=>{
    const move={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
    if(!move)return;
    e.preventDefault();paint(x+cw/2+move[0]*8,y+ch/2+move[1]*8);
  };
  const reset=()=>paint(hot%w,Math.floor(hot/w));
  if(count)$(".proofMap button").onclick=reset;
  reset();
}
