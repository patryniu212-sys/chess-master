import { Chess } from "https://cdn.jsdelivr.net/npm/chess.js@1.4.0/+esm";

const $ = id => document.getElementById(id);
const chess = new Chess();

const GLYPH = {
  k: `<path d="M50 8v22M39 19h22" stroke="currentColor" stroke-width="6" stroke-linecap="round"/><path d="M31 38c0-11 8-17 19-17s19 6 19 17l-5 12H36z"/><path d="M27 51h46l7 13H20z"/><path d="M15 68h70v10H15z"/>`,
  q: `<circle cx="22" cy="22" r="6"/><circle cx="50" cy="13" r="6"/><circle cx="78" cy="22" r="6"/><path d="M22 29l10 23h36l10-23-17 13-11-23-11 23z"/><path d="M29 56h42l7 10H22z"/><path d="M16 70h68v9H16z"/>`,
  r: `<path d="M22 18h14v12h9V18h10v12h9V18h14v20H22z"/><path d="M27 39h46l-5 25H32z"/><path d="M22 65h56v8H22z"/><path d="M15 75h70v7H15z"/>`,
  b: `<path d="M50 12c-12 0-19 10-19 20 0 8 5 14 12 19L31 64h38L57 51c7-5 12-11 12-19 0-10-7-20-19-20z"/><path d="M42 20l16 24" stroke="#8d7955" stroke-width="4" stroke-linecap="round"/><path d="M27 66h46v8H27z"/><path d="M17 76h66v7H17z"/>`,
  n: `<path d="M25 73h55v9H20z"/><path d="M29 68c3-13 9-21 22-29-3-7-8-12-17-16l8-10c16 3 28 14 32 29l-4 12 9 14z"/><path d="M43 22l-5 13 14 7 11-11-8-9z"/><circle cx="58" cy="30" r="2.8" fill="#d8b36a"/>`,
  p: `<circle cx="50" cy="24" r="13"/><path d="M39 40h22c-1 10-5 16-10 21-5-5-9-11-12-21z"/><path d="M31 62h38l7 9H24z"/><path d="M17 75h66v8H17z"/>`
};

