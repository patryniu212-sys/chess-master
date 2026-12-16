import { Chess } from "https://cdn.jsdelivr.net/npm/chess.js@1.4.0/+esm";

const $ = id => document.getElementById(id);
const chess = new Chess();

const GLYPH = {
k:`<path d="M50 8v22M39 19h22" stroke="currentColor" stroke-width="6" stroke-linecap="round"/><path d="M31 38c0-11 8-17 19-17s19 6 19 17l-5 12H36z"/><path d="M27 51h46l7 13H20z"/><path d="M15 68h70v10H15z"/>`,
q:`<circle cx="22" cy="22" r="6"/><circle cx="50" cy="13" r="6"/><circle cx="78" cy="22" r="6"/><path d="M22 29l10 23h36l10-23-17 13-11-23-11 23z"/><path d="M29 56h42l7 10H22z"/><path d="M16 70h68v9H16z"/>`,
r:`<path d="M22 18h14v12h9V18h10v12h9V18h14v20H22z"/><path d="M27 39h46l-5 25H32z"/><path d="M22 65h56v8H22z"/><path d="M15 75h70v7H15z"/>`,
b:`<path d="M50 12c-12 0-19 10-19 20 0 8 5 14 12 19L31 64h38L57 51c7-5 12-11 12-19 0-10-7-20-19-20z"/><path d="M42 20l16 24" stroke="#8d7955" stroke-width="4" stroke-linecap="round"/><path d="M27 66h46v8H27z"/><path d="M17 76h66v7H17z"/>`,
n:`<path d="M25 73h55v9H20z"/><path d="M29 68c3-13 9-21 22-29-3-7-8-12-17-16l8-10c16 3 28 14 32 29l-4 12 9 14z"/><path d="M43 22l-5 13 14 7 11-11-8-9z"/><circle cx="58" cy="30" r="2.8" fill="#d8b36a"/>`,
p:`<circle cx="50" cy="24" r="13"/><path d="M39 40h22c-1 10-5 16-10 21-5-5-9-11-12-21z"/><path d="M31 62h38l7 9H24z"/><path d="M17 75h66v8H17z"/>`
};

function pieceSvg(p) {
 const black = p.color === "b";
 const fill = black ? "#18232b" : "#fff0cf";
 const stroke = black ? "#05090d" : "#806b49";
 return `<svg class="piece" viewBox="0 0 100 90" aria-hidden="true"><g fill="${fill}" stroke="${stroke}" stroke-width="${black?3.4:2.6}" stroke-linejoin="round" stroke-linecap="round">${GLYPH[p.type]}</g></svg>`;
}

let selected = null;
let flipped = false;
let worker = null;
let engineReady = false;
let waiting = false;
let lastMove = null;
let gameRated = false;
let engineMode = "play";
let hintMove = null;

let whiteTime = 300;
let blackTime = 300;
let clockHandle = null;
let clockStarted = false;
let activeClock = null;

const STORE = "chessMasterElo_v1";
const HISTORY = "chessMaster3History_v1";

const opponentRating = () => ({
 2:800, 5:1200, 10:1600, 16:2000, 20:2200
}[Number($("level").value)] || 1200);

function loadRating() {
 try {
  return JSON.parse(localStorage.getItem(STORE)) || {
   rating:1200,games:0,wins:0,draws:0,losses:0,log:[]
  };
 } catch {
  return {rating:1200,games:0,wins:0,draws:0,losses:0,log:[]};
 }
}

let ratingData = loadRating();

function saveRating() {
 localStorage.setItem(STORE,JSON.stringify(ratingData));
 renderRating();
}

function expectedScore(r,opp) {
 return 1/(1+Math.pow(10,(opp-r)/400));
}

function getHistory() {
 try {
  return JSON.parse(localStorage.getItem(HISTORY)) || [];
 } catch {
  return [];
 }
}

