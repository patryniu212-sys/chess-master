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


const SETTINGS_KEY = "chessMasterSettings_v1";
function loadGameSettings(){
  try { return {sound:true,volume:45,animations:true,...JSON.parse(localStorage.getItem(SETTINGS_KEY)||"{}")} }
  catch { return {sound:true,volume:45,animations:true}; }
}
let gameSettings=loadGameSettings();
let audioContext=null;
function playGameSound(kind="move"){
  if(!gameSettings.sound || Number(gameSettings.volume)<=0) return;
  try {
    const AudioCtor=window.AudioContext||window.webkitAudioContext; if(!AudioCtor)return;
    audioContext ||= new AudioCtor();
    if(audioContext.state==="suspended") audioContext.resume();
    const osc=audioContext.createOscillator(), gain=audioContext.createGain();
    const tones={move:[520,0.055],capture:[300,0.11],check:[760,0.14],end:[420,0.24],castle:[620,0.12],promote:[880,0.18]};
    const [frequency,duration]=tones[kind]||tones.move;
    osc.type=kind==="capture"?"triangle":"sine"; osc.frequency.setValueAtTime(frequency,audioContext.currentTime);
    gain.gain.setValueAtTime(Math.max(0.001,Number(gameSettings.volume)/100*0.12),audioContext.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001,audioContext.currentTime+duration);
    osc.connect(gain);gain.connect(audioContext.destination);osc.start();osc.stop(audioContext.currentTime+duration);
  } catch(error){ console.debug("Audio niedostępne:",error); }
}
function saveGameSettings(){
  gameSettings={sound:$("soundEnabled").checked,volume:Number($("soundVolume").value),animations:$("animationsEnabled").checked};
  localStorage.setItem(SETTINGS_KEY,JSON.stringify(gameSettings));
  document.documentElement.classList.toggle("no-animations",!gameSettings.animations);
  if (board3D) board3D.animationsEnabled = !!gameSettings.animations;
  $("settingsStatus").textContent="Ustawienia zapisane.";
}
function setupGameSettings(){
  $("soundEnabled").checked=!!gameSettings.sound;$("soundVolume").value=String(gameSettings.volume);$("animationsEnabled").checked=!!gameSettings.animations;
  document.documentElement.classList.toggle("no-animations",!gameSettings.animations);
  ["soundEnabled","soundVolume","animationsEnabled"].forEach(id=>$(id).oninput=saveGameSettings);
  if (board3D) board3D.animationsEnabled = !!gameSettings.animations;
}

const STORE = "chessMasterElo_v1";
const HISTORY = "chessMaster3History_v1";
const ACTIVE_GAME_KEY = "chessMasterActiveGame_v1";
let selected = null, flipped = false, worker = null, board3D = null, board3DError = null, checkedSquare = null;
let boardView = (() => { try { const raw = localStorage.getItem("chessMasterBoardView_v1"); return raw ? (JSON.parse(raw) || raw) : "3d"; } catch { return localStorage.getItem("chessMasterBoardView_v1") || "3d"; } })();
const APPEARANCE = "chessMasterAppearance_v1";
let appearance = safeAppearance();
function safeAppearance() { try { return { board: "marble", pieces: "staunton", camera: "free", ...JSON.parse(localStorage.getItem(APPEARANCE) || "{}") }; } catch { return { board: "marble", pieces: "staunton", camera: "free" }; } }
let engineReady = false, waiting = false, gameRated = false, trainingMode = false;
let engineMode = "play", lastMove = null, hintMove = null;
let positionTimeline = [{ fen: chess.fen(), san: "Start" }], analysisQueue = [], analysisResults = [], currentAnalysis = null;
let replayActive = false, replayIndex = 0, replaySavedPgn = "";
let whiteTime = 300, blackTime = 300, clockHandle = null;
let activeClock = null, clockStarted = false, engineTimer = null;

function safeGet(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return value ?? fallback;
  } catch {
    return fallback;
  }
}
let ratingData = safeGet(STORE, {
  rating: 1200, peakRating: 1200, games: 0, wins: 0, draws: 0, losses: 0, currentWinStreak: 0, bestWinStreak: 0, log: []
});
if (!Array.isArray(ratingData.log)) ratingData.log = [];

const opponentRating = () => {
  const skill=selectedOpponentPreset().skill;
  return Math.round(500 + skill*95);
};

function expectedScore(r, opp) {
  return 1 / (1 + Math.pow(10, (opp - r) / 400));
}
function saveRating() {
  localStorage.setItem(STORE, JSON.stringify(ratingData));
  renderRating();
}