const STORE = "chessMasterElo_v1";
const HISTORY = "chessMaster3History_v1";
let selected = null, flipped = false, worker = null, board3D = null, board3DError = null;
const APPEARANCE = "chessMasterAppearance_v1";
let appearance = safeAppearance();
function safeAppearance() { try { return { board: "marble", pieces: "staunton", camera: "free", ...JSON.parse(localStorage.getItem(APPEARANCE) || "{}") }; } catch { return { board: "marble", pieces: "staunton", camera: "free" }; } }
let engineReady = false, waiting = false, gameRated = false;
let engineMode = "play", lastMove = null, hintMove = null;
let whiteTime = 300, blackTime = 300, clockHandle = null;
let activeClock = null, clockStarted = false, engineTimer = null;
let viewMode = "3d", soundPrefs = safeGet("chessMasterSound_v1", { enabled:true, volume:45 });
let lastPGN = "", dailyDone = safeGet("chessMasterDaily_v1", "");
const OPPONENTS = [
 {name:"Krzysztof",level:9,skill:18,depth:13,elo:2100,style:"Pozycja i taktyka"},
 {name:"Jacek",level:2,skill:3,depth:4,elo:850,style:"Spokojna gra"},
 {name:"Beata",level:3,skill:5,depth:5,elo:1000,style:"Rozważna obrona"},
 {name:"Norbert",level:4,skill:7,depth:6,elo:1150,style:"Aktywna gra"},
 {name:"Grażyna",level:5,skill:9,depth:7,elo:1300,style:"Solidna strategia"},
 {name:"Andrzej",level:6,skill:11,depth:8,elo:1450,style:"Kontrataki"},
 {name:"Barbara",level:7,skill:13,depth:9,elo:1650,style:"Taktyka"},
 {name:"Marek",level:8,skill:15,depth:11,elo:1850,style:"Gra pozycyjna"},
 {name:"Aleksandra",level:10,skill:20,depth:17,elo:2300,style:"Arcymistrzowska"},
 {name:"Tomasz",level:1,skill:1,depth:3,elo:650,style:"Nauka podstaw"}
];
function currentOpponent(){return OPPONENTS.find(x=>x.name===$("opponent").value)||OPPONENTS[0];}
function initOpponents(){
 const op=$("opponent"), lv=$("level");
 op.innerHTML=OPPONENTS.slice().sort((a,b)=>a.level-b.level).map(x=>`<option value="${x.name}">${x.name} · ${"★".repeat(Math.ceil(x.level/1.0))}${"☆".repeat(10-x.level)} · ${x.style}</option>`).join("");
 op.value="Krzysztof";
 lv.innerHTML=OPPONENTS.slice().sort((a,b)=>a.level-b.level).map(x=>`<option value="${x.name}">${x.name} · ${"★".repeat(x.level)}${"☆".repeat(10-x.level)}</option>`).join("");
 lv.value="Krzysztof";
 op.addEventListener("change",()=>{lv.value=op.value;configureEngine();});
 lv.addEventListener("change",()=>{op.value=lv.value;configureEngine();});
}
function sound(type="move"){
 if(!soundPrefs.enabled || !soundPrefs.volume) return;
 try{const C=window.AudioContext||window.webkitAudioContext;if(!C)return;const ctx=new C();const osc=ctx.createOscillator(),gain=ctx.createGain();const f={move:420,capture:210,check:660,end:520,click:330}[type]||420;osc.frequency.value=f;osc.type=type==="capture"?"triangle":"sine";gain.gain.setValueAtTime((soundPrefs.volume/100)*.07,ctx.currentTime);gain.gain.exponentialRampToValueAtTime(.001,ctx.currentTime+.12);osc.connect(gain);gain.connect(ctx.destination);osc.start();osc.stop(ctx.currentTime+.13);osc.onended=()=>ctx.close();}catch(e){console.warn("Audio:",e);}
}
function showPage(id){["play","progress","about","trainingPage","storePage","analysisPage"].forEach(x=>$(x)?.classList.toggle("hidden",x!==id));$("appHome").classList.toggle("hidden",id!=="home");$("gameTop").classList.toggle("hidden",id!=="play");document.querySelector(".tabs")?.classList.toggle("hidden",id==="play"||id==="home");}
function openGame(){showPage("play");$("play").classList.add("fullscreenGame");if(!gameRated){startClock(chess.turn());if(chess.history().length===0)$("thinking").textContent="Partia rozpoczęta";}setTimeout(()=>board3D?.resize(),80);}
function closeGame(){ $("play").classList.remove("fullscreenGame");showPage("home");stopClock(); }
function setView(mode){viewMode=mode;$("view2d").classList.toggle("active",mode==="2d");$("view3d").classList.toggle("active",mode==="3d");render();}
function renderStore(){const el=$("storeItems");if(!el)return;const pts=ratingData.wins*100+ratingData.games*20;el.innerHTML=`<p class="hint">Twoje punkty osiągnięć: <b>${pts}</b></p>`+[["Marmur premium",5,"Wygląd planszy"],["Złoto i srebro",10,"Zestaw figur"],["Szklana plansza",20,"Wygląd planszy"],["Motyw turniejowy",30,"Wygląd planszy"]].map(([n,c,d])=>`<div class="feature"><div class="ico">♛</div><div><strong>${n}</strong><p>${d} · ${c*100} pkt ${pts>=c*100?"· dostępne":"· zagraj więcej partii"}</p></div></div>`).join("");}
function updateDaily(){const today=new Date().toISOString().slice(0,10);$("dailyTask").textContent=dailyDone===today?"Zadanie dnia wykonane! Wróć jutro po kolejne.":"Zadanie dnia: rozegraj partię i wykonaj co najmniej 10 półruchów.";}


function safeGet(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return value ?? fallback;
  } catch {
    return fallback;
  }
}
let ratingData = safeGet(STORE, {
  rating: 1200, games: 0, wins: 0, draws: 0, losses: 0, log: []
});
if (!Array.isArray(ratingData.log)) ratingData.log = [];