function saveGame(result) {
 const items = getHistory();
 items.unshift({
  date:new Date().toLocaleString("pl-PL"),
  result,
  pgn:chess.pgn(),
  moves:chess.history().length
 });
 localStorage.setItem(HISTORY,JSON.stringify(items.slice(0,40)));
 renderHistory();
}

function renderHistory() {
 const el = $("historyList");
 const items = getHistory();

 el.innerHTML = items.length
  ? items.slice(0,12).map(x =>
   `<div class="gameitem"><strong>${x.result}</strong> · ${x.moves} półruchów<br><span class="muted">${x.date}</span><br><button class="small" data-pgn="${encodeURIComponent(x.pgn)}">Pobierz PGN</button></div>`
  ).join("")
  : "<div class='hint'>Nie masz jeszcze zapisanych partii.</div>";

 el.querySelectorAll("[data-pgn]").forEach(b => {
  b.onclick = () => download(
   "chess-master-game.pgn",
   decodeURIComponent(b.dataset.pgn)
  );
 });
}

function renderRating() {
 $("rating").textContent = Math.round(ratingData.rating);
 $("played").textContent = ratingData.games;
 $("record").textContent =
  `${ratingData.wins}–${ratingData.draws}–${ratingData.losses}`;

 $("ratingInfo").textContent = ratingData.games < 30
  ? `Ranking prowizoryczny · K=40 · ${30-ratingData.games} partii do zmiany współczynnika.`
  : "Ranking ustabilizowany · K=20.";

 $("ratingLog").textContent = ratingData.log.length
  ? ratingData.log.slice(0,8).map(x =>
   `${x.result} · ${x.delta>=0?"+":""}${x.delta} ELO · rywal ${x.opponent}`
  ).join(" | ")
  : "Brak zakończonych partii.";

 renderAchievements();
}

function renderAchievements() {
 const a = [
  ["Pierwszy krok",ratingData.games>=1,"Rozegraj pierwszą partię."],
  ["Dziesięć partii",ratingData.games>=10,"Zagraj 10 partii."],
  ["Pierwsze zwycięstwo",ratingData.wins>=1,"Wygraj z komputerem."],
  ["Seria zwycięstw",ratingData.wins>=5,"Zdobądź 5 zwycięstw."],
  ["Mistrzowski poziom",ratingData.rating>=1800,"Osiągnij 1800 ELO."]
 ];

 $("achievements").innerHTML = a.map(x =>
  `<div class="feature"><div class="ico">${x[1]?"🏆":"🔒"}</div><div><strong>${x[0]} ${x[1]?'<span class="badge">Odblokowano</span>':""}</strong><p>${x[2]}</p></div></div>`
 ).join("");
}function finishRatedGame() {
 if (gameRated || !chess.isGameOver()) return;

 gameRated = true;
 stopClock();

 const result = chess.isCheckmate()
  ? (chess.turn()==="w" ? 0 : 1)
  : 0.5;

 const opp = opponentRating();
 const k = ratingData.games < 30 ? 40 : 20;
 const delta = Math.round(
  k*(result-expectedScore(ratingData.rating,opp))
 );

 ratingData.rating = Math.max(100,Math.round(ratingData.rating+delta));
 ratingData.games++;

 if (result===1) ratingData.wins++;
 else if (result===0) ratingData.losses++;
 else ratingData.draws++;

 const label = result===1 ? "WYGRANA" : result===0 ? "PORAŻKA" : "REMIS";

 ratingData.log.unshift({result:label,delta,opponent:opp});
 ratingData.log = ratingData.log.slice(0,30);

 saveRating();
 saveGame(label);

 $("ratingDelta").textContent =
  `${label} · ${delta>=0?"+":""}${delta} ELO`;

 $("thinking").textContent = "Partia zakończona";
}

