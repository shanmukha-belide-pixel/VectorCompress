"use strict";
const host=document.body.dataset.role==="host";
const $=s=>document.querySelector(s);
const main=$("main"),params=new URLSearchParams(location.search);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const formatTime=t=>(t/1000).toFixed(2)+"s";
const storageKey="player:"+location.pathname;
let pid="",state,invite="",qr="",screen="",counter=0,lastResponse=0;
let stopped=false,busy=false,polling=false,deadline=0,prefetch=[],lastRows="";
try{pid=sessionStorage.getItem(storageKey)||""}catch{}
document.body.classList.toggle("dark",params.get("theme")==="dark"||(!host&&matchMedia("(prefers-color-scheme:dark)").matches));
const codes=()=>`<div class="eyebrow">${esc(state.code)} &nbsp; / &nbsp; 10 rounds</div>`;
const trophy=`<svg class="trophy" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 3h10v7a5 5 0 0 1-10 0Zm10 2h4v2c0 3-2 4-4 4M7 5H3v2c0 3 2 4 4 4m5 4v5m-5 1h10"/></svg>`;
const avatar=name=>`<span class="avatar a${name.codePointAt(0)%5}">${esc([...name][0].toUpperCase())}</span>`;
const board=()=>`<section class="panel scores">
  <div class="boardTitle"><h2>${trophy} Live leaderboard</h2><span id="players"></span></div>
  <div id="ranks"></div>
  <p class="caption">Most correct wins. Faster answers break ties.</p>
</section>`;
function status(text,off=false){
  $("#network").textContent=text;
  $(".status").classList.toggle("offline",off);
}
function refreshRanks(){
  if(!$("#ranks"))return;
  const list=state.rows,lobby=state.phase==="lobby"||state.phase==="countdown";
  $("#players").textContent=`${list.length} player${list.length===1?"":"s"}`;
  const key=JSON.stringify(list)+lobby;
  if(key===lastRows)return;
  lastRows=key;
  $("#ranks").innerHTML=list.length?`<table><thead><tr><th>#</th><th>Player</th>${lobby?"<th>Joined</th>":"<th>Score</th><th>Time</th>"}</tr></thead><tbody>
    ${list.map((r,i)=>`<tr class="${r.name===state.name?"me":""}"><td><span class="rank ${lobby?"":"r"+r.place}">${lobby?i+1:r.place}</span></td><td><div class="player">${avatar(r.name)}<span>${esc(r.name)}${r.name===state.name?" (you)":""}</span></div></td>${lobby?'<td class="ready">Ready</td>':`<td class="points">${r.score}/10</td><td>${formatTime(r.ms)}</td>`}</tr>`).join("")}
  </tbody></table>`:`<div class="empty"><div class="people"><span></span><span></span><span></span></div><h3>Waiting for players</h3><p>Names appear here as classmates join.</p></div>`;
}
function hostView(){
  const lobby=state.phase==="lobby",end=state.phase==="finished";
  const online=state.access==="online",connecting=state.access==="connecting";
  const trouble=state.access==="failed";
  const winner=state.rows.filter(r=>r.place===1).map(r=>esc(r.name)).join(", ");
  return `<div class="layout"><section class="panel presenter">
    ${codes()}
    ${lobby&&(connecting||trouble)?`<div class="setup">
       ${connecting?'<span class="spinner"></span>':""}
       <h1>${connecting?"Opening room":"Link unavailable"}</h1>
       <p role="status">${esc(state.connection)}</p>
       ${trouble?'<button class="primary" data-act="online">Retry mobile link</button>':""}
       <button class="link" data-act="wifi">Use same Wi-Fi only</button></div>`:
    lobby?`<h1>Scan to join</h1><p>${online?"Use mobile data or any Wi-Fi.":"Use the same Wi-Fi as this laptop."}</p>
      <img class="qr" src="${qr}" alt="Scan this QR code to join the live game">
      <div class="url">${esc(invite)}</div>
      <button id="goLive" class="primary" data-act="start" disabled>Start together</button>
      <div class="joinActions"><a href="${qr}" download="VectorCompress-QR.png">Save QR</a><button class="link" data-act="copy">Copy link</button>${online?"":'<button class="link enableOnline" data-act="online">Enable mobile data</button>'}</div>`:
      end?`<h1>Final standings</h1><div class="champion"><div>★</div><strong>${winner}</strong><p>${state.rows[0].score} correct · ${formatTime(state.rows[0].ms)}</p></div><button class="primary" data-act="again">New match</button>`:
      `<h1>${state.phase==="countdown"?"Get ready":state.phase==="pause"?"Round complete":"Round "+(state.round+1)+" of 10"}</h1>
       ${state.phase==="play"?`<h2 class="hostQuestion">${esc(state.question)}</h2>`:""}
       <div class="bigTimer" id="seconds"></div><div class="track"><i></i></div><p id="answered"></p>
       <div class="rounds">${Array.from({length:10},(_,i)=>`<span class="${i<state.round?'past':i===state.round?'now':''}">${i+1}</span>`).join("")}</div>`}
    <button class="end" data-act="stop">End room</button></section>${board()}</div>`;
}
function guestView(){
  if(!state.pid&&state.phase==="lobby")return `<div class="guest">
    <div class="banner">${codes()}<h1>Pixel Challenge</h1><span>15 seconds per round</span></div>
    <section class="panel"><h2>Join the game</h2>
    <p>Compare color, light and compression. Read the question and choose A or B.</p>
    <form id="join"><label>Nickname<input id="playerName" autocomplete="off" maxlength="20" placeholder="Your nickname" required></label>
    <button class="primary">Join class</button></form></section>${board()}</div>`;
  if(!state.pid)return `<div class="guest"><section class="panel">${codes()}<h2>${state.phase==="finished"?"Final standings":"Match in progress"}</h2><p>Watch the scores here. You can join when the host opens the next game.</p></section>${board()}</div>`;
  const name=esc(state.name);
  if(state.phase==="lobby")return `<div class="guest"><section class="panel center welcome">${codes()}<h1>You’re in, ${name}!</h1><p>Keep this page open. Your host will start the countdown.</p><button data-act="leave" class="link">Leave lobby</button></section>${board()}</div>`;
  if(state.phase==="countdown")return `<section class="panel center welcome">${codes()}<h1>Get ready, ${name}</h1><div class="bigTimer" id="seconds"></div><p>Each round has a new question. Tap A or B.</p></section>`;
  const row=state.rows.find(r=>r.name===state.name);
  if(state.phase==="finished")return `<div class="guest"><div class="banner">${codes()}<h1>${row.score} / 10 correct</h1>Place ${row.place} · ${formatTime(row.ms)} total</div>${board()}<p class="center">Keep this page open for the next match.</p></div>`;
  if(state.choice||state.phase==="pause")return `<div class="guest"><section class="panel center">${codes()}<h2>${state.choice?"Choice "+state.choice+" locked in":"Time’s up"}</h2>
    <p id="answered"></p><div class="track"><i></i></div><div class="tinyClock" id="seconds"></div></section>${board()}</div>`;
  return `<section class="play"><div class="bar"><strong>Round ${state.round+1} / 10</strong><span id="seconds" class="timer"></span></div>
    <div class="track"><i></i></div><h2 aria-live="polite">${esc(state.question)}</h2>
    <div class="cards">${state.images.map((path,i)=>{
      const crop=state.focus?.[i];
      const style=crop?`transform:scale(2);transform-origin:${crop[0]}% ${crop[1]}%`:"";
      return `<button data-pick="${i?"B":"A"}" aria-label="Choose photo ${i?"B":"A"}"><img src="${esc(path)}" style="${style}" alt="" draggable="false"><span>${i?"B":"A"}</span></button>`;
    }).join("")}</div>
    <p>${name} · ${row.score} correct · Tap A or B</p></section>`;
}
function draw(s){
  if(s.phase==="closed"){
    stopped=true;status("Closed",true);
    main.innerHTML=`<section class="panel center"><h1>Room closed</h1><p>${host?"Phone access is off.":"Scan the new QR code to rejoin."}</p>${host?'<button class="primary" data-act="open">Open new room</button>':""}</section>`;
    screen="";return;
  }
  state=s;deadline=performance.now()+s.remaining;
  document.body.dataset.phase=s.phase;
  if(s.phase==="countdown"||s.phase==="pause"){
    clearTimeout(call.transition);
    call.transition=setTimeout(()=>call("state"),s.remaining+15);
  }
  if(s.invite!==undefined){invite=s.invite;qr=s.qr}
  if(!host){
    pid=s.pid||"";
    try{sessionStorage.setItem(storageKey,pid)}catch{}
  }
  const key=[s.game,s.phase,s.round,s.choice,s.name,s.access,s.connection,invite].join("|");
  if(key!==screen){
    lastRows="";screen=key;
    main.innerHTML=host?hostView():guestView();
    window.scrollTo(0,0);
    if(s.preload||s.images)prefetch=[...(s.images||[]),...(s.preload||[])].map(path=>{const im=new Image();im.src=path;return im});
  }
  if($("#goLive")){
    $("#goLive").disabled=!s.rows.length;
    $("#goLive").textContent=s.rows.length?"Start together":"Waiting for the first player";
  }
  if($("#answered"))$("#answered").textContent=s.phase==="countdown"?"Starting together":`${s.rows.filter(r=>r.answered).length} of ${s.rows.length} answered${s.phase==="pause"?" · Moving on":""}`;
  refreshRanks();clock();
}
function clock(){
  if(!$("#seconds")||!state)return;
  const ms=Math.max(0,deadline-performance.now());
  $("#seconds").textContent=state.phase==="pause"?"✓":Math.ceil(ms/1000)+(state.phase==="countdown"?"":"s");
  main.classList.toggle("hurry",state.phase==="play"&&ms<=5000);
  if($(".track i"))$(".track i").style.transform=`scaleX(${Math.min(1,ms/(state.phase==="countdown"?5000:15000))})`;
}
async function call(op,fields={}){
  const passive=op==="state";
  if(passive&&(stopped||busy||polling))return;
  if(!passive&&busy)return;
  if(passive)polling=true;
  else{busy=true;$("#error").textContent="";stopped=false}
  const n=++counter;
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),4500);
  try{
    const response=await fetch("events",{method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({op,pid,code:params.get("code")||"CLASS",
        ...(host?{access:params.get("access")||"wifi",known:invite}:{}),...fields}),signal:controller.signal});
    if(!response.ok)throw new Error("Unavailable");
    const data=await response.json();
    if(n<lastResponse||n<counter)return;
    lastResponse=n;
    if(data.error){$("#error").textContent=data.error;if(op==="open")retry();return}
    status(host?({online:"Mobile data + Wi-Fi",wifi:"Same Wi-Fi",connecting:"Connecting",failed:"Offline"}[data.access]||"Live"):"Live",data.access==="failed");
    if($("#error").dataset.offline){$("#error").textContent="";delete $("#error").dataset.offline}
    draw(data);
  }catch{
    if(n!==counter)return;
    status("Reconnecting",true);
    if(op==="open")retry();
    else{
      $("#error").dataset.offline="true";
      $("#error").textContent="Connection lost. Check mobile data or Wi-Fi. If the host ended this room, scan the next QR code.";
    }
  }finally{
    clearTimeout(timeout);
    if(passive)polling=false;else busy=false;
  }
}
function retry(){
  stopped=true;main.innerHTML='<section class="panel center"><h2>Could not open the room</h2><p>Check the laptop’s connection and reopen Class game if the app restarted.</p><button class="primary" data-act="open">Try again</button></section>';
}
document.addEventListener("submit",e=>{
  e.preventDefault();call("join",{name:$("#playerName").value.trim()});
});
document.addEventListener("click",async e=>{
  const b=e.target.closest("button");
  if(!b||busy)return;
  if(b.dataset.pick){call("vote",{choice:b.dataset.pick,round:state.round,game:state.game});return}
  const op=b.dataset.act;
  if(op==="copy"){
    try{await navigator.clipboard.writeText(invite);b.textContent="Copied"}
    catch{const r=document.createRange();r.selectNodeContents($(".url"));getSelection().removeAllRanges();getSelection().addRange(r);b.textContent="Press Ctrl+C"}
    return;
  }
  if(op==="stop"&&b.textContent==="End room"){
    b.textContent="Confirm end room";
    setTimeout(()=>b.textContent="End room",4500);return;
  }
  if(op)call(op);
});
if(host&&window.parent!==window)window.parent.postMessage({type:"classroom-ready"},"*");
call(host?"open":"state");
setInterval(()=>call("state"),700);
setInterval(clock,80);
document.addEventListener("visibilitychange",()=>{if(!document.hidden)call("state")});
