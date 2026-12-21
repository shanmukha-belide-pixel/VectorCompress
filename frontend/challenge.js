// The server chooses the deals and grades them. The clock runs only after both
// images decode. Results stay hidden until the last round.
let challenge=null, classCode="CLASS", liveURL="";
const seconds=ms=>(ms/1000).toFixed(2)+"s";
function beginChallenge(){
  if(waiting||tour||challenge)return;
  document.body.classList.remove("expanded");
  modal(`<span class="gameTitle">${icon("scan-eye")} Pixel Challenge</span>`,'<div id="challenge"></div>',true);
  dlg.classList.add("blindDialog");
  lobby();
}
function lobby(name=""){
  challenge={phase:"lobby",code:classCode};
  dlg.classList.remove("playing");
  $("#challenge").innerHTML=`<div class="lobbyHero leagueCover">
      <div class="leagueTag">LIVE MULTIPLAYER</div>
      <h3>Play as a class.</h3>
      <p>Compare color, detail and compression on your phones.</p>
      <div class="hostModes"><button id="hostLive" onclick="openClassroom()">${icon("qr-code")} Host live game ${icon("arrow-right")}</button>
      ${isStandaloneWeb?"":'<button class="localOnly" onclick="openClassroom(\'wifi\')">Same Wi-Fi only</button>'}</div>
    </div><div class="leagueGrid">
   <section class="entryPane">
    <h3>${icon("gamepad-2")} Play solo</h3>
    <p>Read each new question and choose A or B. You have 15 seconds for each of 10 rounds.</p>
    <form id="entry">
      <div class="teamFields"><label>Nickname<input id="nickname" required maxlength="20" autocomplete="off" placeholder="Your name" value="${esc(name)}"></label>
      <label>Class code<input id="roomCode" required pattern="[A-Za-z0-9\\-]{1,12}" maxlength="12" autocomplete="off" value="${esc(classCode)}" title="Use letters, numbers or hyphens"></label></div>
      <small>The class code selects the leaderboard for both modes.</small>
      <div id="leagueError" role="alert"></div>
      <button id="startMatch" class="primary">Start solo game ${icon("arrow-right")}</button>
    </form>
   </section>${boardPanel()}</div>`;
  $("#entry").onsubmit=startMatch;
  $("#roomCode").oninput=()=>{
    $("#roomCode").value=$("#roomCode").value.toUpperCase();
    const code=$("#roomCode").value;
    if(code!==challenge.code){
      $("#boardLabel").textContent=code||"—";
      $("#boardRows").innerHTML='<button class="link" onclick="refreshBoard()">View this leaderboard</button>';
    }else drawBoard();
  };
  dlg.scrollTop=0;
  refreshBoard();
}
async function openClassroom(access="online"){
  const field=$("#roomCode");
  if(challenge?.phase!=="lobby"||!field?.reportValidity())return;
  if(!liveURL && typeof ensureLiveUrl==="function") await ensureLiveUrl();
  if(!liveURL){$("#leagueError").textContent="Restart VectorCompress to host a game.";return}
  classCode=field.value;
  challenge.boardRequest?.abort();
  challenge.phase="hosting";
  challenge.access=access;
  showHostPanel();
}
function showHostPanel(){
  if(challenge?.phase!=="hosting")return;
  clearTimeout(challenge.hostTimer);
  const url=new URL(liveURL,location.href);
  url.searchParams.set("code",classCode);
  url.searchParams.set("access",challenge.access);
  url.searchParams.set("theme",document.body.classList.contains("dark")?"dark":"light");
  dlg.className="wide liveShell";
  dlg.innerHTML=`<div class="liveBar"><button onclick="dlg.close()">${icon("arrow-left")} Back to studio</button>
    <small>Closing this panel keeps the room open. Use End room to disconnect phones.</small>
    <a target="_blank" rel="noreferrer" href="${esc(url.href)}">Projector view ${icon("arrow-up-right")}</a></div>
    <div class="hostStart" role="status"><strong>Opening the classroom…</strong></div>
    <iframe title="Live classroom" allow="clipboard-write" src="${esc(url.href)}"></iframe>`;
  dlg.scrollTop=0;
  const g=challenge;
  g.hostTimer=setTimeout(()=>{
    if(challenge!==g||!$(".hostStart"))return;
    $(".hostStart").innerHTML=`<strong>The host panel didn’t respond</strong>
      <p>If the server restarted, reload VectorCompress and open Class game again.</p>
      <div><button onclick="showHostPanel()">Retry host</button>
      <a href="${esc(url.href)}" target="_blank" rel="noreferrer">Open in new tab</a></div>`;
  },7000);
}
window.addEventListener("message",event=>{
  if(challenge?.phase!=="hosting"||event.data?.type!=="classroom-ready")return;
  const frame=$("iframe[title='Live classroom']");
  if(!frame||event.source!==frame.contentWindow||event.origin!==new URL(frame.src).origin)return;
  clearTimeout(challenge.hostTimer);
  $(".hostStart")?.remove();
});
// Saved scores are independent of Streamlit's pending state and the live game.
async function refreshBoard(background=false){
  const g=challenge;
  if(!g||!["lobby","results"].includes(g.phase)||!dlg.open)return;
  const field=$("#roomCode"),code=field?.value??g.code;
  if(background&&(g.boardRequest||code!==g.code||waiting))return;
  if(!/^[A-Z0-9-]{1,12}$/.test(code)){
    if(!background)field?.reportValidity();
    return;
  }
  g.boardRequest?.abort();
  const controller=g.boardRequest=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),5000);
  if(g.code!==code)g.rows=undefined;
  classCode=g.code=code;
  if(!background&&!g.rows)$("#boardRows").textContent="Loading scores…";
  const current=()=>challenge===g&&g.boardRequest===controller&&dlg.open&&
    ["lobby","results"].includes(g.phase)&&!waiting&&(field?.value??code)===code;
  try{
    if(!liveURL && typeof ensureLiveUrl==="function") await ensureLiveUrl();
    if(!liveURL)throw new Error("No score service");
    const res=await fetch(liveURL+"best?code="+encodeURIComponent(code),{cache:"no-store",signal:controller.signal});
    if(!res.ok)throw new Error("Scores unavailable");
    const rows=await res.json();
    if(!Array.isArray(rows))throw new Error("Invalid scores");
    if(current()&&(!background||JSON.stringify(g.rows)!==JSON.stringify(rows))){
      g.rows=rows;drawBoard(false);
    }
  }catch{
    if(current()&&!g.rows)$("#boardRows").innerHTML='<p>Saved scores are unavailable. You can still host a game.</p><button class="link" onclick="refreshBoard()">Retry scores</button>';
  }finally{
    clearTimeout(timeout);
    if(g.boardRequest===controller)g.boardRequest=null;
  }
}
setInterval(()=>refreshBoard(true),3000);
function boardPanel(){
  return `<section class="boardCard">
   <div class="boardHeading"><h3>${icon("trophy")} Leaderboard</h3>${sym("refresh-ccw","Refresh leaderboard","refreshBoard()")}</div>
   <div class="boardCode">Class <b id="boardLabel">${esc(challenge.code)}</b><span>Best run per player</span></div>
   <div id="boardRows" aria-live="polite">Loading scores…</div>
   <div class="boardFoot">${icon("info")} Timeouts count as 15 seconds and score zero.</div>
   </section>`;
}
function drawBoard(focusPlayer=true){
  const g=challenge;
  if(!g||!$("#boardRows"))return;
  const rows=g.rows||[];
  $("#boardLabel").textContent=g.code;
  $("#boardRows").innerHTML=rows.length?`<table class="leagueTable"><thead><tr><th>#</th><th>Player</th><th>Score</th><th>Time</th></tr></thead>
    <tbody>${rows.map(r=>`<tr class="${g.result?.best.name===r.name?"isMe":""}">
     <td><span class="place place${r.place}">${r.place}</span></td><td>${esc(r.name)}</td>
     <td><b>${r.score}</b>/10</td><td>${seconds(r.ms)}</td></tr>`).join("")}</tbody></table>`:
   `<div class="emptyBoard"><div>${icon("medal")}</div><strong>First place is open</strong><p>Finish ten rounds to post the first score for this class.</p></div>`;
  if(focusPlayer)$("#boardRows .isMe")?.scrollIntoView({block:"nearest"});
}
function leagueRequest(op,fields){
  if(waiting||!challenge)return;
  challenge.op=op;
  send("league",{op,...fields},op==="finish"?"Saving score…":"Preparing the game…");
}
function startMatch(e){
  e.preventDefault();
  if(waiting)return;
  const name=$("#nickname").value.trim(),code=$("#roomCode").value;
  if(!name){$("#leagueError").textContent="Enter a nickname.";return;}
  $("#leagueError").textContent="";
  leagueRequest("start",{name,code});
}
function leagueReply(r){
  const g=challenge;
  if(!g||!dlg.open)return;
  if(!r.code||r.error){
    const error=r.error||"The game server needs a restart.";
    if(g.op==="finish"){
      $("#challenge").innerHTML=`<p role="alert">${esc(error)}</p><div class="heroCtas"><button onclick="lobby()">Back to lobby</button><button class="primary" onclick="saveScore()">Try again</button></div>`;
    }else $("#leagueError").textContent=error;
    return;
  }
  classCode=g.code=r.code;
  if(g.op==="finish"){
    g.rows=r.rows;g.result=r.result;showResults();return;
  }
  Object.assign(g,{name:r.name,game:r.game,photos:r.cards,choices:[],limit:r.limit,phase:"loading"});
  dlg.classList.add("playing");
  showRound();
}
async function showRound(){
  const g=challenge;
  if(!g||!dlg.open)return;
  const index=g.choices.length, scene=g.photos[index],root=$("#challenge");
  g.phase="loading";
  if(!index)root.innerHTML='<div role="status" class="tourLoad">Loading both photos…</div>';
  const images=scene.paths.map((path,i)=>{
    const im=new Image();
    if(scene.focus){
      const [x,y]=scene.focus[i];
      im.style.transformOrigin=`${x}% ${y}%`;
      im.style.transform="scale(2)";
    }
    im.alt="Photo "+(i?"B":"A");im.draggable=false;im.src=path;
    return im;
  });
  try{await Promise.all(images.map(im=>im.decode()));}
  catch{
    if(challenge===g&&dlg.open)root.innerHTML='<p role="alert">One photo could not load. The timer is stopped.</p><button onclick="showRound()">Try again</button>';
    return;
  }
  if(challenge!==g||!dlg.open)return;
  root.innerHTML=`<div class="matchHead">
    <div class="matchInfo">Round ${index+1} <span>/ 10</span></div>
    <div class="gameSteps" aria-hidden="true">${g.photos.map((_,i)=>`<i class="${i<=index?"current":""}"></i>`).join("")}</div>
    <div class="clockFace" role="timer">${icon("timer")} <strong id="timeLeft">15s</strong></div></div>
    <div class="timeTrack"><div></div></div>
    <div class="roundTools"><h3 tabindex="-1">${esc(scene.question)}</h3><span>${esc(g.name)}</span></div>
    <div class="pairs">${["A","B"].map(letter=>`<button class="candidate" data-guess="${letter}" aria-label="Choose photo ${letter}" onclick="vote('${letter}')"><span>${letter}</span></button>`).join("")}</div>
    <div class="voteBar"><span id="verdict" aria-live="polite">Tap a photo or press A or B.</span>
      <div class="pickButtons"><button onclick="vote('A')">A</button><button onclick="vote('B')">B</button></div>
    </div>`;
  $$(".candidate").forEach((node,i)=>node.prepend(images[i]));
  $(".roundTools h3").focus({preventScroll:true});
  dlg.scrollTop=0;
  const digits=$("#timeLeft"),line=$(".timeTrack div");
  g.phase="vote";
  g.start=performance.now();
  function tick(){
    if(challenge!==g||!dlg.open||g.phase!=="vote"||index!==g.choices.length)return;
    const remain=Math.max(0,g.limit-(performance.now()-g.start));
    line.style.transform=`scaleX(${remain/g.limit})`;
    digits.textContent=Math.ceil(remain/1000)+"s";
    root.classList.toggle("urgent",remain<=5000);
    if(!remain){vote("");return;}
    g.tick=setTimeout(tick,70);
  }
  tick();
}
function vote(choice){
  const g=challenge;
  if(!g||!dlg.open||g.phase!=="vote")return;
  const ms=Math.min(g.limit,Math.floor(performance.now()-g.start));
  if(ms>=g.limit)choice="";
  g.phase="locked";
  clearTimeout(g.tick);
  g.choices.push({choice,ms});
  $$(".candidate,.pickButtons button").forEach(el=>el.disabled=true);
  if(choice)$(`[data-guess="${choice}"]`).classList.add("picked");
  $("#verdict").textContent=choice?`${choice} locked in`:"Time’s up";
  g.next=setTimeout(()=>{
    if(challenge!==g||!dlg.open)return;
    if(g.choices.length===g.photos.length)saveScore();
    else showRound();
  },choice?470:850);
}
function saveScore(){
  const g=challenge;
  g.phase="saving";
  $("#challenge").innerHTML='<div class="tourLoad" role="status">Checking your answers…</div>';
  leagueRequest("finish",{game:g.game,choices:g.choices});
}
function showResults(){
  const g=challenge,{score,ms,best}=g.result;
  g.phase="results";
  dlg.classList.remove("playing");
  $("#challenge").classList.remove("urgent");
  $("#challenge").innerHTML=`<div class="leagueGrid resultsBox">
    <section class="finishPane">
     <div class="leagueCover"><div class="leagueTag">${score===10?"PERFECT GAME":"MATCH COMPLETE"}</div><h3>${score} / 10</h3><div class="rulesLine">${icon("timer")} ${seconds(ms)} total</div></div>
     <h3>${esc(g.name)}</h3>
     <p>Personal best · ${best.score}/10 in ${seconds(best.ms)}<br>${g.choices.filter(x=>!x.choice).length} timed out</p>
     <div class="finishBtns"><button class="primary" onclick="lobby()">${icon("users")} Next player</button>
     <button id="replay" onclick="lobby(challenge.name)">${icon("rotate-ccw")} Play again</button></div>
     </section>${boardPanel()}</div>`;
  drawBoard();
  $(".finishBtns .primary").focus({preventScroll:true});
  dlg.scrollTop=0;
}
document.addEventListener("keydown",e=>{
  if(challenge?.phase!=="vote"||!dlg.open||e.repeat||e.ctrlKey||e.altKey||e.metaKey)return;
  const key=e.key.toUpperCase();
  if(key==="A"||key==="B")vote(key);
});
document.addEventListener("DOMContentLoaded",()=>{
  dlg.addEventListener("close",()=>{
    if(!challenge||dlg.open)return;
    clearTimeout(challenge.tick);
    clearTimeout(challenge.next);
    clearTimeout(challenge.hostTimer);
    challenge.boardRequest?.abort();
    challenge=null;
    dlg.classList.remove("playing","blindDialog","liveShell");
    dlg.innerHTML="";
  });
});