function endOnTime(color) {
 if (gameRated) return;

 gameRated = true;
 stopClock();

 const label = color==="w" ? "PORAŻKA · CZAS" : "WYGRANA · CZAS";
 const result = color==="w" ? 0 : 1;
 const opp = opponentRating();
 const k = ratingData.games<30 ? 40 : 20;
 const delta = Math.round(
  k*(result-expectedScore(ratingData.rating,opp))
 );

 ratingData.rating = Math.max(100,ratingData.rating+delta);
 ratingData.games++;

 if (result===1) ratingData.wins++;
 else ratingData.losses++;

 ratingData.log.unshift({result:label,delta,opponent:opp});
 ratingData.log = ratingData.log.slice(0,30);

 saveRating();
 saveGame(label);

 $("status").textContent = label;
 $("ratingDelta").textContent =
  `${label} · ${delta>=0?"+":""}${delta} ELO`;
}

const styleConfig = () => ({
 stockfish:{time:0,skill:20},
 tactical:{time:1100,skill:13},
 positional:{time:1500,skill:14},
 aggressive:{time:800,skill:12},
 creative:{time:1300,skill:10}
}[$("opponent").value] || {time:0,skill:20});

function startEngine() {
 try {
  worker = new Worker("./engine/stockfish-19-lite-single.js");

  worker.onmessage = e => {
   const line = String(e.data||"");

   if (line==="uciok") {
    worker.postMessage("isready");
    return;
   }

   if (line==="readyok") {
    engineReady = true;
    $("engineState").textContent = "Stockfish 19 Lite · gotowy";
    $("thinking").textContent = "Twój ruch";
    $("status").textContent = "Białe zaczynają";
    return;
   }

   if (line.startsWith("bestmove")) {
    waiting = false;
    const m = line.split(/\s+/)[1];

    if (engineMode==="hint") {
     engineMode = "play";
     hintMove = m && m!=="(none)" ? m : null;
     $("thinking").textContent = hintMove
      ? `Podpowiedź: ${hintMove.slice(0,2)} → ${hintMove.slice(2,4)}`
      : "Brak podpowiedzi";
     return;
    }

    if (m && m!=="(none)" && chess.turn()==="b" && !gameRated) {
     chess.move({
      from:m.slice(0,2),
      to:m.slice(2,4),
      promotion:m[4]||"q"
     });

     lastMove = m.slice(0,4);
     activeClock = "w";

     render();

     if (chess.isGameOver()) finishRatedGame();
     else $("thinking").textContent = "Twój ruch";
    } else {
     render();
     if (chess.isGameOver()) finishRatedGame();
    }
   }

   if (line.startsWith("info") && line.includes("depth")) {
    const d = line.match(/depth (\d+)/)?.[1];
    if (d && engineMode==="play") {
     $("thinking").textContent = "Analiza · głębokość "+d;
    }
   }
  };

  worker.onerror = () => {
   engineReady = false;
   $("engineState").textContent = "Błąd silnika. Sprawdź folder engine/.";
   $("thinking").textContent = "Silnik niedostępny";
  };

  worker.postMessage("uci");

 } catch(err) {
  $("engineState").textContent = "Błąd silnika: "+err.message;
 }
}

function configureEngine() {
 const c = styleConfig();
 worker?.postMessage("setoption name Skill Level value "+c.skill);
}

function askEngine() {
 if (!engineReady || waiting || chess.isGameOver() || gameRated) return;

 waiting = true;
 engineMode = "play";

 $("thinking").textContent = "Przeciwnik analizuje…";

 configureEngine();

 worker.postMessage("position fen "+chess.fen());

 const ms = styleConfig().time;

 if (ms) worker.postMessage("go movetime "+ms);
 else worker.postMessage("go depth "+Math.min(20,Number($("level").value)));
}

function startClock(side) {
 activeClock = side || chess.turn();

 if (clockStarted) return;

 clockStarted = true;

 clockHandle = setInterval(() => {
  if (gameRated || !clockStarted || !activeClock) return;

  if (activeClock==="w") {
   whiteTime = Math.max(0,whiteTime-1);

   if (whiteTime===0) {
    renderClock();
    endOnTime("w");
    return;
   }
  } else {
   blackTime = Math.max(0,blackTime-1);

   if (blackTime===0) {
    renderClock();
    endOnTime("b");
    return;
   }
  }

  renderClock();
 },1000);
}