function saveActiveGame(){
  try {
    if(chess.isGameOver() || chess.history().length===0){ localStorage.removeItem(ACTIVE_GAME_KEY); return; }
    localStorage.setItem(ACTIVE_GAME_KEY,JSON.stringify({
      fen:chess.fen(),pgn:chess.pgn(),timeline:positionTimeline,
      opponent:$("opponent")?.value||"krzysztof",trainingMode,
      whiteTime,blackTime,flipped,updatedAt:Date.now()
    }));
  } catch(error){ console.warn("Nie udało się zapisać bieżącej partii:",error); }
}
function offerResumeGame(){
  let saved; try{saved=JSON.parse(localStorage.getItem(ACTIVE_GAME_KEY)||"null");}catch{return;}
  if(!saved || !saved.fen || !Array.isArray(saved.timeline) || !saved.timeline.length) return;
  if(!confirm("Znaleziono niezakończoną partię. Czy chcesz ją wznowić?")){localStorage.removeItem(ACTIVE_GAME_KEY);return;}
  try{
    chess.load(saved.fen);
    if(saved.pgn && typeof chess.loadPgn==="function") chess.loadPgn(saved.pgn);
    positionTimeline=saved.timeline;
    $("opponent").value=saved.opponent||$("opponent").value;
    trainingMode=!!saved.trainingMode; whiteTime=Number(saved.whiteTime)||300;blackTime=Number(saved.blackTime)||300;
    flipped=!!saved.flipped;gameRated=!trainingMode;lastMove=null;selected=null;
    configureEngine();render();renderClock();
    $("thinking").textContent="Wznowiono zapisaną partię";
  }catch(error){console.warn("Nie można wznowić zapisanej partii:",error);localStorage.removeItem(ACTIVE_GAME_KEY);}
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
    moves: chess.history().length,
    opponent: $("opponent")?.value || "krzysztof",
    opponentName: $("opponent")?.selectedOptions?.[0]?.textContent || "Krzysztof"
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
    ["Seria zwycięstw", (ratingData.bestWinStreak || 0) >= 5, "Zdobądź serię 5 zwycięstw."],
    ["Mistrzowski poziom", ratingData.rating >= 1800, "Osiągnij 1800 ELO."],
    ["Weteran", ratingData.games >= 50, "Rozegraj 50 partii rankingowych."],
    ["Setka", ratingData.games >= 100, "Rozegraj 100 partii rankingowych."],
    ["Pogromca eksperta", (ratingData.opponents?.krzysztof?.wins || 0) >= 1, "Wygraj rankingową partię z Krzysztofem."],
    ["Arcymistrzowski skalp", (ratingData.opponents?.grandmaster?.wins || 0) >= 1, "Pokonaj Arcymistrza w partii rankingowej."],
    ["Niepokonany", ratingData.games >= 10 && ratingData.losses === 0, "Rozegraj 10 partii bez porażki."]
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
  $("peakRating").textContent = Math.max(ratingData.peakRating || 1200, ratingData.rating);
  $("winRate").textContent = ratingData.games ? `${Math.round(ratingData.wins / ratingData.games * 100)}%` : "0%";
  $("winStreak").textContent = ratingData.bestWinStreak || 0;
  renderAchievements();
  renderOpponentStats();
}
function renderOpponentStats() {
  const el = $("opponentStats");
  if (!el) return;
  const names = [...($("opponent")?.options || [])].map(option => ({ id: option.value, name: option.textContent }));
  const stats = ratingData.opponents || {};
  const played = names.filter(item => (stats[item.id]?.games || 0) > 0);
  el.innerHTML = played.length ? played.map(item => {
    const row = stats[item.id], rate = Math.round(row.wins / row.games * 100);
    return `<div class="gameitem"><strong>${escapeHTML(item.name)}</strong> · ${row.games} partii<br><span class="muted">Wygrane ${row.wins} · remisy ${row.draws} · porażki ${row.losses} · skuteczność ${rate}%</span></div>`;
  }).join("") : "<div class='hint'>Statystyki pojawią się po rozegraniu rankingowych partii.</div>";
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
  if (trainingMode) { activeClock = null; return; }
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
  ratingData.peakRating = Math.max(ratingData.peakRating || 1200, ratingData.rating);
  ratingData.games++;
  if (result === 1) { ratingData.wins++; ratingData.currentWinStreak = (ratingData.currentWinStreak || 0) + 1; ratingData.bestWinStreak = Math.max(ratingData.bestWinStreak || 0, ratingData.currentWinStreak); }
  else { if (result === 0) ratingData.losses++; else ratingData.draws++; ratingData.currentWinStreak = 0; }
  const opponentId = $("opponent")?.value || "krzysztof";
  if (!ratingData.opponents || typeof ratingData.opponents !== "object") ratingData.opponents = {};
  const opponentStats = ratingData.opponents[opponentId] || { games: 0, wins: 0, draws: 0, losses: 0 };
  opponentStats.games++;
  if (result === 1) opponentStats.wins++;
  else if (result === 0) opponentStats.losses++;
  else opponentStats.draws++;
  ratingData.opponents[opponentId] = opponentStats;
  ratingData.log.unshift({ result: label, delta, opponent: opp, opponentId, opponentName: $("opponent")?.selectedOptions?.[0]?.textContent || opponentId });
  ratingData.log = ratingData.log.slice(0, 30);
  saveRating();
  saveGame(label);
  $("ratingDelta").textContent = `${label} · ${delta >= 0 ? "+" : ""}${delta} ELO`;
}
function finishRatedGame() {
  if (gameRated || !chess.isGameOver()) return;
  gameRated = true;
  stopClock();
  playGameSound("end");
  if (!trainingMode) progressRewardTask("game");
  if (trainingMode) { $("thinking").textContent = "Trening zakończony · wynik nie zmienia ELO"; $("status").textContent = "Koniec treningu"; return; }
  const result = chess.isCheckmate() ? (chess.turn() === "w" ? 0 : 1) : 0.5;
  const label = result === 1 ? "WYGRANA" : result === 0 ? "PORAŻKA" : "REMIS";
  recordResult(result, label);
  $("thinking").textContent = "Partia zakończona";
}
function endOnTime(color) {
  if (gameRated) return;
  gameRated = true;
  stopClock();
  if (trainingMode) { $("status").textContent = "Koniec treningu · czas"; $("thinking").textContent = "Trening zakończony · ELO bez zmian"; return; }
  const result = color === "w" ? 0 : 1;
  const label = color === "w" ? "PORAŻKA · CZAS" : "WYGRANA · CZAS";
  recordResult(result, label);
  $("status").textContent = label;
}
const styleConfig = () => ({
  stockfish: { time: 0, skill: 20 },
  tactical: { time: 1100, skill: 13 },
  positional: { time: 1500, skill: 14 },
  aggressive: { time: 800, skill: 12 },
  creative: { time: 1300, skill: 10 }
}[$("opponent").value] || { time: 0, skill: 20 });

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
        if (trainingMode && chess.turn() === "b" && !chess.isGameOver()) askEngine();
        return;
      }
      if (line.startsWith("bestmove")) {
        if (engineMode === "analysis") {
          analysisResults.push(currentAnalysis || { ply: analysisResults.length, score: "—", pv: "" });
          currentAnalysis = null;
          runNextAnalysisPosition();
          return;
        }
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
            const played = chess.move({
              from: move.slice(0, 2),
              to: move.slice(2, 4),
              promotion: move[4] || "q"
            });
            lastMove = move.slice(0, 4);
            playGameSound(played.captured ? "capture" : chess.isCheck() ? "check" : played.promotion ? "promote" : "move");
            positionTimeline.push({ fen: chess.fen(), san: played.san });
            saveActiveGame();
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
      if (line.startsWith("info") && engineMode === "analysis") {
        const depth = Number(line.match(/\bdepth (\d+)/)?.[1] || 0);
        const cp = line.match(/\bscore cp (-?\d+)/);
        const mate = line.match(/\bscore mate (-?\d+)/);
        const pv = line.match(/\bpv (.+)$/)?.[1] || "";
        if (depth >= (currentAnalysis?.depth || 0)) {
          const side = currentAnalysis?.side || "w";
          const numericScore = cp ? Number(cp[1]) / 100 * (side === "w" ? 1 : -1) : null;
          currentAnalysis = { ...(currentAnalysis || {}), depth, numericScore, score: mate ? `Mat ${mate[1]}` : numericScore !== null ? numericScore.toFixed(2) : "—", pv };
          const output = $("analysisOutput");
          if (output) output.textContent = `Analiza ${analysisResults.length + 1}/${analysisQueue.length + analysisResults.length} · głębokość ${depth} · ocena ${currentAnalysis.score}`;
        }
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
  const preset=selectedOpponentPreset();
  worker.postMessage(`setoption name Skill Level value ${preset.skill}`);
}
function askEngine() {
  if (!engineReady || waiting || chess.isGameOver() || gameRated) return;
  waiting = true;
  engineMode = "play";
  $("thinking").textContent = "Przeciwnik analizuje…";
  configureEngine();
  worker.postMessage("position fen " + chess.fen());
  const preset=selectedOpponentPreset();
  worker.postMessage(`go movetime ${preset.time}`);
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
  checkedSquare = null;
  if (chess.isCheck()) {
    const rows = chess.board();
    for (let r = 0; r < 8 && !checkedSquare; r++) {
      for (let f = 0; f < 8; f++) {
        const piece = rows[r][f];
        if (piece?.type === "k" && piece.color === chess.turn()) {
          checkedSquare = "abcdefgh"[f] + (8 - r);
          break;
        }
      }
    }
  }
  const legalMoves = selected ? chess.moves({ square: selected, verbose: true }) : [];
  const targets = legalMoves.map(move => move.to);
  if (board3D && boardView === "3d") {
    if (board3D.renderer.domElement.parentElement !== board) board.replaceChildren(board3D.renderer.domElement);
    board3D.renderer.domElement.style.display = "block";
    board3D.render(chess, selected, targets, lastMove, flipped, checkedSquare);
  } else {
    if (board3D) board3D.renderer.domElement.style.display = "none";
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
      if (checkedSquare === square) classes.push("in-check");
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
  if (board3D) board3D.animationsEnabled = !!gameSettings.animations;
  render();
}

const OPPONENT_PRESETS = {
  jack:{skill:1,time:250,depth:2,style:"Początkujący",about:"Gra spokojnie i na niskiej sile. Dobry do pierwszych partii."},
  beata:{skill:3,time:350,depth:4,style:"Ostrożna",about:"Niska siła gry, dłuższy namysł i nauka bez presji."},
  norbert:{skill:5,time:450,depth:6,style:"Rozwijanie figur",about:"Profil treningowy na poziomie początkującym/rekreacyjnym."},
  grazyna:{skill:7,time:550,depth:8,style:"Pozycyjna",about:"Średnia siła gry; dobry przeciwnik do ćwiczenia planowania."},
  andrzej:{skill:9,time:650,depth:10,style:"Zrównoważony",about:"Umiarkowana siła i czas namysłu."},
  barbara:{skill:11,time:800,depth:12,style:"Taktyczna",about:"Silniejszy poziom do ćwiczenia liczenia wariantów."},
  marek:{skill:13,time:950,depth:14,style:"Agresywny",about:"Zaawansowany poziom trudności."},
  aleksandra:{skill:15,time:1100,depth:16,style:"Zaawansowana",about:"Wysoka siła gry i dłuższy namysł."},
  krzysztof:{skill:18,time:1800,depth:18,style:"Ekspert · 9/10",about:"Bardzo wysoka siła Stockfish Lite. Poziom ekspercki, zależny od urządzenia."},
  grandmaster:{skill:20,time:2500,depth:20,style:"Arcymistrz · 10/10",about:"Maksymalna siła dostępna w tej konfiguracji Stockfish Lite."}
};
function selectedOpponentPreset(){
  const key=$("opponent")?.value || "krzysztof";
  const profile=OPPONENT_PRESETS[key] || OPPONENT_PRESETS.krzysztof;
  const levelControl=$("level");
  const level=levelControl ? Number(levelControl.value || profile.skill) : profile.skill;
  return {...profile, skill:Math.min(20,Math.max(0,Math.round(level)))};
}
function updateOpponentInfo(){
  const profile=OPPONENT_PRESETS[$("opponent")?.value || "krzysztof"] || OPPONENT_PRESETS.krzysztof;
  const info=$("opponentInfo");
  if(info) info.textContent=`${profile.style} — ${profile.about}`;
}
function setBoardView(view){
  boardView=view==="2d"?"2d":"3d";
  localStorage.setItem("chessMasterBoardView_v1",JSON.stringify(boardView));
  $("view2d")?.classList.toggle("primary",boardView==="2d");
  $("view3d")?.classList.toggle("primary",boardView==="3d");
  render();
  if (board3D && boardView === "3d") requestAnimationFrame(() => { board3D?.resize(); requestAnimationFrame(() => board3D?.resize()); });
}
function setupBoardView(){
  $("view2d")?.addEventListener("click",()=>setBoardView("2d"));
  $("view3d")?.addEventListener("click",()=>setBoardView("3d"));
  setBoardView(boardView);
}

function setupTactics(){
  const puzzles=[
    {title:"Mat hetmanem",fen:"r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 3 3",san:"Qxf7#",
     hint:"Hetman może zbić pionka f7. Zwróć uwagę na przekątną gońca c4."},
    {title:"Mat hetmanem przy królu",fen:"7k/8/5KQ1/8/8/8/8/8 w - - 0 1",san:"Qg7#",
     hint:"Król białych wspiera hetmana. Znajdź pole, z którego hetman da mata."}
  ];
  let index=0,game=null,selectedSquare=null,solved=false;
  const TACTICS_PROGRESS_KEY="chessMasterTactics_v1";
  let solvedIds=[];
  try{solvedIds=JSON.parse(localStorage.getItem(TACTICS_PROGRESS_KEY)||"[]");if(!Array.isArray(solvedIds))solvedIds=[];}catch{solvedIds=[];}
  const board=$("tacticsBoard"),feedback=$("tacticsFeedback"),files="abcdefgh";
  function load(){
    const puzzle=puzzles[index];game=new Chess(puzzle.fen);selectedSquare=null;solved=false;
    feedback.textContent=`${puzzle.title} · Zadanie ${index+1}/${puzzles.length} · Rozwiązane: ${solvedIds.length}/${puzzles.length}. ${puzzle.hint}`;
    draw();
  }
  function draw(){
    if(!game||!board)return;
    board.innerHTML="";
    for(let rank=8;rank>=1;rank--)for(let file=0;file<8;file++){
      const sq=files[file]+rank,piece=game.get(sq),cell=document.createElement("button");
      cell.type="button";cell.className="lesson-square";
      if((file+rank)%2===0)cell.classList.add("dark-square");
      if(selectedSquare===sq)cell.classList.add("guide");
      cell.setAttribute("aria-label",sq);
      if(piece){cell.textContent=({k:piece.color==="w"?"♔":"♚",q:piece.color==="w"?"♕":"♛",r:piece.color==="w"?"♖":"♜",b:piece.color==="w"?"♗":"♝",n:piece.color==="w"?"♘":"♞",p:piece.color==="w"?"♙":"♟"})[piece.type];cell.classList.add(piece.color==="w"?"white-piece":"black-piece");}
      cell.addEventListener("click",()=>tap(sq));board.appendChild(cell);
    }
  }
  function tap(sq){
    if(solved||!game)return;
    const piece=game.get(sq);
    if(!selectedSquare){
      if(piece?.color==="w"){selectedSquare=sq;draw();}
      else feedback.textContent="Wybierz białą figurę.";
      return;
    }
    if(piece?.color==="w"&&sq!==selectedSquare){selectedSquare=sq;draw();return;}
    try{
      const move=game.move({from:selectedSquare,to:sq,promotion:"q"});
      selectedSquare=null;
      if(game.isCheckmate()&&move.san===puzzles[index].san){
        solved=true;
        if(!solvedIds.includes(index)){solvedIds.push(index);localStorage.setItem(TACTICS_PROGRESS_KEY,JSON.stringify(solvedIds));}
        draw();feedback.textContent=`Brawo! Prawidłowy mat. Rozwiązano ${solvedIds.length}/${puzzles.length} zadań.`;return;
      }
      game.undo();feedback.textContent="Ten ruch nie daje wymaganego mata. Spróbuj ponownie.";
    }catch{
      selectedSquare=null;feedback.textContent="Nieprawidłowy ruch. Wybierz legalne pole docelowe.";
    }
    draw();
  }
  $("newTactic")?.addEventListener("click",()=>{index=(index+1)%puzzles.length;load();});
  $("resetTactic")?.addEventListener("click",load);
  load();
}

function setupLessons(){
  const data={
    rook:{name:"Wieża",piece:"r",from:"d4",desc:"Wieża porusza się po liniach i kolumnach. Wybierz wieżę na d4, a następnie dowolne legalne pole w tej samej kolumnie lub rzędzie."},
    bishop:{name:"Goniec",piece:"b",from:"d4",desc:"Goniec porusza się po przekątnych. Wybierz gońca na d4 i wykonaj ruch po przekątnej."},
    knight:{name:"Skoczek",piece:"n",from:"d4",desc:"Skoczek porusza się w kształcie litery L. Może przeskakiwać inne figury."},
    queen:{name:"Hetman",piece:"q",from:"d4",desc:"Hetman łączy ruchy wieży i gońca."},
    king:{name:"Król",piece:"k",from:"d4",desc:"Król porusza się o jedno pole w dowolnym kierunku."},
    pawn:{name:"Pion",piece:"p",from:"d2",desc:"Pion idzie do przodu, a bije po przekątnej. Z pozycji początkowej może ruszyć o dwa pola."}
  };
  let exercise=null, chosen=null, completed=false;
  const boardEl=$("lessonBoard");
  const files="abcdefgh";
  const squareName=(index)=>files[index%8]+(8-Math.floor(index/8));
  const indexOf=(sq)=>((8-Number(sq[1]))*8)+files.indexOf(sq[0]);
  const fenFor=(item)=>{
    const cells=Array(64).fill("");
    if(item.piece==="k") cells[indexOf("d4")]="K"; else cells[indexOf("h1")]="K";
    cells[indexOf("a8")]="k";
    if(item.piece!=="k") cells[indexOf(item.from)]=item.piece.toUpperCase();
    const ranks=[];
    for(let r=0;r<8;r++){let row="",empty=0;for(let f=0;f<8;f++){const v=cells[r*8+f];if(v){if(empty)row+=empty;empty=0;row+=v;}else empty++;}if(empty)row+=empty;ranks.push(row);}
    return `${ranks.join("/")} w - - 0 1`;
  };
  const load=()=>{
    const item=data[$("lesson")?.value||"rook"]; if(!item||!boardEl)return;
    try{exercise=new Chess(fenFor(item));}catch(e){$("lessonText").textContent="Nie udało się przygotować pozycji: "+e.message;return;}
    chosen=null;completed=false;draw();
    $("lessonText").textContent=`${item.name}: ${item.desc} Kliknij figurę, a potem pole docelowe.`;
  };
  const draw=()=>{
    if(!exercise)return;
    boardEl.innerHTML="";
    const legal=chosen?exercise.moves({square:chosen,verbose:true}).map(m=>m.to):[];
    for(let i=0;i<64;i++){
      const sqName=squareName(i),piece=exercise.get(sqName);
      const cell=document.createElement("button");
      cell.type="button";cell.className="lesson-square";
      if(chosen===sqName)cell.classList.add("guide");
      if(legal.includes(sqName))cell.classList.add("lesson-target");
      cell.setAttribute("aria-label",sqName+(piece?` ${piece.color==="w"?"biała":"czarna"} figura`:""));
      if(piece){const glyph={k:"♔",q:"♕",r:"♖",b:"♗",n:"♘",p:"♙"}[piece.type];cell.textContent=glyph;cell.classList.add(piece.color==="w"?"white-piece":"black-piece");}
      cell.addEventListener("click",()=>tap(sqName));
      boardEl.appendChild(cell);
    }
  };
  const tap=(sq)=>{
    if(!exercise||completed)return;
    const piece=exercise.get(sq);
    if(!chosen){
      if(piece?.color==="w"){chosen=sq;draw();}
      else $("lessonText").textContent="Wybierz białą figurę, której ruch ćwiczysz.";
      return;
    }
    const moves=exercise.moves({square:chosen,verbose:true});
    const move=moves.find(m=>m.to===sq);
    if(move){
      try{exercise.move({from:chosen,to:sq,promotion:"q"});completed=true;chosen=null;draw();$("lessonText").textContent="Świetnie! Wykonałeś legalny ruch. Wybierz inną lekcję lub ponownie kliknij „Pokaż lekcję”, aby powtórzyć ćwiczenie.";}
      catch(e){$("lessonText").textContent="Ten ruch nie jest dozwolony. Spróbuj ponownie.";}
    }else if(piece?.color==="w"){chosen=sq;draw();}
    else {$("lessonText").textContent="To nie jest legalne pole dla tej figury. Żółte oznaczenia pokazują dostępne ruchy.";}
  };
  $("showLesson")?.addEventListener("click",load);
  $("lesson")?.addEventListener("change",load);
  load();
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
  $("level")?.addEventListener("change", () => { configureEngine(); updateOpponentInfo(); });
  $("opponent")?.addEventListener("change", () => {
    const profile=OPPONENT_PRESETS[$("opponent").value] || OPPONENT_PRESETS.krzysztof;
    if($("level")) $("level").value=String(profile.skill);
    updateOpponentInfo();
    configureEngine();
  });
  updateOpponentInfo();
  setupBoardView();
  setupLessons();
  try {
    const module = await import("./chess3d.js");
    board3D = new module.Chess3D(board, square => selectSquare(square));
    board3D.animationsEnabled = !!gameSettings.animations;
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
  if (replayActive) return;
  if (gameRated || chess.isGameOver() || chess.turn() !== "w" || waiting) return;
  const piece = chess.get(square);
  if (selected) {
    const candidates = chess.moves({ square: selected, verbose: true }).filter(m => m.to === square);
    const move = candidates[0];
    if (move) {
      try {
        let promotion = "q";
        if (candidates.some(m => m.promotion)) {
          const choice = (prompt("Promocja pionka: wpisz hetman (h), wieża (w), goniec (g) lub skoczek (s).", "h") || "h").trim().toLowerCase();
          promotion = ({h:"q",q:"q",w:"r",g:"b",s:"n"}[choice] || "q");
        }
        const played = chess.move({ from: selected, to: square, promotion });
        playGameSound(played.captured ? "capture" : played.flags.includes("k") || played.flags.includes("q") ? "castle" : played.promotion ? "promote" : chess.isCheck() ? "check" : "move");
        positionTimeline.push({ fen: chess.fen(), san: played.san });
        saveActiveGame();
        if (!trainingMode) progressRewardTask("move");
        lastMove = move.from + move.to;
        selected = null;
        if (!trainingMode) startClock("b");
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
  if (replayActive) exitReplay();
  stopClock();
  if (worker && engineReady) worker.postMessage("stop");
  chess.reset();
  localStorage.removeItem(ACTIVE_GAME_KEY);
  positionTimeline = [{ fen: chess.fen(), san: "Start" }];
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
    positionTimeline = positionTimeline.slice(0, -2);
  } else if (chess.history().length === 1) {
    chess.undo();
    positionTimeline = positionTimeline.slice(0, -1);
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
  if (!trainingMode) recordResult(0, "PORAŻKA · PODDANIE");
  $("status").textContent = trainingMode ? "Trening zakończony · poddanie" : "Partia poddana";
  $("thinking").textContent = "Partia zakończona";
}
function analyzeGame() {
  if (!worker || !engineReady || waiting || !positionTimeline.length || positionTimeline.length < 2) {
    $("analysisOutput").textContent = "Najpierw rozegraj kilka ruchów i poczekaj, aż silnik będzie gotowy.";
    return;
  }
  worker.postMessage("stop");
  waiting = true;
  engineMode = "analysis";
  analysisQueue = positionTimeline.map((item, index) => ({ ...item, ply: index }));
  analysisResults = [];
  currentAnalysis = null;
  $("analysisOutput").textContent = `Rozpoczynam analizę ${analysisQueue.length} pozycji…`;
  runNextAnalysisPosition();
}
function runNextAnalysisPosition() {
  if (!analysisQueue.length) {
    waiting = false;
    engineMode = "play";
    const lines = analysisResults.map((item, index) => {
      let verdict = index === 0 ? "Pozycja startowa" : "Ocena";
      const previous = analysisResults[index - 1];
      if (index > 0 && Number.isFinite(item.numericScore) && Number.isFinite(previous?.numericScore)) {
        const loss = item.side === "w" ? item.numericScore - previous.numericScore : previous.numericScore - item.numericScore;
        verdict = loss > 1.5 ? "Poważny błąd" : loss > 0.8 ? "Błąd" : loss > 0.3 ? "Niedokładność" : "Dobry ruch";
      }
      return `${index === 0 ? verdict : `${item.san || `Ruch ${index}`} · ${verdict}`} · ocena ${item.score}${item.pv ? ` · wariant: ${item.pv}` : ""}`;
    });
    $("analysisOutput").textContent = `Analiza zakończona: ${analysisResults.length} pozycji (głębokość 12).\n` + lines.join("\n");
    return;
  }
  const item = analysisQueue.shift();
  currentAnalysis = { ply: item.ply, san: item.san, side: item.fen.split(" ")[1] || "w", depth: 0, numericScore: null, score: "—", pv: "" };
  $("analysisOutput").textContent = `Analizuję pozycję ${analysisResults.length + 1}/${analysisResults.length + analysisQueue.length + 1}…`;
  worker.postMessage("setoption name Skill Level value 20");
  worker.postMessage("position fen " + item.fen);
  worker.postMessage("go depth 12");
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

function startReplay() {
  if (positionTimeline.length < 2 || replayActive || waiting) return;
  stopClock();
  replaySavedPgn = chess.pgn();
  replayActive = true;
  replayIndex = 0;
  showReplayPosition();
}
function showReplayPosition() {
  if (!replayActive) return;
  chess.load(positionTimeline[replayIndex].fen);
  selected = null; lastMove = null;
  render();
  const item = positionTimeline[replayIndex];
  $("replayStatus").textContent = `Pozycja ${replayIndex}/${positionTimeline.length - 1}${replayIndex ? ` · ${item.san}` : " · początek partii"}`;
}
function replayStep(delta) {
  if (!replayActive) startReplay();
  if (!replayActive) return;
  replayIndex = Math.max(0, Math.min(positionTimeline.length - 1, replayIndex + delta));
  showReplayPosition();
}
function exitReplay() {
  if (!replayActive) return;
  replayActive = false;
  try {
    chess.reset();
    if (replaySavedPgn) chess.loadPgn(replaySavedPgn);
    else chess.load(positionTimeline[positionTimeline.length - 1].fen);
  } catch (error) { console.warn("Nie udało się przywrócić partii po podglądzie:", error); }
  selected = null; lastMove = null; render();
  $("replayStatus").textContent = "Podgląd zakończony. Przywrócono bieżącą pozycję.";
  replaySavedPgn = "";
}
function toggleTrainingMode() {
  const nextMode = !trainingMode;
  if (chess.history().length && !gameRated && !confirm("Zmiana trybu rozpocznie nową partię. Obecna pozycja nie zostanie zaliczona do rankingu. Kontynuować?")) return;
  stopClock();
  trainingMode = nextMode;
  newGame();
  const button = $("trainingMode");
  button.textContent = trainingMode ? "Tryb treningowy · ELO OFF" : "Tryb rankingowy";
  button.classList.toggle("primary", trainingMode);
  $("status").textContent = trainingMode ? "Tryb treningowy · bez zegara i zmian ELO" : "Tryb rankingowy";
  $("thinking").textContent = trainingMode ? "Trening · Twój ruch" : (engineReady ? "Twój ruch" : "Oczekiwanie na silnik…");
}
function exportBackup() {
  const payload = {
    schema: 2, exportedAt: new Date().toISOString(), rating: ratingData, history: getHistory(),
    appearance, boardView,
    settings: safeGet(SETTINGS_KEY, gameSettings),
    savedPositions: readSavedPositions(),
    rewards: safeGet(REWARD_KEY, rewards),
    tactics: safeGet("chessMasterTactics_v1", []),
    activeGame: safeGet(ACTIVE_GAME_KEY, null)
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob); const a = document.createElement("a");
  a.href = url; a.download = "chess-master-backup.json"; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000); $("backupStatus").textContent = "Kopia postępu została przygotowana.";
}
async function importBackup(file) {
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!data || ![1, 2].includes(data.schema) || !data.rating || !Array.isArray(data.history)) throw new Error("Nieprawidłowy format kopii.");
    const r = data.rating;
    for (const key of ["rating", "games", "wins", "draws", "losses"]) if (!Number.isFinite(Number(r[key])) || Number(r[key]) < 0) throw new Error("Kopia zawiera nieprawidłowe statystyki.");
    if (!confirm("Przywrócić kopię? Zastąpi ona obecne ELO, historię i ustawienia.")) return;
    ratingData = { rating:1200, peakRating:1200, games:0, wins:0, draws:0, losses:0, currentWinStreak:0, bestWinStreak:0, log:[], ...r };
    ratingData.log = Array.isArray(r.log) ? r.log : [];
    localStorage.setItem(STORE, JSON.stringify(ratingData));
    localStorage.setItem(HISTORY, JSON.stringify(data.history.slice(0, 200)));
    if (data.appearance && typeof data.appearance === "object") localStorage.setItem(APPEARANCE, JSON.stringify(data.appearance));
    if (data.boardView === "2d" || data.boardView === "3d") localStorage.setItem("chessMasterBoardView_v1", JSON.stringify(data.boardView));
    if (data.settings && typeof data.settings === "object") localStorage.setItem(SETTINGS_KEY, JSON.stringify(data.settings));
    if (Array.isArray(data.savedPositions)) localStorage.setItem(SAVED_POSITIONS_KEY, JSON.stringify(data.savedPositions.slice(0, 30)));
    if (data.rewards && typeof data.rewards === "object") localStorage.setItem(REWARD_KEY, JSON.stringify(data.rewards));
    if (Array.isArray(data.tactics)) localStorage.setItem("chessMasterTactics_v1", JSON.stringify(data.tactics));
    if (data.activeGame && typeof data.activeGame === "object") localStorage.setItem(ACTIVE_GAME_KEY, JSON.stringify(data.activeGame));
    appearance = safeAppearance(); boardView = safeGet("chessMasterBoardView_v1", "3d");
    gameSettings = loadGameSettings(); rewards = rewardState();
    renderRating(); renderHistory(); renderSavedPositions(); renderRewards(); setupGameSettings(); render(); $("backupStatus").textContent = "Kopia przywrócona. Odświeżenie aplikacji zastosuje wszystkie ustawienia.";
  } catch (error) { $("backupStatus").textContent = "Nie udało się przywrócić kopii: " + error.message; }
}

const SAVED_POSITIONS_KEY = "chessMasterSavedPositions_v1";
function readSavedPositions() {
  const value = safeGet(SAVED_POSITIONS_KEY, []);
  return Array.isArray(value) ? value.filter(item => item && typeof item.fen === "string") : [];
}
function renderSavedPositions() {
  const host = $("savedPositions");
  if (!host) return;
  const items = readSavedPositions();
  host.innerHTML = items.length ? items.map((item, index) =>
    `<div class="feature"><div><strong>${escapeHTML(item.name || `Pozycja ${index + 1}`)}</strong><p>${new Date(item.savedAt).toLocaleString("pl-PL")}</p></div><div class="row"><button class="small" data-load-position="${index}">Wczytaj</button><button class="small" data-delete-position="${index}">Usuń</button></div></div>`
  ).join("") : "Nie zapisano jeszcze żadnych pozycji.";
}
function saveCurrentPosition() {
  const name = ($("positionName")?.value || "").trim().slice(0, 32) || `Pozycja ${new Date().toLocaleDateString("pl-PL")}`;
  const items = readSavedPositions();
  items.unshift({ name, fen: chess.fen(), pgn: chess.pgn(), savedAt: new Date().toISOString() });
  localStorage.setItem(SAVED_POSITIONS_KEY, JSON.stringify(items.slice(0, 30)));
  if ($("positionName")) $("positionName").value = "";
  renderSavedPositions();
}
function loadSavedPosition(index) {
  const item = readSavedPositions()[index];
  if (!item) return;
  stopClock();
  if (worker && engineReady) worker.postMessage("stop");
  try {
    chess.reset();
    if (item.pgn) chess.loadPgn(item.pgn);
    else chess.load(item.fen);
    positionTimeline = [{ fen: new (chess.constructor)().fen(), san: "Start" }];
    const replay = new (chess.constructor)();
    if (item.pgn) replay.loadPgn(item.pgn);
    else replay.load(item.fen);
    const history = replay.history({ verbose: true });
    const temp = new (chess.constructor)();
    positionTimeline = [{ fen: temp.fen(), san: "Start" }];
    for (const move of history) {
      temp.move(move);
      positionTimeline.push({ fen: temp.fen(), san: move.san });
    }
    selected = null; lastMove = null; waiting = false; gameRated = false;
    trainingMode = true;
    $("trainingMode").textContent = "Tryb treningowy · ELO OFF";
    stopClock();
    render(); $("status").textContent = "Wczytano zapisaną pozycję · tryb treningowy";
    if (chess.turn() === "b") {
      $("thinking").textContent = "Ruch przeciwnika…";
      if (engineReady) askEngine();
      else $("thinking").textContent = "Silnik nie jest gotowy — poczekaj na Stockfish.";
    } else {
      $("thinking").textContent = "Twój ruch · ELO wyłączone";
    }
  } catch (error) {
    $("savedPositions").textContent = "Nie udało się wczytać pozycji: " + error.message;
  }
}
$("savedPositions")?.addEventListener("click", event => {
  const load = event.target.closest("[data-load-position]");
  const remove = event.target.closest("[data-delete-position]");
  if (load) loadSavedPosition(Number(load.dataset.loadPosition));
  if (remove) {
    const items = readSavedPositions(); items.splice(Number(remove.dataset.deletePosition), 1);
    localStorage.setItem(SAVED_POSITIONS_KEY, JSON.stringify(items)); renderSavedPositions();
  }
});

function renderTabs() {
  document.querySelectorAll("[data-tab]").forEach(button => {
    button.addEventListener("click", () => {
      const tab = button.dataset.tab;
      document.querySelectorAll("[data-tab]").forEach(item => item.classList.toggle("active", item === button));
      ["play", "progress", "about"].forEach(id => $(id).classList.toggle("hidden", id !== tab));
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


const REWARD_KEY = "chessMasterRewards_v1";
const SHOP_ITEMS = [
  {id:"frame_gold",name:"Złota ramka profilu",cost:80,desc:"Ekskluzywna ozdoba profilu"},
  {id:"title_tactician",name:"Tytuł: Taktyk",cost:120,desc:"Tytuł kolekcjonerski"},
  {id:"victory_spark",name:"Efekt zwycięstwa",cost:160,desc:"Efekt kosmetyczny po wygranej"}
];
function rewardState(){
  const now=new Date();const today=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,"0")}-${String(now.getDate()).padStart(2,"0")}`;
  let state=safeGet(REWARD_KEY,null);
  if(!state||typeof state!=="object") state={coins:0,xp:0,owned:[],claimed:[],date:today,progress:{moves:0,games:0}};
  if(state.date!==today){state.date=today;state.progress={moves:0,games:0};state.claimed=[];}
  state.coins=Number(state.coins)||0;state.xp=Number(state.xp)||0;
  if(!Array.isArray(state.owned))state.owned=[];
  if(!Array.isArray(state.claimed))state.claimed=[];
  if(!state.progress || typeof state.progress!=="object")state.progress={moves:0,games:0};
  state.progress.moves=Math.max(0,Number(state.progress.moves)||0);
  state.progress.games=Math.max(0,Number(state.progress.games)||0);
  return state;
}
let rewards=rewardState();
function saveRewards(){localStorage.setItem(REWARD_KEY,JSON.stringify(rewards));renderRewards();}
function renderRewards(){
  const tasks=$("dailyTasks"),shop=$("chessShop");if(!tasks||!shop)return;
  const defs=[
    {id:"moves",name:"Wykonaj 5 ruchów",goal:5,progress:rewards.progress.moves,reward:25,xp:40},
    {id:"games",name:"Zakończ 1 partię",goal:1,progress:rewards.progress.games,reward:40,xp:60}
  ];
  tasks.innerHTML=defs.map(t=>{const done=rewards.claimed.includes(t.id);return `<div class="feature"><div><strong>${t.name}</strong><p>${Math.min(t.progress,t.goal)}/${t.goal} · nagroda ${t.reward} monet i ${t.xp} XP</p></div><button type="button" data-claim="${t.id}" ${t.progress<t.goal||done?"disabled":""}>${done?"Odebrano":"Odbierz"}</button></div>`;}).join("");
  $("walletStatus").textContent=`Monety: ${rewards.coins} · XP: ${rewards.xp} · Zdobyte przedmioty: ${rewards.owned.length}`;
  shop.innerHTML=SHOP_ITEMS.map(item=>{const owned=rewards.owned.includes(item.id);return `<div class="feature"><div><strong>${item.name}</strong><p>${item.desc} · ${item.cost} monet</p></div><button type="button" data-buy="${item.id}" ${owned||rewards.coins<item.cost?"disabled":""}>${owned?"Posiadasz":`Kup · ${item.cost}`}</button></div>`;}).join("");
}
function progressRewardTask(kind){
  if(kind==="move")rewards.progress.moves=Math.min(5,(Number(rewards.progress.moves)||0)+1);
  if(kind==="game")rewards.progress.games=Math.min(1,(Number(rewards.progress.games)||0)+1);
  saveRewards();
}
$("dailyTasks")?.addEventListener("click",event=>{
  const id=event.target.closest("[data-claim]")?.dataset.claim;if(!id||rewards.claimed.includes(id))return;
  const reward=id==="moves"?25:40,xp=id==="moves"?40:60,goal=id==="moves"?5:1;
  if((Number(rewards.progress[id])||0)<goal)return;
  rewards.claimed.push(id);rewards.coins+=reward;rewards.xp+=xp;saveRewards();
});
$("chessShop")?.addEventListener("click",event=>{
  const id=event.target.closest("[data-buy]")?.dataset.buy,item=SHOP_ITEMS.find(x=>x.id===id);
  if(!item||rewards.owned.includes(id)||rewards.coins<item.cost)return;
  rewards.coins-=item.cost;rewards.owned.push(id);saveRewards();
});

try {
  $("savePosition")?.addEventListener("click", saveCurrentPosition);
  $("undo").addEventListener("click", () => { if (!replayActive) undoMove(); });
  $("replayStart").addEventListener("click", () => { if (!replayActive) startReplay(); else { replayIndex = 0; showReplayPosition(); } });
  $("replayPrev").addEventListener("click", () => replayStep(-1));
  $("replayNext").addEventListener("click", () => replayStep(1));
  $("replayEnd").addEventListener("click", () => { if (!replayActive) startReplay(); if (replayActive) { replayIndex = positionTimeline.length - 1; showReplayPosition(); } });
  $("replayExit").addEventListener("click", exitReplay);
  $("trainingMode").addEventListener("click", toggleTrainingMode);
  $("backupExport").addEventListener("click", exportBackup);
  $("backupImportButton").addEventListener("click", () => $("backupImport").click());
  $("backupImport").addEventListener("change", event => importBackup(event.target.files?.[0]));
  $("hint").addEventListener("click", showHint);
  $("analyzeGame").addEventListener("click", analyzeGame);
  $("restart").addEventListener("click", newGame);
  $("flip").addEventListener("click", flipBoard);
  $("rotateCamera")?.addEventListener("click", () => {
    if (board3D && boardView === "3d") board3D.rotateCamera(Math.PI / 2);
    else $("settingsStatus").textContent = "Obracanie kamery jest dostępne w widoku 3D.";
  });
  $("fullscreenBoard")?.addEventListener("click", async () => {
    const target = $("gameBoardPanel");
    try {
      if (!document.fullscreenElement) await target.requestFullscreen?.();
      else await document.exitFullscreen?.();
    } catch (error) {
      $("settingsStatus").textContent = "Pełny ekran nie jest obsługiwany przez tę przeglądarkę.";
    }
  });
  document.addEventListener("fullscreenchange", () => {
    $("fullscreenBoard").textContent = document.fullscreenElement ? "Wyjdź z pełnego ekranu" : "Pełny ekran";
    setTimeout(() => { board3D?.resize(); }, 80);
  });
  $("resign").addEventListener("click", resignGame);
  $("clearHistory").addEventListener("click", clearHistory);
  $("play").addEventListener("click", () => {
    if (!gameRated && chess.history().length === 0) {
      if (!trainingMode) startClock("w");
      $("thinking").textContent = trainingMode ? "Trening rozpoczęty · zegar wyłączony" : "Partia rozpoczęta";
    }
  });
  $("level").addEventListener("change", configureEngine);
  $("opponent").addEventListener("change", configureEngine);
  $("pgn").addEventListener("click", exportPGN);

  setupGameSettings();
  setupTactics();
  render();
  offerResumeGame();
  renderHistory();
  renderRating();
  renderClock();
  renderTabs();
  renderRewards();
  renderSavedPositions();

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
