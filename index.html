import { Chess } from "https://cdn.jsdelivr.net/npm/chess.js@1.4.0/+esm";

const $ = id => document.getElementById(id);
const chess = new Chess();
const ELO_KEY = "chessMasterElo_v1";
const HISTORY_KEY = "chessMasterHistory_v2";
const SETTINGS_KEY = "chessMasterSettings_v2";
const defaults = {rating:1200,games:0,wins:0,draws:0,losses:0,log:[]};
let ratingData = loadJSON(ELO_KEY, defaults);
let settings = loadJSON(SETTINGS_KEY, {theme:"classic",sound:true,vibration:true,player:"Gracz"});
let history = loadJSON(HISTORY_KEY, []);
let worker = null, engineReady = false, waiting = false, gameRated = false;
let selected = null, flipped = false, lastMove = null, clockTimer = null;
let whiteMs = 300000, blackMs = 300000, incrementMs = 0, lastTick = 0, clockRunning = false;
let gameStart = Date.now(), positions = [], analysisBusy = false, hintBusy = false;
let installPrompt = null, currentGameId = null;

const glyph = {k:"♚",q:"♛",r:"♜",b:"♝",n:"♞",p:"♟",K:"♔",Q:"♕",R:"♖",B:"♗",N:"♘",P:"♙"};
const levels = {
 2:{skill:0,depth:4,time:450}, 5:{skill:4,depth:7,time:900},
 10:{skill:9,depth:10,time:1700}, 16:{skill:15,depth:13,time:3000},
 20:{skill:20,depth:17,time:5000}
};
const styles = {
 classic:{skill:0,multi:1,label:"Klasyczny"},
 tactical:{skill:1,multi:1,label:"Taktyczny"},
 positional:{skill:0,multi:1,label:"Pozycyjny"},
 aggressive:{skill:1,multi:1,label:"Agresywny"},
 creative:{skill:-2,multi:3,label:"Kreatywny"}
};
function loadJSON(k,fallback){try{const x=JSON.parse(localStorage.getItem(k));return x??structuredClone(fallback)}catch{return structuredClone(fallback)}}
function saveJSON(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch{}}
function profile(){return levels[Number($("level").value)]||levels[10]}
function style(){return styles[$("opponent").value]||styles.classic}
function opponentElo(){return ({2:800,5:1200,10:1600,16:2000,20:2200})[Number($("level").value)]||1200}
function expected(r,o){return 1/(1+10**((o-r)/400))}
function renderElo(){
 $("rating").textContent=Math.round(ratingData.rating);$("played").textContent=ratingData.games;
 $("record").textContent=`${ratingData.wins}–${ratingData.draws}–${ratingData.losses}`;
 $("ratingInfo").textContent=ratingData.games<30?`Ranking lokalny · K=40 · ${30-ratingData.games} partii do zmiany K`:"Ranking lokalny · K=20";
 $("ratingLog").textContent=ratingData.log.slice(0,6).map(x=>`${x.result} ${x.delta>=0?"+":""}${x.delta} · rywal ${x.opponent}`).join(" | ")||"Brak wyników.";
 renderStats();
}
function renderStats(){
 const el=$("eloChart"); if(!el)return;
 const vals=[...ratingData.log].reverse().reduce((a,x)=>{a.push((a.at(-1)??1200)+x.delta);return a},[1200]);
 if(vals.length<2){el.innerHTML='<text x="150" y="46" text-anchor="middle" fill="#91a2af" font-size="11">Wykres pojawi się po partiach rankingowych</text>';return}
 const min=Math.min(...vals)-20,max=Math.max(...vals)+20,span=Math.max(1,max-min);
 const pts=vals.map((v,i)=>`${12+i*276/(vals.length-1)},${78-(v-min)/span*62}`).join(" ");
 el.innerHTML=`<polyline points="${pts}" fill="none" stroke="#e4c47f" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>`;
}
function saveRating(result){
 if(gameRated)return;gameRated=true;
 const score=result==="win"?1:result==="draw"?.5:0,opp=opponentElo(),k=ratingData.games<30?40:20;
 const delta=Math.round(k*(score-expected(ratingData.rating,opp)));
 ratingData.rating=Math.max(100,ratingData.rating+delta);ratingData.games++;
 if(score===1)ratingData.wins++;else if(score===0)ratingData.losses++;else ratingData.draws++;
 const label=score===1?"WYGRANA":score===0?"PORAŻKA":"REMIS";
 ratingData.log.unshift({result:label,delta,opponent:opp,date:new Date().toISOString()});
 ratingData.log=ratingData.log.slice(0,100);saveJSON(ELO_KEY,ratingData);renderElo();
 $("ratingDelta").textContent=`${label} · ${delta>=0?"+":""}${delta} ELO`;
}
function pieceSVG(p,sq){
 const black=p.color==="b",fill=black?"#18232b":"#fff0cf",stroke=black?"#05090d":"#806b49";
 const paths={k:'<path d="M50 8v22M39 19h22" stroke-width="6"/><path d="M31 38c0-11 8-17 19-17s19 6 19 17l-5 12H36z"/><path d="M27 51h46l7 13H20z"/><path d="M15 68h70v10H15z"/>',
 q:'<circle cx="22" cy="22" r="6"/><circle cx="50" cy="13" r="6"/><circle cx="78" cy="22" r="6"/><path d="M22 29l10 23h36l10-23-17 13-11-23-11 23z"/><path d="M29 56h42l7 10H22z"/><path d="M16 70h68v9H16z"/>',
 r:'<path d="M22 18h14v12h9V18h10v12h9V18h14v20H22z"/><path d="M27 39h46l-5 25H32z"/><path d="M22 65h56v8H22z"/><path d="M15 75h70v7H15z"/>',
 b:'<path d="M50 12c-12 0-19 10-19 20 0 8 5 14 12 19L31 64h38L57 51c7-5 12-11 12-19 0-10-7-20-19-20z"/><path d="M42 20l16 24" stroke="#8d7955" stroke-width="4"/><path d="M27 66h46v8H27z"/><path d="M17 76h66v7H17z"/>',
 n:'<path d="M25 73h55v9H20z"/><path d="M29 68c3-13 9-21 22-29-3-7-8-12-17-16l8-10c16 3 28 14 32 29l-4 12 9 14z"/><path d="M43 22l-5 13 14 7 11-11-8-9z"/><circle cx="58" cy="30" r="2.8" fill="#d8b36a"/>',
 p:'<circle cx="50" cy="24" r="13"/><path d="M39 40h22c-1 10-5 16-10 21-5-5-9-11-12-21z"/><path d="M31 62h38l7 9H24z"/><path d="M17 75h66v8H17z"/>'};
 return `<svg class="piece ${black?"piece-black":"piece-white"}" viewBox="0 0 100 90" aria-hidden="true"><g fill="${fill}" stroke="${stroke}" stroke-width="${black?3.4:2.6}" stroke-linejoin="round" stroke-linecap="round">${paths[p.type]}</g></svg>`;
}
function renderBoard(){
 const board=$("board");board.innerHTML="";
 const files=flipped?"hgfedcba":"abcdefgh",ranks=flipped?[1,2,3,4,5,6,7,8]:[8,7,6,5,4,3,2,1];
 const moves=selected?chess.moves({square:selected,verbose:true}):[];
 for(let ri=0;ri<8;ri++)for(let fi=0;fi<8;fi++){
  const rank=ranks[ri],file=files[fi],sq=file+rank,p=chess.get(sq),btn=document.createElement("button");
  const light=(("abcdefgh".indexOf(file)+(8-rank))%2===0);
  btn.className="square "+(light?"light":"dark");
  if(selected===sq)btn.classList.add("selected");
  if(moves.some(m=>m.to===sq))btn.classList.add("target");
  if(lastMove&&(lastMove.slice(0,2)===sq||lastMove.slice(2,4)===sq))btn.classList.add("last");
  if(p)btn.innerHTML=pieceSVG(p,sq);
  if(fi===0){const c=document.createElement("span");c.className="coords coord-rank";c.textContent=rank;btn.append(c)}
  if(ri===7){const c=document.createElement("span");c.className="coords coord-file";c.textContent=file;btn.append(c)}
  btn.setAttribute("aria-label",sq+(p?" "+p.color+" "+p.type:""));btn.onclick=()=>tap(sq);board.append(btn);
 }
 $("turn").textContent=chess.turn()==="w"?"Twój ruch":"Ruch przeciwnika";
 $("status").textContent=chess.isCheckmate()?"Szach-mat":chess.isDraw()?"Remis":chess.isCheck()?"Szach!":chess.turn()==="w"?"Gra trwa":"Przeciwnik myśli";
 $("moves").textContent=chess.history().length?chess.history().reduce((a,m,i)=>{if(i%2===0)a.push((Math.floor(i/2)+1)+". "+m);else a[a.length-1]+=" "+m;return a},[]).join("   "):"Brak ruchów.";
}
function sound(type="move"){
 if(!settings.sound)return;
 try{const C=window.AudioContext||window.webkitAudioContext,c=new C(),o=c.createOscillator(),g=c.createGain();o.connect(g);g.connect(c.destination);o.frequency.value=type==="capture"?220:type==="check"?660:420;g.gain.setValueAtTime(.07,c.currentTime);g.gain.exponentialRampToValueAtTime(.001,c.currentTime+.12);o.start();o.stop(c.currentTime+.13)}catch{}
}
function vibrate(){if(settings.vibration&&navigator.vibrate)navigator.vibrate(18)}
function setStatus(t){$("thinking").textContent=t}
function updateClockDisplay(){
 $("whiteClock").textContent=formatTime(whiteMs);$("blackClock").textContent=formatTime(blackMs);
 $("whiteClockBox").classList.toggle("active-clock",clockRunning&&chess.turn()==="w");
 $("blackClockBox").classList.toggle("active-clock",clockRunning&&chess.turn()==="b");
}
function formatTime(ms){const s=Math.max(0,Math.ceil(ms/1000));return `${Math.floor(s/60)}:${String(s%60).padStart(2,"0")}`}
function stopClock(){clockRunning=false;if(clockTimer)clearInterval(clockTimer);clockTimer=null;updateClockDisplay()}
function startClock(){if(clockRunning||chess.isGameOver())return;clockRunning=true;lastTick=Date.now();clockTimer=setInterval(()=>{const now=Date.now(),d=now-lastTick;lastTick=now;if(chess.turn()==="w")whiteMs-=d;else blackMs-=d;if(whiteMs<=0||blackMs<=0){whiteMs=Math.max(0,whiteMs);blackMs=Math.max(0,blackMs);stopClock();finishGame(chess.turn()==="w"?"loss":"win","Czas się skończył");}updateClockDisplay()},100)}
function configureClock(){
 const val=$("timeControl").value.split("+").map(Number);whiteMs=val[0]*60000;blackMs=whiteMs;incrementMs=(val[1]||0)*1000;stopClock();updateClockDisplay();
}
function addIncrement(color){if(color==="w")whiteMs+=incrementMs;else blackMs+=incrementMs;updateClockDisplay()}
function recordGame(result,reason){
 const item={id:currentGameId||Date.now(),date:new Date().toISOString(),result,reason,opponent:$("opponent").value,level:Number($("level").value),pgn:chess.pgn(),moves:chess.history(),rating:ratingData.rating};
 history.unshift(item);history=history.slice(0,100);saveJSON(HISTORY_KEY,history);renderHistory();
}
function finishGame(result,reason){
 if(gameRated)return;stopClock();waiting=false;selected=null;
 if(result==="win"||result==="loss"||result==="draw")saveRating(result);
 recordGame(result,reason);renderBoard();$("finishTitle").textContent=reason;$("finishResult").textContent=result==="win"?"Zwycięstwo":result==="loss"?"Porażka":"Remis";
 $("finishPanel").hidden=false;$("resign").disabled=true;$("drawOffer").disabled=true;sound("check");
}
function checkFinished(){
 if(chess.isCheckmate()){finishGame(chess.turn()==="w"?"loss":"win","Szach-mat");return true}
 if(chess.isDraw()){finishGame("draw","Remis");return true}
 return false;
}
function tap(sq){
 if(chess.turn()!=="w"||waiting||chess.isGameOver()||gameRated)return;
 if(selected){
  const m=chess.moves({square:selected,verbose:true}).find(x=>x.to===sq);
  if(m){
   let promotion="q";
   if(m.flags.includes("p")){const choice=prompt("Promocja: q=hetman, r=wieża, b=goniec, n=skoczek","q");promotion=(choice||"q").toLowerCase();if(!["q","r","b","n"].includes(promotion))promotion="q"}
   chess.move({from:selected,to:sq,promotion});lastMove=selected+sq;selected=null;positions.push(chess.fen());addIncrement("w");sound(m.captured?"capture":"move");vibrate();renderBoard();if(!checkFinished()){startClock();askEngine()}return;
  }
 }
 const p=chess.get(sq);selected=p&&p.color==="w"?sq:null;renderBoard();
}
function askEngine(){
 if(!engineReady||waiting||chess.isGameOver())return;
 waiting=true;setStatus("Przeciwnik analizuje…");
 const p=profile(),s=style(),skill=Math.max(0,Math.min(20,p.skill+s.skill));
 worker.postMessage("stop");worker.postMessage("setoption name Skill Level value "+skill);
 worker.postMessage("setoption name MultiPV value "+s.multi);
 worker.postMessage("position fen "+chess.fen());
 worker.postMessage("go depth "+p.depth+" movetime "+Math.round(p.time*s.multi));
}
function startEngine(){
 try{
  worker=new Worker("./engine/stockfish-19-lite-single.js");
  worker.onmessage=e=>{
   const line=String(e.data||"");
   if(line==="uciok"){worker.postMessage("setoption name Threads value 1");worker.postMessage("isready");return}
   if(line==="readyok"){engineReady=true;$("engineState").textContent="Stockfish 19 Lite · gotowy";setStatus("Twój ruch");return}
   if(line.startsWith("bestmove")){
    waiting=false;const m=line.split(/\s+/)[1];
    if(m&&m!=="(none)"&&chess.turn()==="b"){const from=m.slice(0,2),to=m.slice(2,4),promotion=m[4]||"q";chess.move({from,to,promotion});lastMove=from+to;positions.push(chess.fen());addIncrement("b");sound(chess.isCheck()?"check":"move");renderBoard();if(!checkFinished())setStatus("Twój ruch")}
    else checkFinished();
   }
   if(line.startsWith("info")&&line.includes("depth")){const d=line.match(/depth (\d+)/)?.[1];if(d)setStatus("Analiza · głębokość "+d)}
  };
  worker.onerror=()=>{$("engineState").textContent="Błąd silnika. Sprawdź folder engine.";setStatus("Silnik niedostępny")};
  worker.postMessage("uci");
 }catch(err){$("engineState").textContent="Błąd: "+err.message}
}
function newGame(){
 if(waiting&&worker)worker.postMessage("stop");waiting=false;gameRated=false;chess.reset();selected=null;lastMove=null;positions=[chess.fen()];currentGameId=Date.now();
 $("finishPanel").hidden=true;$("resign").disabled=false;$("drawOffer").disabled=false;
 configureClock();$("moves").textContent="Brak ruchów.";renderBoard();setStatus(engineReady?"Twój ruch":"Ładowanie silnika…");startClock();
}
function undo(){
 if(waiting||gameRated||!chess.history().length)return;
 stopClock();chess.undo();if(chess.turn()==="b")chess.undo();positions=[chess.fen()];selected=null;lastMove=null;renderBoard();startClock();
}
function offerDraw(){
 if(chess.isGameOver()||gameRated)return;
 if(chess.isDraw()||chess.isThreefoldRepetition()||chess.isDrawByFiftyMoves()){finishGame("draw","Remis zaakceptowany / zgłoszony");}
 else if(confirm("Zaproponować remis przeciwnikowi? W tej wersji komputer przyjmuje remis tylko w pozycji remisowej.")){
  const evalText=chess.isInsufficientMaterial()?"Remis przez niewystarczający materiał":"Komputer odrzuca propozycję remisu.";
  if(chess.isInsufficientMaterial())finishGame("draw",evalText);else alert(evalText);
 }
}
function renderHistory(){
 const box=$("historyList");if(!box)return;box.innerHTML="";
 if(!history.length){box.textContent="Nie rozegrano jeszcze partii.";return}
 history.slice(0,20).forEach(item=>{const d=document.createElement("div");d.className="history-item";const date=new Date(item.date).toLocaleDateString("pl-PL");d.innerHTML=`<div><b>${item.result==="win"?"Wygrana":item.result==="loss"?"Porażka":"Remis"}</b><small>${date} · ${item.moves.length} półruchów · poziom ${item.level}</small></div><button type="button">PGN</button>`;d.querySelector("button").onclick=()=>downloadText(`chess-master-${item.id}.pgn`,item.pgn);box.append(d)});
}
function downloadText(name,text){const a=document.createElement("a"),u=URL.createObjectURL(new Blob([text],{type:"text/plain"}));a.href=u;a.download=name;a.click();URL.revokeObjectURL(u)}
function exportCurrentPGN(){downloadText("chess-master-partia.pgn",chess.pgn({headers:true}))}
function runHint(){
 if(!engineReady||waiting||analysisBusy||chess.isGameOver())return;
 hintBusy=true;setStatus("Szukam najlepszego ruchu…");
 const p=profile();worker.postMessage("setoption name Skill Level value 20");worker.postMessage("position fen "+chess.fen());worker.postMessage("go depth "+Math.max(10,p.depth+3));
 const old=worker.onmessage;
 worker.onmessage=e=>{const line=String(e.data||"");if(line.startsWith("bestmove")){worker.onmessage=old;const m=line.split(/\s+/)[1];hintBusy=false;if(m&&m!=="(none)"){$("hintText").textContent=`Najlepszy ruch według Stockfisha: ${m.slice(0,2)} → ${m.slice(2,4)}${m[4]||""}`;setStatus("Twój ruch")}else setStatus("Brak wskazówki");}};
}
function runAnalysis(){
 if(!engineReady||analysisBusy||waiting)return;
 analysisBusy=true;$("analysisText").textContent="Silnik analizuje końcową pozycję…";
 worker.postMessage("setoption name Skill Level value 20");worker.postMessage("position fen "+chess.fen());worker.postMessage("go depth 16");
 const old=worker.onmessage;
 worker.onmessage=e=>{const line=String(e.data||"");if(line.startsWith("info")&&line.includes("score")){const cp=line.match(/score cp (-?\d+)/),mate=line.match(/score mate (-?\d+)/);if(cp)$("analysisText").textContent=`Ocena pozycji: ${(Number(cp[1])/100).toFixed(2)} (z perspektywy strony na ruchu)`;if(mate)$("analysisText").textContent=`Wymuszony mat: ${mate[1]} ruchów`;}
 if(line.startsWith("bestmove")){worker.onmessage=old;analysisBusy=false;const m=line.split(/\s+/)[1];$("analysisText").textContent+=" · Najlepszy ruch w tej pozycji: "+(m||"brak");}};
}
function applyTheme(){document.body.dataset.theme=settings.theme;$("theme").value=settings.theme}
function updateSettings(){settings.player=$("playerName").value.trim()||"Gracz";settings.theme=$("theme").value;settings.sound=$("soundToggle").checked;settings.vibration=$("vibrationToggle").checked;saveJSON(SETTINGS_KEY,settings);applyTheme()}
$("undo").onclick=undo;$("restart").onclick=newGame;$("flip").onclick=()=>{flipped=!flipped;renderBoard()};
$("resign").onclick=()=>{if(confirm("Czy na pewno chcesz poddać partię?"))finishGame("loss","Poddanie partii")};
$("drawOffer").onclick=offerDraw;$("hint").onclick=runHint;$("exportPgn").onclick=exportCurrentPGN;
$("timeControl").onchange=()=>{if(!chess.history().length)configureClock();else if(confirm("Zmienić czas i rozpocząć nową partię?"))newGame()};
$("level").onchange=()=>{$("engineState").textContent=`Stockfish 19 Lite · siła ${profile().skill}/20 · ELO przeciwnika orientacyjne`};
$("opponent").onchange=()=>{$("styleDescription").textContent=`Styl: ${style().label}. Ustawienia wyszukiwania zostaną zastosowane od następnego ruchu.`};
$("playerName").value=settings.player;$("theme").value=settings.theme;$("soundToggle").checked=settings.sound;$("vibrationToggle").checked=settings.vibration;
$("saveSettings").onclick=updateSettings;applyTheme();renderElo();renderHistory();positions=[chess.fen()];configureClock();renderBoard();startEngine();
$("analyze").onclick=runAnalysis;
window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();installPrompt=e;$("installApp").hidden=false});
$("installApp").onclick=async()=>{if(!installPrompt)return;installPrompt.prompt();await installPrompt.userChoice;installPrompt=null;$("installApp").hidden=true};
if("serviceWorker"in navigator)window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}));