function stopClock() {
 if (clockHandle) clearInterval(clockHandle);

 clockHandle = null;
 clockStarted = false;
 activeClock = null;
}

function fmt(t) {
 t = Math.max(0,t);
 return String(Math.floor(t/60)).padStart(2,"0")+":"+
  String(t%60).padStart(2,"0");
}

function renderClock() {
 $("whiteClock").textContent = fmt(whiteTime);
 $("blackClock").textContent = fmt(blackTime);
}function render() {
 const board = $("board");
 const files = ["a","b","c","d","e","f","g","h"];
 const ranks = ["8","7","6","5","4","3","2","1"];

 board.innerHTML = "";

 const moves = chess.moves({verbose:true});
 const legalTargets = selected
  ? moves.filter(m=>m.from===selected).map(m=>m.to)
  : [];

 for (const rank of ranks) {
  for (const file of files) {
   const square = file+rank;
   const piece = chess.get(square);
   const light = (files.indexOf(file)+Number(rank))%2===0;

   const cell = document.createElement("button");
   cell.className = "square "+(light?"light":"dark");

   if (selected===square) cell.classList.add("selected");
   if (legalTargets.includes(square)) cell.classList.add("legal");
   if (lastMove && lastMove.slice(0,2)===square ||
       lastMove && lastMove.slice(2,4)===square) {
    cell.classList.add("last-move");
   }

   if (piece) {
    const symbol = GLYPH[piece.color][piece.type];
    cell.innerHTML = `<span class="piece">${symbol}</span>`;
   }

   if (file==="a") {
    cell.innerHTML += `<span class="coord rank">${rank}</span>`;
   }

   if (rank==="1") {
    cell.innerHTML += `<span class="coord file">${file}</span>`;
   }

   cell.dataset.square = square;
   cell.addEventListener("click",()=>selectSquare(square));

   board.appendChild(cell);
  }
 }

 $("turn").textContent =
  chess.turn()==="w" ? "Ruch białych" : "Ruch czarnych";

 $("moves").textContent = chess.history().join(" · ") || "Brak ruchów";

 $("pgn").value = chess.pgn();

 renderClock();
 renderRating();
}

function selectSquare(square) {
 if (gameRated || chess.isGameOver() || chess.turn()!=="w" || waiting) return;

 const piece = chess.get(square);

 if (selected) {
  const move = chess.moves({square:selected,verbose:true})
   .find(m=>m.to===square);

  if (move) {
   try {
    chess.move({
     from:selected,
     to:square,
     promotion:"q"
    });

    lastMove = move.from+move.to;
    selected = null;

    startClock("b");
    render();

    if (chess.isGameOver()) {
     finishRatedGame();
     return;
    }

    askEngine();
    return;

   } catch(e) {
    selected = null;
    render();
    return;
   }
  }
 }

 if (piece && piece.color==="w") {
  selected = square;
 } else {
  selected = null;
 }

 render();
}

function newGame() {
 stopClock();

 chess.reset();

 selected = null;
 lastMove = null;
 waiting = false;
 gameRated = false;
 engineMode = "play";
 hintMove = null;

 whiteTime = 300;
 blackTime = 300;

 $("ratingDelta").textContent = "";
 $("status").textContent = "Nowa partia";
 $("thinking").textContent = engineReady
  ? "Twój ruch"
  : "Oczekiwanie na silnik…";

 render();
}

function undoMove() {
 if (gameRated || waiting) return;

 stopClock();

 if (chess.history().length>=2) {
  chess.undo();
  chess.undo();
 } else if (chess.history().length===1) {
  chess.undo();
 }

 selected = null;
 lastMove = null;
 waiting = false;

 whiteTime = 300;
 blackTime = 300;

 render();

 $("thinking").textContent = "Ruch cofnięty";
}

