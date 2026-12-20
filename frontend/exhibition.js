// The same rank selection drives the overview, studio, demo and blind test.
const identity = `<img src="mark.svg" alt=""><span>Vector<span>Compress</span></span>`;
function frontHeader(dark,choices){
  const sections=["Studio","Vector spaces","SVD","Analytics","Math lab","About"];
  return `<div class="frontBar">
    <button class="brand" title="VectorCompress home" onclick="topOfPage()">${identity}</button>
    <div class="frontLinks">${sections.map((s,i)=>`<button onclick="go(${i+1})">${s}</button>`).join("")}</div>
    <div class="frontActions"><div class="themes" role="group" aria-label="Color theme">${choices}</div>
    <button class="classEntry" onclick="beginChallenge()" aria-label="Class game">${icon("gamepad-2")} <span>Class game</span></button>
    ${sym("menu","Open navigation","toggleNav()","ghost square frontMenu")}</div>
    </div>`;
}
function home(){
  const count=C.k;
  const stats=[
    ["zap","Energy retained",energyText(C.energy)+"%", "Of total squared intensity","#8255f6"],
    ["scan-eye","Structural similarity",fmt(C.ssim,3),"SSIM · 1 is a perfect match","#007bdc"],
    ["database","Factor storage",bytes(C.factors),"Raw pixels · "+bytes(C.raw),"#00a590"],
    [C.byteReduction<0?"arrow-up-right":"arrow-down-to-line",C.byteReduction<0?"Extra memory":"Memory saved",fmt(Math.abs(C.byteReduction),1)+"%","Float32 factors vs. uint8",C.byteReduction<0?"#df7325":"#d1549d"]
  ];
  return `<div class="vista">
    <div class="frontWidth">
    <section class="spotlight">
      <div class="intro">
        <div class="overline">${icon("layers")} SVD image compression</div>
        <h1>One image.<br><span id="patternCount" class="inkGradient ${count>999?"longCount":""}">${count} layer${count===1?"":"s"}.</span></h1>
        <p>Explore how singular value decomposition rebuilds a photo, one layer at a time.</p>
        <div class="heroCtas">
          <button class="primary" onclick="go(1)">Open studio ${icon("arrow-right")}</button>
          <button onclick="startTour()">${icon("circle-play")} Watch demo</button>
        </div>
      </div>
      <div class="liveFrame">
        <div class="liveVisual"><div id="heroPicture"></div></div>
        <div class="liveControl"><div class="row between">
          <label for="rank">Rank <span>k</span> <output id="rankValue">${C.k}</output><small> / ${I.limit}</small></label>
          <button class="link" onclick="upload()">${icon("upload")} Upload image</button>
        </div>
        <input id="rank" type="range" min="1" max="${I.limit}" value="${C.k}" aria-label="Rank" style="--progress:${pct(C.k)}%" oninput="homeRank(this)" onchange="changeRank(+this.value)" ${I.limit===1?"disabled":""}>
        <div class="ends"><span>More compression</span><span>More detail</span></div></div>
      </div>
    </section>
    <div class="dataRibbon">${stats.map(([ic,label,val,sub,col])=>`<div class="ribbonItem" style="--stat:${col}"><div class="ribbonLabel">${icon(ic)}${label}</div><strong>${val}</strong><small>${sub}</small></div>`).join("")}</div>
    </div></div>
    <div class="frontWidth underFold">
      <section class="challengePromo">
        <div class="promoText"><div class="overline">${icon("gamepad-2")} Class challenge</div><h2>Pixel Challenge</h2>
        <p>10 visual questions &nbsp; / &nbsp; 15 seconds each &nbsp; / &nbsp; Live leaderboard</p></div>
        <button onclick="beginChallenge()">Start challenge ${icon("arrow-right")}</button>
      </section>
      <div class="discoverHeading"><h2>Explore the mathematics</h2><button class="link" onclick="guide()">${icon("book-open")} Quick guide</button></div>
      <div class="studyLinks">${["Inspect individual pixels and basis vectors.","Read the spectrum and find the strongest patterns.","Compare rank, quality and actual memory use.","Build your own matrix and solve it step by step."].map((text,i)=>`<button class="studyTile" onclick="go(${i+2})"><div class="row between"><span class="ico">${icon(pics[i+2])}</span>${icon("arrow-up-right")}</div><h3>${names[i+2]}</h3><p>${text}</p></button>`).join("")}</div>
    </div>`;
}
function homeRank(el){
  const k=Number(el.value);
  showRankState(k,false);
  $("#rankValue").textContent=k;
  $("#patternCount").textContent=k+" layer"+(k===1?"":"s")+".";
  el.style.setProperty("--progress",pct(k)+"%");
  el.setAttribute("aria-valuetext",`${k} components per channel`);
}
function homeViewer(){
  const el=$("#heroPicture");
  drawViewer(el,1);

}