const opponentRating = () => currentOpponent().elo;

function expectedScore(r, opp) {
  return 1 / (1 + Math.pow(10, (opp - r) / 400));
}
function saveRating() {
  localStorage.setItem(STORE, JSON.stringify(ratingData));
  renderRating();
}
function getHistory() {
  return safeGet(HISTORY, []);
}
function saveGame(result) {
  const items = getHistory();
  items.unshift({
    date: new Date().toLocaleString("pl-PL"),
    result,
    pgn: chess.pgn(),
    moves: chess.history().length
  });
  localStorage.setItem(HISTORY, JSON.stringify(items.slice(0, 40)));
  renderHistory();
}
function download(name, content) {
  const blob = new Blob([content], { type: "application/x-chess-pgn" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function renderHistory() {
  const el = $("historyList");
  if (!el) return;
  const items = getHistory();
  el.innerHTML = items.length
    ? items.slice(0, 12).map((x, i) =>
      `<div class="gameitem"><strong>${escapeHTML(x.result || "Partia")}</strong> · ${Number(x.moves) || 0} półruchów<br><span class="muted">${escapeHTML(x.date || "")}</span><br><button class="small" data-game="${i}">Pobierz PGN</button></div>`
    ).join("")
    : "<div class='hint'>Nie masz jeszcze zapisanych partii.</div>";
  el.querySelectorAll("[data-game]").forEach(button => {
    button.addEventListener("click", () => {
      const item = getHistory()[Number(button.dataset.game)];
      if (item) download("chess-master-game.pgn", item.pgn || "");
    });
  });
}
function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}
function renderAchievements() {
  const el = $("achievements");
  if (!el) return;
  const items = [
    ["Pierwszy krok", ratingData.games >= 1, "Rozegraj pierwszą partię."],
    ["Dziesięć partii", ratingData.games >= 10, "Zagraj 10 partii."],
    ["Pierwsze zwycięstwo", ratingData.wins >= 1, "Wygraj z komputerem."],
    ["Seria zwycięstw", ratingData.wins >= 5, "Zdobądź 5 zwycięstw."],
    ["Mistrzowski poziom", ratingData.rating >= 1800, "Osiągnij 1800 ELO."]
  ];
  el.innerHTML = items.map(x =>
    `<div class="feature"><div class="ico">${x[1] ? "🏆" : "🔒"}</div><div><strong>${x[0]} ${x[1] ? '<span class="badge">Odblokowano</span>' : ""}</strong><p>${x[2]}</p></div></div>`
  ).join("");
}
function renderRating() {
  $("rating").textContent = Math.round(ratingData.rating);
  $("played").textContent = ratingData.games;
  $("record").textContent = `${ratingData.wins}–${ratingData.draws}–${ratingData.losses}`;
  $("ratingInfo").textContent = ratingData.games < 30
    ? `Ranking prowizoryczny · K=40 · ${30 - ratingData.games} partii do zmiany współczynnika.`
    : "Ranking ustabilizowany · K=20.";
  $("ratingLog").textContent = ratingData.log.length
    ? ratingData.log.slice(0, 8).map(x =>
      `${x.result} · ${x.delta >= 0 ? "+" : ""}${x.delta} ELO · rywal ${x.opponent}`
    ).join(" | ")
    : "Brak zakończonych partii.";
  renderAchievements();
}
function renderClock() {
  const fmt = t => `${String(Math.floor(Math.max(0, t) / 60)).padStart(2, "0")}:${String(Math.max(0, t) % 60).padStart(2, "0")}`;
  $("whiteClock").textContent = fmt(whiteTime);
  $("blackClock").textContent = fmt(blackTime);
}
function stopClock() {
  if (clockHandle) clearInterval(clockHandle);
  clockHandle = null;
  clockStarted = false;
  activeClock = null;
}
function startClock(side) {
  activeClock = side || chess.turn();
  if (clockStarted) return;
  clockStarted = true;
  clockHandle = setInterval(() => {
    if (gameRated || !activeClock) return;
    if (activeClock === "w") {
      whiteTime = Math.max(0, whiteTime - 1);
      if (whiteTime === 0) { renderClock(); endOnTime("w"); return; }
    } else {
      blackTime = Math.max(0, blackTime - 1);
      if (blackTime === 0) { renderClock(); endOnTime("b"); return; }
    }
    renderClock();
  }, 1000);
}
function recordResult(result, label) {
  const opp = opponentRating();
  const k = ratingData.games < 30 ? 40 : 20;
  const delta = Math.round(k * (result - expectedScore(ratingData.rating, opp)));
  ratingData.rating = Math.max(100, Math.round(ratingData.rating + delta));
  ratingData.games++;
  if (result === 1) ratingData.wins++;
  else if (result === 0) ratingData.losses++;
  else ratingData.draws++;
  ratingData.log.unshift({ result: label, delta, opponent: opp });
  ratingData.log = ratingData.log.slice(0, 30);
  saveRating();
  saveGame(label);
  if(chess.history().length>=10){dailyDone=new Date().toISOString().slice(0,10);localStorage.setItem("chessMasterDaily_v1",JSON.stringify(dailyDone));}
  $("ratingDelta").textContent = `${label} · ${delta >= 0 ? "+" : ""}${delta} ELO`;
}
function finishRatedGame() {
  if (gameRated || !chess.isGameOver()) return;
  gameRated = true;
  stopClock();
  const result = chess.isCheckmate() ? (chess.turn() === "w" ? 0 : 1) : 0.5;
  const label = result === 1 ? "WYGRANA" : result === 0 ? "PORAŻKA" : "REMIS";
  recordResult(result, label);
  lastPGN = chess.pgn();
  sound("end");
  $("analysisSummary").textContent = `${label} · ${chess.history().length} półruchów · ${chess.isCheckmate()?"Mat":"Zakończenie regulaminowe"}.`;
  updateDaily();
  $("thinking").textContent = "Partia zakończona";
}
function endOnTime(color) {
  if (gameRated) return;
  gameRated = true;
  stopClock();
  const result = color === "w" ? 0 : 1;
  const label = color === "w" ? "PORAŻKA · CZAS" : "WYGRANA · CZAS";
  recordResult(result, label);
  lastPGN = chess.pgn(); sound("end");
  $("analysisSummary").textContent = `${label} · przekroczenie czasu.`;
  $("status").textContent = label;
}
const styleConfig = () => { const o=currentOpponent(); return {time:0,skill:o.skill,depth:o.depth}; };

function setEngineStatus(message, thinking = "") {
  $("engineState").textContent = message;
  if (thinking) $("thinking").textContent = thinking;
}
function startEngine() {
  try {
    setEngineStatus("Uruchamianie Stockfish 19 Lite…", "Uruchamianie silnika…");
    worker = new Worker(new URL("./engine/stockfish-19-lite-single.js", import.meta.url));
    worker.onmessage = event => {
      const line = String(event.data || "").trim();
      if (line === "uciok") {
        worker.postMessage("isready");
        return;
      }
      if (line === "readyok") {
        clearTimeout(engineTimer);
        engineReady = true;
        setEngineStatus("Stockfish 19 Lite · gotowy", "Twój ruch");
        $("status").textContent = "Białe zaczynają";
        return;
      }
      if (line.startsWith("bestmove")) {
        waiting = false;
        const move = line.split(/\s+/)[1];
        if (engineMode === "hint") {
          engineMode = "play";
          hintMove = move && move !== "(none)" ? move : null;
          $("thinking").textContent = hintMove
            ? `Podpowiedź: ${hintMove.slice(0, 2)} → ${hintMove.slice(2, 4)}`
            : "Brak podpowiedzi";
          return;
        }
        if (move && move !== "(none)" && chess.turn() === "b" && !gameRated) {
          try {
            chess.move({
              from: move.slice(0, 2),
              to: move.slice(2, 4),
              promotion: move[4] || "q"
            });
            lastMove = move.slice(0, 4);
            sound(chess.isCheck() ? "check" : "move");
            activeClock = "w";
          } catch (error) {
            console.error("Nieprawidłowy ruch Stockfish:", move, error);
          }
        }
        render();
        if (chess.isGameOver()) finishRatedGame();
        else $("thinking").textContent = "Twój ruch";
        return;
      }
      if (line.startsWith("info") && engineMode === "play") {
        const depth = line.match(/\bdepth (\d+)/)?.[1];
        if (depth) $("thinking").textContent = `Analiza · głębokość ${depth}`;
      }
    };
    worker.onerror = event => {
      clearTimeout(engineTimer);
      engineReady = false;
      console.error("Stockfish worker error:", event);
      setEngineStatus("Błąd uruchamiania Stockfish. Sprawdź pliki w folderze engine/.", "Silnik niedostępny");
    };
    worker.onmessageerror = event => {
      console.error("Stockfish message error:", event);
      setEngineStatus("Błąd komunikacji z silnikiem.", "Silnik niedostępny");
    };
    worker.postMessage("uci");
    engineTimer = setTimeout(() => {
      if (!engineReady) {
        setEngineStatus("Silnik nie odpowiedział. Sprawdź plik JS i WASM w folderze engine/.", "Przekroczono czas uruchamiania");
      }
    }, 15000);
  } catch (error) {
    console.error(error);
    setEngineStatus(`Błąd silnika: ${error.message}`, "Silnik niedostępny");
  }
}
function configureEngine() {
  if (!worker || !engineReady) return;
  worker.postMessage(`setoption name Skill Level value ${styleConfig().skill}`);
}
function askEngine() {
  if (!engineReady || waiting || chess.isGameOver() || gameRated) return;
  waiting = true;
  engineMode = "play";
  $("thinking").textContent = "Przeciwnik analizuje…";
  configureEngine();
  worker.postMessage("position fen " + chess.fen());
  const ms = styleConfig().time;
  worker.postMessage(ms ? `go movetime ${ms}` : `go depth ${styleConfig().depth}`);
}
function pieceSVG(piece) {
  const black = piece.color === "b";
  const fill = black ? "#18232b" : "#fff0cf";
  const stroke = black ? "#05090d" : "#806b49";
  return `<svg class="piece" viewBox="0 0 100 90" aria-hidden="true"><g fill="${fill}" stroke="${stroke}" stroke-width="${black ? 3.4 : 2.6}" stroke-linejoin="round" stroke-linecap="round">${GLYPH[piece.type]}</g></svg>`;
}
function render() {
  const board = $("board");
  if (!board) return;
  const legalMoves = selected ? chess.moves({ square: selected, verbose: true }) : [];
  const targets = legalMoves.map(move => move.to);
  if (board3D && viewMode === "3d") {
    if(board3D.renderer.domElement.parentElement!==board) board.replaceChildren(board3D.renderer.domElement);
    board3D.renderer.domElement.style.display = "block";
    board3D.render(chess, selected, targets, lastMove, flipped);
  } else {
    if(board3D) board3D.renderer.domElement.style.display = "none";
    const files = flipped ? "hgfedcba" : "abcdefgh";
    const ranks = flipped ? "12345678" : "87654321";
    board.innerHTML = ranks.split("").map(rank => files.split("").map(file => {
      const square = file + rank;
      const piece = chess.get(square);
      const light = ("abcdefgh".indexOf(file) + Number(rank)) % 2 === 1;
      const classes = ["square", light ? "light" : "dark"];
      if (selected === square) classes.push("selected");
      if (targets.includes(square)) classes.push("target");
      if (lastMove && (lastMove.slice(0, 2) === square || lastMove.slice(2, 4) === square)) classes.push("last");
      return `<button class="${classes.join(" ")}" data-square="${square}" aria-label="${square}">${piece ? pieceSVG(piece) : ""}</button>`;
    }).join("")).join("");
    board.querySelectorAll("[data-square]").forEach(button => button.addEventListener("click", () => selectSquare(button.dataset.square)));
    if (board3DError) board.setAttribute("data-3d-fallback", "true");
  }
  $("turn").textContent = chess.turn() === "w" ? "Ruch białych" : "Ruch czarnych";
  $("moves").textContent = chess.history().length
    ? chess.history().reduce((out, move, i) => out + (i % 2 === 0 ? `${Math.floor(i / 2) + 1}. ` : " ") + move + (i % 2 ? "  " : ""), "")
    : "Brak ruchów.";
  renderClock();
}
function saveAppearance() {
  appearance = {
    board: $("boardStyle").value,
    pieces: $("pieceStyle").value,
    camera: $("cameraMode").value
  };
  localStorage.setItem(APPEARANCE, JSON.stringify(appearance));
  board3D?.setSettings(appearance);
  render();
}
async function init3DBoard() {
  const board = $("board");
  if (!board) return;
  $("boardStyle").value = appearance.board;
  $("pieceStyle").value = appearance.pieces;
  $("cameraMode").value = appearance.camera;
  $("boardStyle").addEventListener("change", saveAppearance);
  $("pieceStyle").addEventListener("change", saveAppearance);
  $("cameraMode").addEventListener("change", saveAppearance);
  try {
    const module = await import("./chess3d.js");
    board3D = new module.Chess3D(board, square => selectSquare(square));
    board3D.setSettings(appearance);
    render();
  } catch (error) {
    board3DError = error;
    console.error("Nie udało się uruchomić grafiki 3D; uruchamiam planszę awaryjną 2D:", error);
    board.innerHTML = "";
    render();
    $("thinking").textContent = "Plansza 2D · grafika 3D niedostępna";
  }
}

function selectSquare(square) {
  if (gameRated || chess.isGameOver() || chess.turn() !== "w" || waiting) return;
  const piece = chess.get(square);
  if (selected) {
    const move = chess.moves({ square: selected, verbose: true }).find(m => m.to === square);
    if (move) {
      try {
        chess.move({ from: selected, to: square, promotion: "q" });
        lastMove = move.from + move.to;
        sound(move.captured ? "capture" : "move");
        selected = null;
        startClock("b");
        render();
        if (chess.isGameOver()) finishRatedGame();
        else askEngine();
        return;
      } catch (error) {
        console.warn(error);
      }
    }
  }
  selected = piece && piece.color === "w" ? square : null;
  render();
}
function newGame() {
  stopClock();
  if (worker && engineReady) worker.postMessage("stop");
  chess.reset();
  selected = null;
  lastMove = null;
  waiting = false;
  gameRated = false;
  engineMode = "play";
  hintMove = null;
  whiteTime = 300;
  blackTime = 300;
  $("ratingDelta").textContent = "Zagraj pierwszą partię rankingową.";
  $("status").textContent = "Nowa partia";
  $("thinking").textContent = engineReady ? "Twój ruch" : "Oczekiwanie na silnik…";
  render();
}
function undoMove() {
  if (gameRated || waiting) return;
  stopClock();
  if (chess.history().length >= 2) {
    chess.undo();
    chess.undo();
  } else if (chess.history().length === 1) {
    chess.undo();
  }
  selected = null;
  lastMove = null;
  whiteTime = 300;
  blackTime = 300;
  render();
  $("thinking").textContent = "Ruch cofnięty";
}
function resignGame() {
  if (gameRated || chess.isGameOver() || chess.history().length === 0) return;
  gameRated = true;
  stopClock();
  recordResult(0, "PORAŻKA · PODDANIE");
  $("status").textContent = "Partia poddana";
  $("thinking").textContent = "Partia zakończona";
}
function showHint() {
  if (!engineReady || waiting || chess.isGameOver() || gameRated) return;
  waiting = true;
  engineMode = "hint";
  $("thinking").textContent = "Szukam najlepszej podpowiedzi…";
  worker.postMessage("position fen " + chess.fen());
  worker.postMessage("go depth 14");
}
function flipBoard() {
  flipped = !flipped;
  render();
}
function exportPGN() {
  const pgn = chess.pgn();
  if (!pgn) {
    $("status").textContent = "Brak ruchów do eksportu";
    return;
  }
  download("chess-master-partia.pgn", pgn);
}
function clearHistory() {
  if (!confirm("Czy na pewno usunąć historię partii?")) return;
  localStorage.removeItem(HISTORY);
  renderHistory();
}
function renderTabs() {
  document.querySelectorAll("[data-tab]").forEach(button => {
    button.addEventListener("click", () => {
      const tab = button.dataset.tab;
      document.querySelectorAll("[data-tab]").forEach(item => item.classList.toggle("active", item === button));
      showPage(tab);
    });
  });
}
function showFatalError(error) {
  console.error("CHESS MASTER:", error);
  const status = $("status");
  if (status) status.textContent = "Błąd aplikacji — odśwież stronę.";
  const board = $("board");
  if (board) board.innerHTML = `<div style="grid-column:1/-1;padding:20px;color:#fff;background:#5b2525">Nie udało się uruchomić aplikacji. Szczegóły znajdziesz w konsoli przeglądarki.</div>`;
}

try {
  $("undo").addEventListener("click", undoMove);
  $("hint").addEventListener("click", showHint);
  $("restart").addEventListener("click", newGame);
  $("flip").addEventListener("click", flipBoard);
  $("resign").addEventListener("click", resignGame);
  $("clearHistory").addEventListener("click", clearHistory);
  $("play").addEventListener("click", () => {
    if (!gameRated && chess.history().length === 0) {
      startClock("w");
      $("thinking").textContent = "Partia rozpoczęta";
    }
  });
  $("level").addEventListener("change", configureEngine);
  $("opponent").addEventListener("change", configureEngine);
  $("pgn").addEventListener("click", exportPGN);

  initOpponents();
  showPage("home");
  $("homePlay").addEventListener("click",openGame);
  $("exitGame").addEventListener("click",closeGame);
  $("view2d").addEventListener("click",()=>setView("2d"));
  $("view3d").addEventListener("click",()=>setView("3d"));
  $("homeTraining").addEventListener("click",()=>{showPage("trainingPage");updateDaily();});
  $("homeProfile").addEventListener("click",()=>showPage("progress"));
  $("homeStore").addEventListener("click",()=>{showPage("storePage");renderStore();});
  $("homeAnalysis").addEventListener("click",()=>{showPage("analysisPage");$("analysisSummary").textContent=lastPGN?"Ostatnia partia jest gotowa do eksportu.":"Rozegraj partię, aby pojawiły się dane do analizy.";});
  const modal=$("settingsModal");
  $("homeSettings").addEventListener("click",()=>modal.classList.add("open"));
  $("openSettings").addEventListener("click",()=>modal.classList.add("open"));
  $("closeSettings").addEventListener("click",()=>modal.classList.remove("open"));
  $("soundEnabled").checked=soundPrefs.enabled;$("soundVolume").value=soundPrefs.volume;
  $("soundEnabled").addEventListener("change",e=>{soundPrefs.enabled=e.target.checked;localStorage.setItem("chessMasterSound_v1",JSON.stringify(soundPrefs));$("soundState").textContent=soundPrefs.enabled?"Dźwięki włączone":"Dźwięki wyciszone";});
  $("soundVolume").addEventListener("input",e=>{soundPrefs.volume=Number(e.target.value);localStorage.setItem("chessMasterSound_v1",JSON.stringify(soundPrefs));});
  $("startDaily").addEventListener("click",()=>{openGame();$("status").textContent="Zadanie dnia: wykonaj co najmniej 10 półruchów.";});
  $("learnRules").addEventListener("click",()=>alert("Pion: do przodu, bije po skosie. Wieża: po liniach prostych. Goniec: po przekątnych. Hetman: jak wieża i goniec. Król: o jedno pole. Skoczek: ruchem w kształcie litery L."));
  $("analysisExport").addEventListener("click",()=>{if(lastPGN)download("chess-master-analiza.pgn",lastPGN);else exportPGN();});
  // Ustawienia planszy są dostępne w panelu ustawień.
  render();
  renderHistory();
  renderRating();
  renderStore(); updateDaily();
  renderClock();
  renderTabs();

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(error => console.warn("Service worker:", error));
    });
  }
  startEngine();
  init3DBoard();
} catch (error) {
  showFatalError(error);
}