function resignGame() {
 if (gameRated || chess.isGameOver()) return;

 gameRated = false;

 chess.load(chess.fen());

 const opp = opponentRating();
 const k = ratingData.games<30 ? 40 : 20;
 const delta = Math.round(
  k*(0-expectedScore(ratingData.rating,opp))
 );

 ratingData.rating = Math.max(100,ratingData.rating+delta);
 ratingData.games++;
 ratingData.losses++;

 ratingData.log.unshift({
  result:"PORAŻKA · PODDANIE",
  delta,
  opponent:opp
 });

 ratingData.log = ratingData.log.slice(0,30);

 gameRated = true;
 stopClock();

 saveRating();
 saveGame("PORAŻKA · PODDANIE");

 $("status").textContent = "Partia poddana";
 $("ratingDelta").textContent =
  `PORAŻKA · ${delta>=0?"+":""}${delta} ELO`;

 $("thinking").textContent = "Partia zakończona";
 render();
}

function showHint() {
 if (!engineReady || waiting || chess.isGameOver() || gameRated) return;

 waiting = true;
 engineMode = "hint";

 $("thinking").textContent = "Szukam najlepszej podpowiedzi…";

 worker.postMessage("position fen "+chess.fen());
 worker.postMessage("go depth 14");
}

function flipBoard() {
 flipped = !flipped;
 $("board").classList.toggle("flipped",flipped);
}

function exportPGN() {
 const pgn = chess.pgn();

 if (!pgn) {
  $("status").textContent = "Brak ruchów do eksportu";
  return;
 }

 const blob = new Blob([pgn],{type:"text/plain"});
 const url = URL.createObjectURL(blob);
 const a = document.createElement("a");

 a.href = url;
 a.download = "chess-master-partia.pgn";
 a.click();

 URL.revokeObjectURL(url);
}

function clearHistory() {
 if (!confirm("Czy na pewno usunąć historię partii?")) return;

 localStorage.removeItem(HISTORY);
 historyData = [];

 renderHistory();
}

function renderHistory() {
 const list = $("historyList");

 if (!historyData.length) {
  list.innerHTML = "<p>Brak zapisanych partii.</p>";
  return;
 }

 list.innerHTML = historyData.map((g,i)=>`
  <div class="feature">
   <div class="ico">♟</div>
   <div>
    <strong>${g.result}</strong>
    <p>${g.date||""} · ${g.moves||0} ruchów</p>
   </div>
  </div>
 `).join("");
}

function renderTabs() {
 document.querySelectorAll("[data-tab]").forEach(el=>{
  el.addEventListener("click",()=>{
   const tab = el.dataset.tab;

   document.querySelectorAll("[data-tab]").forEach(x=>
    x.classList.toggle("active",x===el)
   );

   document.querySelectorAll("[data-panel]").forEach(x=>
    x.hidden = x.dataset.panel!==tab
   );
  });
 });
}

$("undo").addEventListener("click",undoMove);
$("hint").addEventListener("click",showHint);
$("restart").addEventListener("click",newGame);
$("flip").addEventListener("click",flipBoard);
$("resign").addEventListener("click",resignGame);
$("clearHistory").addEventListener("click",clearHistory);

$("play").addEventListener("click",()=>{
 if (!gameRated && chess.history().length===0) {
  startClock("w");
  $("thinking").textContent = "Partia rozpoczęta";
 }
});

$("level").addEventListener("change",configureEngine);
$("opponent").addEventListener("change",configureEngine);

$("pgn").addEventListener("click",exportPGN);

render();
renderHistory();
renderRating();
renderAchievements();
renderClock();
renderTabs();

if ("serviceWorker" in navigator) {
 window.addEventListener("load",()=>{
  navigator.serviceWorker.register("./sw.js").catch(console.error);
 });
}

startEngine();
