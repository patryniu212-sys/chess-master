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
const ANALYSIS_DEPTH = 14;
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
let engineSearchActive = false;
let engineCancelPending = false;
let enginePendingStart = null;
let personalityCandidates = new Map();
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
  const totalPlies = items.reduce((sum, item) => sum + Math.max(0, Number(item.moves) || 0), 0);
  const averagePlies = items.length ? Math.round(totalPlies / items.length) : 0;
  const summary = items.length
    ? `<div class="hint" style="margin-bottom:8px">Archiwum: ${items.length} partii · ${totalPlies} półruchów łącznie · średnio ${averagePlies} półruchów na partię</div>`
    : "";
  el.innerHTML = items.length
    ? summary + items.slice(0, 12).map((x, i) =>
      `<div class="gameitem"><strong>${escapeHTML(x.result || "Partia")}</strong> · ${Number(x.moves) || 0} półruchów<br><span class="muted">${escapeHTML(x.opponentName || x.opponent || "Przeciwnik")} · ${escapeHTML(x.date || "")}</span><br><button class="small" data-game="${i}">Pobierz PGN</button></div>`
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
  renderLocalLeaderboard();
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

function renderLocalLeaderboard(){
  const el=$("localLeaderboard");if(!el)return;
  const rows=[{name:"Ty",rating:ratingData.rating,games:ratingData.games,kind:"player"},
    ...Object.entries(OPPONENT_PRESETS).map(([id,p])=>({name:p.style||id,rating:({jack:650,beata:800,norbert:950,grazyna:1100,andrzej:1250,barbara:1450,marek:1650,aleksandra:1850,krzysztof:2200,grandmaster:2600})[id],games:0,kind:"opponent"}))];
  rows.sort((a,b)=>b.rating-a.rating);
  el.innerHTML=rows.map((r,i)=>`<div class="gameitem"><strong>${i+1}. ${escapeHTML(r.name)}</strong> · ${r.rating} ELO ${r.kind==="player"?"· Twój wynik":"· poziom rywala"}</div>`).join("");
}
function coachAnalyzeCurrentPosition(){
  const board=chess.board(),values={p:1,n:3,b:3,r:5,q:9},material={w:0,b:0},pieces={w:0,b:0};
  for(const row of board)for(const piece of row)if(piece){pieces[piece.color]++;material[piece.color]+=values[piece.type]||0;}
  const diff=material.w-material.b,side=chess.turn()==="w"?"białe":"czarne";
  const checks=chess.isCheck(),legal=chess.moves({verbose:true});
  const center=board.flat().filter(Boolean).filter(p=>["p","n","b"].includes(p.type)).length;
  let verdict=diff>=3?"Białe mają wyraźną przewagę materialną.":diff<=-3?"Czarne mają wyraźną przewagę materialną.":"Materiał jest względnie wyrównany.";
  let advice=checks?`Król strony na ruchu (${side}) jest szachowany. Najpierw znajdź legalną odpowiedź.`:
    legal.length===0?"Brak legalnych ruchów — pozycja jest zakończona.":`Na ruchu są ${side}. Masz ${legal.length} legalnych możliwości.`;
  const msg=`Ocena pozycji: ${verdict} Materiał: białe ${material.w}, czarne ${material.b}. ${advice} Wskazówka: sprawdź szachy, bicia i groźby przeciwnika, zanim wybierzesz ruch.`;
  const panel=$("coachAnalysis");if(panel)panel.textContent=msg;
  const status=$("coachStatus");if(status)status.textContent=msg;
  coachSpeak(msg,true);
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
  coachGameSummary();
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
    setEngineStatus("Uruchamianie Stockfish 19 Full…", "Uruchamianie silnika…");
    worker = new Worker(new URL("./engine/stockfish-19-single.js", import.meta.url));
    worker.onmessage = event => {
      const line = String(event.data || "").trim();
      if (line === "uciok") {
        worker.postMessage("isready");
        return;
      }
      if (line === "readyok") {
        clearTimeout(engineTimer);
        engineReady = true;
        setEngineStatus("Stockfish 19 Full · gotowy", "Twój ruch");
        $("status").textContent = "Białe zaczynają";
        if (trainingMode && chess.turn() === "b" && !chess.isGameOver()) askEngine();
        return;
      }
      if (line.startsWith("bestmove")) {
        engineSearchActive = false;

        if (engineCancelPending) {
          engineCancelPending = false;
          waiting = false;
          engineMode = "play";
          const nextTask = enginePendingStart;
          enginePendingStart = null;
          if (nextTask) nextTask();
          return;
        }

        if (engineMode === "analysis") {
          analysisResults.push(currentAnalysis || { ply: analysisResults.length, score: "—", pv: "" });
          currentAnalysis = null;
          runNextAnalysisPosition();
          return;
        }
        waiting = false;
        let move = line.split(/\s+/)[1];
        if (engineMode === "play") move = choosePersonalityMove(move);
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
            coachMoveComment(played,"b");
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
          // UCI podaje ocenę z perspektywy strony będącej na ruchu; normalizujemy do białych.
          const side = currentAnalysis?.side || "w";
          const sign = side === "w" ? 1 : -1;
          const numericScore = cp ? Number(cp[1]) / 100 * sign : mate ? (Number(mate[1]) > 0 ? 100 : Number(mate[1]) < 0 ? -100 : 0) * sign : null;
          const mateWinner = numericScore > 0 ? "białych" : numericScore < 0 ? "czarnych" : "strona na ruchu";
          const scoreText = mate ? `Mat dla ${mateWinner} · ${Math.abs(Number(mate[1]))} ruch.` : numericScore !== null ? numericScore.toFixed(2) : "—";
          currentAnalysis = { ...(currentAnalysis || {}), depth, numericScore, score: scoreText, pv };
          const output = $("analysisOutput");
          if (output) output.textContent = `Analiza ${analysisResults.length + 1}/${analysisResults.length + analysisQueue.length + 1} · głębokość ${depth} · ocena ${scoreText}`;
        }
        return;
      }
      if (line.startsWith("info") && engineMode === "play") {
        const depth = Number(line.match(/\bdepth (\d+)/)?.[1] || 0);
        const multipv = Number(line.match(/\bmultipv (\d+)/)?.[1] || 1);
        const pv = line.match(/\bpv (.+)$/)?.[1] || "";
        const cp = line.match(/\bscore cp (-?\d+)/);
        const mate = line.match(/\bscore mate (-?\d+)/);
        if (pv && (cp || mate)) {
          const score = cp ? Number(cp[1]) : (Number(mate[1]) > 0 ? 30000 : -30000);
          const old = personalityCandidates.get(multipv);
          if (!old || depth >= old.depth) personalityCandidates.set(multipv, { move: pv.split(/\s+/)[0], score, depth });
        }
        if (depth) $("thinking").textContent = `Analiza · głębokość ${depth}`;
      }
    };
    worker.onerror = event => {
      clearTimeout(engineTimer);
      engineReady = false;
      engineSearchActive = false;
      engineCancelPending = false;
      enginePendingStart = null;
      waiting = false;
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
    }, 60000);
  } catch (error) {
    console.error(error);
    setEngineStatus(`Błąd silnika: ${error.message}`, "Silnik niedostępny");
  }
}
function configureEngine() {
  if (!worker || !engineReady) return;
  const preset=selectedOpponentPreset();
  worker.postMessage(`setoption name Skill Level value ${preset.skill}`);
  worker.postMessage("setoption name MultiPV value 4");
}

function choosePersonalityMove(bestMove) {
  const preset = selectedOpponentPreset();
  const id = $("opponent")?.value || "krzysztof";
  const candidates = [...personalityCandidates.values()]
    .filter(c => c.move && c.move !== "(none)" && Number.isFinite(c.score));
  personalityCandidates.clear();
  if (!bestMove || candidates.length < 2) return bestMove;

  // Stockfish dostarcza kilka najlepszych legalnych wariantów (MultiPV).
  // Osobowość wybiera spośród ruchów bliskich najlepszemu, nie zastępuje analizy silnika.
  const tolerance = preset.skill <= 3 ? 260 : preset.skill <= 6 ? 170 :
                    preset.skill <= 10 ? 95 : preset.skill <= 14 ? 55 :
                    preset.skill <= 17 ? 28 : 10;
  const bestScore = Math.max(...candidates.map(c => c.score));
  const shortlist = candidates.filter(c => bestScore - c.score <= tolerance);
  if (!shortlist.length) return bestMove;

  const legal = chess.moves({ verbose: true });
  const byUci = new Map(legal.map(m => [m.from + m.to + (m.promotion || ""), m]));
  const board = chess.board();
  const ownPieces = board.flat().filter(p => p && p.color === "b");
  const ownMinorsHome = ownPieces.filter(p =>
    (p.type === "n" || p.type === "b") && p.square?.endsWith("8")
  ).length;
  const center = new Set(["c3","d3","e3","f3","c4","d4","e4","f4",
                          "c5","d5","e5","f5","c6","d6","e6","f6"]);
  const value = { p:100, n:320, b:330, r:500, q:900, k:20000 };
  const style = {
    jack:"learning", beata:"defensive", norbert:"development", grazyna:"positional",
    andrzej:"balanced", barbara:"tactical", marek:"aggressive", aleksandra:"versatile",
    krzysztof:"expert", grandmaster:"precise"
  }[id] || "balanced";

  function scoreMove(uci) {
    const m = byUci.get(uci);
    if (!m) return -1e6;
    let bonus = 0;
    const san = m.san || "";
    const isCastle = m.flags?.includes("k") || m.flags?.includes("q");
    const isMinor = m.piece === "n" || m.piece === "b";
    const isCenter = center.has(m.to);
    const capturedValue = value[m.captured] || 0;

    // Wspólne podstawowe kryteria: nie premiujemy ruchu nielegalnego,
    // a mat i promocja mają pierwszeństwo przed charakterem.
    if (san.includes("#")) bonus += 100000;
    if (m.promotion) bonus += 900 + (value[m.promotion] || 0) / 10;
    if (m.captured) bonus += Math.min(24, capturedValue / 35);
    if (san.includes("+")) bonus += 5;

    if (style === "learning") {
      if (isMinor && m.from.endsWith("8")) bonus += 42;
      if (isCenter) bonus += 24;
      if (isCastle) bonus += 32;
      if (m.piece === "q" && chess.history().length < 14) bonus -= 35;
      if (m.piece === "p" && ["a7","h7"].includes(m.from)) bonus -= 8;
    } else if (style === "defensive") {
      if (isCastle) bonus += 55;
      if (m.captured) bonus += 12;
      if (san.includes("+")) bonus += 2;
      if (m.piece === "p" && ["f7","g7","h7"].includes(m.from)) bonus -= 22;
      if (m.piece === "q" && !m.captured && !san.includes("+")) bonus -= 12;
      if (m.to.endsWith("6") || m.to.endsWith("7")) bonus -= 3;
    } else if (style === "development") {
      if (isMinor && m.from.endsWith("8")) bonus += 58;
      if (isCenter) bonus += 25;
      if (isCastle) bonus += 35;
      if (m.piece === "r" && m.from.endsWith("8")) bonus -= 12;
      if (m.piece === "q" && chess.history().length < 16) bonus -= 28;
    } else if (style === "positional") {
      if (isCenter) bonus += 38;
      if (isMinor) bonus += 12;
      if (isCastle) bonus += 24;
      if (m.captured && capturedValue < (value[m.piece] || 0)) bonus -= 5;
      if (m.piece === "p" && ["c5","d5","e5","f5"].includes(m.to)) bonus += 10;
    } else if (style === "tactical") {
      if (m.captured) bonus += 34 + Math.min(22, capturedValue / 30);
      if (san.includes("+")) bonus += 34;
      if (m.promotion) bonus += 500;
      if (m.piece === "n" && isCenter) bonus += 12;
    } else if (style === "aggressive") {
      if (san.includes("+")) bonus += 42;
      if (m.captured) bonus += 28;
      if (m.to.endsWith("4") || m.to.endsWith("5")) bonus += 9;
      if (m.piece === "p" && ["f7","g7","h7"].includes(m.from)) bonus += 10;
      if (isCastle) bonus += 8;
    } else if (style === "versatile") {
      if (isCenter) bonus += 10;
      if (isMinor && m.from.endsWith("8")) bonus += 10;
      if (m.captured) bonus += 8;
      if (isCastle) bonus += 12;
    } else if (style === "balanced") {
      if (isCenter) bonus += 8;
      if (isMinor && m.from.endsWith("8")) bonus += 8;
      if (isCastle) bonus += 12;
      if (m.captured) bonus += 8;
    } else if (style === "expert" || style === "precise") {
      // Ekspert i arcymistrz pozostają bardzo blisko najlepszego ruchu Stockfisha.
      if (isCastle) bonus += 2;
      if (isCenter) bonus += 2;
      if (m.captured) bonus += 2;
    }

    // Powtarzanie ruchów i wyprowadzanie tych samych figur bez potrzeby są mniej atrakcyjne.
    const history = chess.history({ verbose: true });
    const previous = history.slice(-4);
    if (previous.some(h => h.from === m.from && h.to === m.to)) bonus -= 30;
    if (ownMinorsHome > 0 && isMinor && m.from.endsWith("8")) bonus += 3;

    // Delikatna losowość tylko rozstrzyga niemal równe wybory; wynik pozostaje powtarzalny
    // w obrębie tego samego zestawu kandydatów dzięki stabilnemu porządkowi.
    return bonus;
  }

  shortlist.sort((a, b) => {
    const delta = (b.score + scoreMove(b.move)) - (a.score + scoreMove(a.move));
    return delta || (a.move < b.move ? -1 : a.move > b.move ? 1 : 0);
  });
  return shortlist[0]?.move || bestMove;
}

function startEngineSearch(mode, fen, command) {
  if (!worker || !engineReady) return false;

  const begin = () => {
    if (!worker || !engineReady) {
      waiting = false;
      engineMode = "play";
      return;
    }

    if (mode === "play") configureEngine();

    engineMode = mode;
    if (mode === "play") personalityCandidates.clear();
    waiting = true;
    engineSearchActive = true;
    worker.postMessage("position fen " + fen);
    worker.postMessage(command);
  };

  if (engineSearchActive) {
    enginePendingStart = begin;
    waiting = true;

    if (!engineCancelPending) {
      engineCancelPending = true;
      engineMode = "cancel";
      worker.postMessage("stop");
    }
    return false;
  }

  begin();
  return true;
}

function cancelEngineSearch() {
  enginePendingStart = null;

  if (engineSearchActive) {
    waiting = false;

    if (!engineCancelPending) {
      engineCancelPending = true;
      engineMode = "cancel";
      worker.postMessage("stop");
    }
  } else {
    engineCancelPending = false;
    waiting = false;
    engineMode = "play";
  }
}

function tryPersonalityOpening(){
  // Pierwsza odpowiedź czarnych jest dobierana z małego, legalnego repertuaru profilu.
  // To daje realną, widoczną różnicę w debiucie; dalszą grę prowadzi Stockfish.
  if(chess.turn()!=="b" || chess.history().length!==1) return false;
  const firstWhiteMove=chess.history({verbose:true})[0]?.san;
  const id=$("opponent")?.value || "krzysztof";
  const repertoire={
    jack:{e4:"e5",d4:"d5",c4:"e5"},
    beata:{e4:"e5",d4:"d5",c4:"e6"},
    norbert:{e4:"e5",d4:"d5",c4:"c6"},
    grazyna:{e4:"Nf6",d4:"Nf6",c4:"Nf6"},
    andrzej:{e4:"e5",d4:"Nf6",c4:"e5"},
    barbara:{e4:"c5",d4:"Nf6",c4:"c5"},
    marek:{e4:"c5",d4:"f5",c4:"c5"},
    aleksandra:{e4:"Nf6",d4:"Nf6",c4:"e5"},
    krzysztof:{e4:"c5",d4:"d5",c4:"Nf6"},
    grandmaster:{e4:"e5",d4:"Nf6",c4:"e5"}
  };
  const key=firstWhiteMove==="e4"?"e4":firstWhiteMove==="d4"?"d4":firstWhiteMove==="c4"?"c4":null;
  const san=key && repertoire[id]?.[key];
  if(!san || !chess.moves().includes(san)) return false;
  const played=chess.move(san);
  lastMove=played.from+played.to;
  positionTimeline.push({fen:chess.fen(),san:played.san});
  playGameSound(played.captured?"capture":chess.isCheck()?"check":"move");
  saveActiveGame();
  render();
  if(chess.isGameOver()) finishRatedGame();
  else {activeClock="w";$("thinking").textContent="Twój ruch";}
  return true;
}
function askEngine() {
  if (!engineReady || waiting || chess.isGameOver() || gameRated) return;
  if(tryPersonalityOpening()) return;
  $("thinking").textContent = "Przeciwnik analizuje…";
  const preset=selectedOpponentPreset();
  startEngineSearch("play", chess.fen(), `go movetime ${preset.time}`);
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
  board.dataset.boardTheme=appearance.board;
  board.dataset.pieceStyle=appearance.pieces;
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
const OPPONENT_VISUALS={
  jack:{name:"Jacek",icon:"♟",color:"linear-gradient(145deg,#527b91,#1b3444)",rank:1,portrait:"./portraits/jack.svg"},
  beata:{name:"Beata",icon:"♕",color:"linear-gradient(145deg,#a66c86,#472d4a)",rank:2,portrait:"./portraits/beata.svg"},
  norbert:{name:"Norbert",icon:"♞",color:"linear-gradient(145deg,#6e8d70,#263f35)",rank:3,portrait:"./portraits/norbert.svg"},
  grazyna:{name:"Grażyna",icon:"♗",color:"linear-gradient(145deg,#9b8060,#493b2c)",rank:4,portrait:"./portraits/grazyna.svg"},
  andrzej:{name:"Andrzej",icon:"♜",color:"linear-gradient(145deg,#647b9e,#29364f)",rank:5,portrait:"./portraits/andrzej.svg"},
  barbara:{name:"Barbara",icon:"♛",color:"linear-gradient(145deg,#a65e54,#512d35)",rank:6,portrait:"./portraits/barbara.svg"},
  marek:{name:"Marek",icon:"♚",color:"linear-gradient(145deg,#a47742,#46301e)",rank:7,portrait:"./portraits/marek.svg"},
  aleksandra:{name:"Aleksandra",icon:"♕",color:"linear-gradient(145deg,#8b70b0,#3a2b58)",rank:8,portrait:"./portraits/aleksandra.svg"},
  krzysztof:{name:"Krzysztof",icon:"♞",color:"linear-gradient(145deg,#b18a45,#473719)",rank:9,portrait:"./portraits/krzysztof.svg"},
  grandmaster:{name:"Arkadiusz",icon:"♔",color:"linear-gradient(145deg,#d6bd82,#5b4b2d)",rank:10,portrait:"./portraits/grandmaster.svg"}
};
function renderOpponentCards(){
  const grid=$("opponentGrid"); if(!grid)return;
  grid.innerHTML=Object.entries(OPPONENT_PRESETS).map(([id,p])=>{const v=OPPONENT_VISUALS[id];return `<button type="button" class="opponent-pick ${$("opponent")?.value===id?"active":""}" data-opponent-pick="${id}"><span class="mini-avatar" style="background:${v.color}"><img src="${v.portrait}" alt="" loading="lazy"></span><span><b>${v.name}</b><small>${p.style} · ${v.rank}/10</small></span></button>`;}).join("");
}
function updateOpponentInfo(){
  const id=$("opponent")?.value || "krzysztof";
  const profile=OPPONENT_PRESETS[id] || OPPONENT_PRESETS.krzysztof;
  const visual=OPPONENT_VISUALS[id] || OPPONENT_VISUALS.krzysztof;
  const info=$("opponentInfo"), avatar=$("opponentAvatar"), name=$("opponentName"), rank=$("opponentRank");
  if(info) info.textContent=`${profile.style} — ${profile.about}`;
  if(avatar){avatar.style.background=visual.color;avatar.innerHTML=`<img src="${visual.portrait}" alt="Portret ${visual.name}">`;}
  if(name) name.textContent=`${visual.name} · ${profile.style}`;
  if(rank) rank.textContent=`POZIOM ${visual.rank}/10`;
  const level=$("level"); if(level) level.value=String(profile.skill);
  renderOpponentCards();
}
$("opponentGrid")?.addEventListener("click",event=>{
  const id=event.target.closest("[data-opponent-pick]")?.dataset.opponentPick;
  if(!id || !OPPONENT_PRESETS[id])return;
  $("opponent").value=id; updateOpponentInfo(); configureEngine();
});
$("opponent")?.addEventListener("change",()=>{updateOpponentInfo();configureEngine();});
function setBoardView(view){
  if(chess.history().length>0 && !chess.isGameOver() && !gameRated){
    const select=$("boardViewSelect"); if(select) select.value=boardView;
    const note=$("boardViewStatus"); if(note) note.textContent="Zakończ lub zresetuj bieżącą partię, aby zmienić widok planszy.";
    return;
  }
  boardView=view==="2d"?"2d":"3d";
  localStorage.setItem("chessMasterBoardView_v1",JSON.stringify(boardView));
  const select=$("boardViewSelect"); if(select) select.value=boardView;
  const note=$("boardViewStatus"); if(note) note.textContent=`Zapisano widok ${boardView.toUpperCase()}.`;
  render();
  if(board3D && boardView === "3d") requestAnimationFrame(() => { board3D?.resize(); requestAnimationFrame(() => board3D?.resize()); });
}
function setupBoardView(){
  const select=$("boardViewSelect");
  if(select){select.value=boardView;select.addEventListener("change",()=>setBoardView(select.value));}
}

function setupTactics(){
  const puzzles=[
    {title:"Mat hetmanem",fen:"r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 3 3",san:"Qxf7#",
     hint:"Hetman może zbić pionka f7. Zwróć uwagę na przekątną gońca c4."},
    {title:"Mat hetmanem przy królu",fen:"7k/8/5KQ1/8/8/8/8/8 w - - 0 1",san:"Qg7#",
     hint:"Król białych wspiera hetmana. Znajdź pole, z którego hetman da mata."},
    {title:"Mat na siódmej linii",fen:"7k/5K2/8/6Q1/8/8/8/8 w - - 0 1",san:"Qg7#",
     hint:"Wykorzystaj osłonę własnego króla. Hetman może wejść na siódmą linię."},
    {title:"Mat przy krawędzi",fen:"k7/2K5/8/1Q6/8/8/8/8 w - - 0 1",san:"Qb7#",
     hint:"Czarny król jest przy krawędzi. Znajdź pole, na którym hetman będzie chroniony przez króla."},
    {title:"Widełki skoczkiem",fen:"4k1q1/8/8/3N4/8/8/8/4K3 w - - 0 1",san:"Nf6+",
     goal:"fork",hint:"Skoczek może jednocześnie zaatakować króla i hetmana. Szukaj ruchu z szachem, który atakuje też hetmana na g8."},
    {title:"Związanie skoczka",fen:"4k3/8/2n5/8/B7/8/8/4K3 w - - 0 1",san:"Bb5",
     goal:"pin",hint:"Ustaw gońca na przekątnej prowadzącej do czarnego króla. Skoczek nie będzie mógł odejść bez odsłonięcia króla."},
    {title:"Atak z odsłony",fen:"4k3/4q3/8/8/8/8/4B3/4R1K1 w - - 0 1",san:"Bf3",
     goal:"discovered",hint:"Przesuń gońca, który zasłania wieżę. Odsłonisz atak wieży na czarnego hetmana na e7."}
  ];
  let index=0,game=null,selectedSquare=null,solved=false,hintSquares=[],hintLevel=0;
  const TACTICS_PROGRESS_KEY="chessMasterTactics_v1";
  let solvedIds=[];
  try{
    const stored=JSON.parse(localStorage.getItem(TACTICS_PROGRESS_KEY)||"[]");
    if(Array.isArray(stored)) solvedIds=[...new Set(stored.filter(value=>Number.isInteger(value)&&value>=0&&value<puzzles.length))];
  }catch{solvedIds=[];}
  const board=$("tacticsBoard"),feedback=$("tacticsFeedback"),files="abcdefgh";
  function load(){
    const puzzle=puzzles[index];game=new Chess(puzzle.fen);selectedSquare=null;solved=solvedIds.includes(index);hintSquares=[];hintLevel=0;
    const state=solved?"To zadanie masz już zaliczone. Możesz przećwiczyć je ponownie.":puzzle.hint;
    feedback.textContent=`${puzzle.title} · Zadanie ${index+1}/${puzzles.length} · Rozwiązane: ${solvedIds.length}/${puzzles.length}. ${state}`;
    draw();
  }
  function nextUnsolved(){
    const next=puzzles.findIndex((_,offset)=>!solvedIds.includes((index+1+offset)%puzzles.length));
    index=next<0?(index+1)%puzzles.length:(index+1+next)%puzzles.length;
    load();
  }
  function draw(){
    if(!game||!board)return;
    board.innerHTML="";
    for(let rank=8;rank>=1;rank--)for(let file=0;file<8;file++){
      const sq=files[file]+rank,piece=game.get(sq),cell=document.createElement("button");
      cell.type="button";cell.className="lesson-square";
      if((file+rank)%2===0)cell.classList.add("dark-square");
      if(selectedSquare===sq)cell.classList.add("guide");
      if(hintSquares.includes(sq))cell.classList.add("guide");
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
      const puzzle=puzzles[index];
      const isSolved = puzzle.goal === "fork"
        ? move.san===puzzle.san && game.isCheck() && game.get("f6")?.type==="n" && game.get("f6")?.color==="w" && game.get("g8")?.type==="q" && game.get("g8")?.color==="b"
        : puzzle.goal === "pin"
          ? move.san===puzzle.san && game.get("b5")?.type==="b" && game.get("b5")?.color==="w" && game.get("c6")?.type==="n" && game.get("c6")?.color==="b" && game.get("e8")?.type==="k" && game.get("e8")?.color==="b"
          : puzzle.goal === "discovered"
            ? move.san===puzzle.san && game.get("f3")?.type==="b" && game.get("f3")?.color==="w" && game.get("e1")?.type==="r" && game.get("e7")?.type==="q" && game.get("e7")?.color==="b" && ["e2","e3","e4","e5","e6"].every(square=>!game.get(square))
            : game.isCheckmate() && move.san===puzzle.san;
      if(isSolved){
        solved=true;
        if(!solvedIds.includes(index)){
          solvedIds.push(index);solvedIds.sort((a,b)=>a-b);
          localStorage.setItem(TACTICS_PROGRESS_KEY,JSON.stringify(solvedIds));
          progressRewardTask("tactic");
        }
        draw();feedback.textContent=`Brawo! ${{fork:"Prawidłowe widełki — skoczek szachuje króla i atakuje hetmana.",pin:"Prawidłowe związanie — skoczek jest przypięty do króla.",discovered:"Prawidłowy atak z odsłony — wieża atakuje hetmana.",mate:"Prawidłowy mat."}[puzzle.goal||"mate"]} Rozwiązano ${solvedIds.length}/${puzzles.length} zadań.${solvedIds.length===puzzles.length?" Wszystkie zadania zaliczone — możesz ćwiczyć ponownie.":" Przejdź do następnego nierozwiązanego zadania."}`;return;
      }
      game.undo();feedback.textContent=({fork:"Ten ruch nie tworzy wymaganych widełek na króla i hetmana. Spróbuj ponownie.",pin:"Ten ruch nie tworzy związania figury z królem. Spróbuj ponownie.",discovered:"Ten ruch nie odsłania ataku wieży na hetmana. Spróbuj ponownie."}[puzzle.goal]||"Ten ruch nie daje wymaganego mata. Spróbuj ponownie.");
    }catch{
      selectedSquare=null;feedback.textContent="Nieprawidłowy ruch. Wybierz legalne pole docelowe.";
    }
    draw();
  }
  $("newTactic")?.addEventListener("click",nextUnsolved);
  $("hintTactic")?.addEventListener("click",()=>{
    if(!game||solved)return;
    const solution=game.moves({verbose:true}).find(move=>move.san===puzzles[index].san);
    if(!solution){feedback.textContent="Nie można teraz wyświetlić podpowiedzi dla tej pozycji.";return;}
    hintLevel=Math.min(2,hintLevel+1);
    if(hintLevel===1){
      hintSquares=[solution.from];
      feedback.textContent=`Podpowiedź 1/2: użyj figury stojącej na polu ${solution.from}. Spróbuj samodzielnie znaleźć pole docelowe.`;
    }else{
      hintSquares=[solution.from,solution.to];
      feedback.textContent=`Podpowiedź 2/2: przesuń figurę z ${solution.from} na ${solution.to}. Wykonaj ruch samodzielnie.`;
    }
    draw();
  });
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
    pawn:{name:"Pion",piece:"p",from:"d2",desc:"Pion idzie do przodu, a bije po przekątnej. Z pozycji początkowej może ruszyć o dwa pola."},
    castle:{name:"Roszada",fen:"r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1",from:"e1",desc:"Roszada krótka: wybierz białego króla na e1 i przesuń go na g1. Wieża automatycznie przeskoczy na f1. Roszada jest dozwolona, jeśli król i wieża wcześniej się nie ruszali, pola są wolne, a król nie przechodzi przez szach."},
    enpassant:{name:"Bicie w przelocie",fen:"4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1",from:"e5",desc:"Białe mogą zbić pionka czarnych w przelocie. Wybierz pionka e5 i przesuń go na d6. To prawo istnieje tylko bezpośrednio po ruchu przeciwnika o dwa pola."},
    promotion:{name:"Promocja pionka",fen:"4k3/P7/8/8/8/8/8/4K3 w - - 0 1",from:"a7",desc:"Doprowadź pionka z a7 na a8. Pionek osiągający ostatnią linię musi zostać zamieniony w hetmana, wieżę, gońca lub skoczka. W tym ćwiczeniu wybieramy hetmana."}
  };
  let exercise=null, chosen=null, completed=false;
  const boardEl=$("lessonBoard");
  const files="abcdefgh";
  const squareName=(index)=>files[index%8]+(8-Math.floor(index/8));
  const indexOf=(sq)=>((8-Number(sq[1]))*8)+files.indexOf(sq[0]);
  const fenFor=(item)=>{
    if(item.fen) return item.fen;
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
        coachMoveComment(played,"w");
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
  if (worker && engineReady) cancelEngineSearch();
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
function exportCurrentPGN() {
  if (!chess.history().length) {
    $("analysisOutput").textContent = "Nie ma jeszcze ruchów do wyeksportowania.";
    return;
  }
  try {
    const pgn = chess.pgn({ maxWidth: 80, newline: "\n" });
    const blob = new Blob([pgn + "\n"], { type: "application/x-chess-pgn;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `chess-master-${new Date().toISOString().slice(0, 10)}.pgn`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    $("analysisOutput").textContent = "Partia została przygotowana do pobrania w formacie PGN.";
  } catch (error) {
    console.error("Eksport PGN nie powiódł się:", error);
    $("analysisOutput").textContent = "Nie udało się wyeksportować partii PGN.";
  }
}

function analyzeGame() {
  if (!worker || !engineReady || waiting || !positionTimeline.length || positionTimeline.length < 2) {
    $("analysisOutput").textContent = "Najpierw rozegraj kilka ruchów i poczekaj, aż silnik będzie gotowy.";
    return;
  }
  waiting = true;
  engineMode = "analysis";
  analysisQueue = positionTimeline.map((item, index) => ({ ...item, ply: index }));
  analysisResults = [];
  currentAnalysis = null;
  $("analysisOutput").textContent = `Rozpoczynam analizę ${analysisQueue.length} pozycji…`;
  runNextAnalysisPosition();
}
function formatAnalysisPV(fen, pv) {
  if (!fen || !pv) return "";
  try {
    const line = new Chess(fen);
    const sanMoves = [];
    for (const uci of pv.trim().split(/\s+/).slice(0, 8)) {
      if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) break;
      const move = line.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || "q" });
      if (!move) break;
      sanMoves.push(move.san);
    }
    return sanMoves.join(" ");
  } catch (error) {
    console.debug("Nie udało się przeliczyć wariantu na zapis SAN:", error);
    return pv;
  }
}
function runNextAnalysisPosition() {
  if (!analysisQueue.length) {
    waiting = false;
    engineMode = "play";
    // Analiza wymusza maksymalny poziom Stockfisha. Po jej zakończeniu
    // przywracamy siłę wybranego przeciwnika, aby nie zmieniać trudności partii.
    configureEngine();
    const counts = { "Poważny błąd": 0, "Błąd": 0, "Niedokładność": 0, "Dobry ruch": 0 };
    const lines = analysisResults.map((item, index) => {
      let verdict = index === 0 ? "Pozycja startowa" : "Brak oceny";
      const previous = analysisResults[index - 1];
      if (index > 0 && Number.isFinite(item.numericScore) && Number.isFinite(previous?.numericScore)) {
        // Oceniany ruch wykonała strona będąca na ruchu w poprzedniej pozycji.
        const mover = positionTimeline[index - 1]?.fen?.split(" ")[1] || "w";
        const loss = mover === "w" ? previous.numericScore - item.numericScore : item.numericScore - previous.numericScore;
        verdict = loss > 1.5 ? "Poważny błąd" : loss > 0.8 ? "Błąd" : loss > 0.3 ? "Niedokładność" : "Dobry ruch";
        counts[verdict]++;
      }
      const moveLabel = index === 0 ? verdict : `${Math.ceil(index / 2)}${index % 2 ? "." : "..."} ${item.san || "Ruch"}`;
      const readablePV = formatAnalysisPV(item.fen, item.pv);
      const bestMove = readablePV ? readablePV.split(/\s+/)[0] : "";
      const movePlayed = index > 0 ? (item.san || "Ruch") : "";
      const comparison = index > 0 && bestMove
        ? `\n   Zagrano: ${movePlayed} · Rekomendacja silnika: ${bestMove}`
        : "";
      return `${moveLabel} · ${verdict}${item.score !== "—" ? ` · ocena ${item.score}` : ""}${comparison}${readablePV ? `\n   Wariant: ${readablePV}` : ""}`;
    });
    const totalMoves = Math.max(0, analysisResults.length - 1);
    const classified = Object.values(counts).reduce((sum, value) => sum + value, 0);
    const accuracy = classified ? Math.round((counts["Dobry ruch"] + counts["Niedokładność"] * 0.5) / classified * 100) : 0;
    const summary = `Podsumowanie: ${totalMoves} półruchów · ${counts["Dobry ruch"]} dobrych · ${counts["Niedokładność"]} niedokładnych · ${counts["Błąd"]} błędów · ${counts["Poważny błąd"]} poważnych błędów.\nOrientacyjna jakość decyzji: ${accuracy}% (uproszczony wskaźnik, nie oficjalna dokładność Chess.com/Lichess).`;
    $("analysisOutput").textContent = `Analiza zakończona: ${analysisResults.length} pozycji (głębokość ${ANALYSIS_DEPTH}).\n${summary}\n\n` + lines.join("\n");
    return;
  }
  const item = analysisQueue.shift();
  currentAnalysis = { ply: item.ply, san: item.san, fen: item.fen, side: item.fen.split(" ")[1] || "w", depth: 0, numericScore: null, score: "—", pv: "" };
  $("analysisOutput").textContent = `Analizuję pozycję ${analysisResults.length + 1}/${analysisResults.length + analysisQueue.length + 1}…`;
  worker.postMessage("setoption name Skill Level value 20");
  worker.postMessage("setoption name MultiPV value 1");
  startEngineSearch("analysis", item.fen, `go depth ${ANALYSIS_DEPTH}`);
}

function showHint() {
  if (!engineReady || waiting || chess.isGameOver() || gameRated) return;
  $("thinking").textContent = "Szukam najlepszej podpowiedzi…";
  worker.postMessage("setoption name MultiPV value 1");
  startEngineSearch("hint", chess.fen(), "go depth 14");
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
function exportAllHistory() {
  const items = getHistory();
  const games = items.map(item => String(item.pgn || "").trim()).filter(Boolean);
  if (!games.length) { $("backupStatus").textContent = "Archiwum nie zawiera partii z zapisem PGN."; return; }
  download("chess-master-archiwum.pgn", games.join("\n\n") + "\n");
  $("backupStatus").textContent = `Przygotowano eksport ${games.length} partii.`;
}
function clearHistory() {
  if (!confirm("Czy na pewno usunąć historię partii? ELO i osiągnięcia pozostaną bez zmian.")) return;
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
    schema: 3, appVersion: "5.0", exportedAt: new Date().toISOString(), rating: ratingData, history: getHistory(),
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
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  $("backupStatus").textContent = `Kopia v${payload.schema} przygotowana · ${payload.history.length} partii.`;
}
async function importBackup(file) {
  if (!file) return;
  const keys = [STORE, HISTORY, APPEARANCE, "chessMasterBoardView_v1", SETTINGS_KEY, SAVED_POSITIONS_KEY, REWARD_KEY, "chessMasterTactics_v1", ACTIVE_GAME_KEY];
  const previous = Object.fromEntries(keys.map(key => [key, localStorage.getItem(key)]));
  try {
    if (file.size > 10 * 1024 * 1024) throw new Error("Plik kopii jest za duży (limit 10 MB).");
    const data = JSON.parse(await file.text());
    if (!data || ![1, 2, 3].includes(data.schema) || !data.rating || typeof data.rating !== "object" || !Array.isArray(data.history)) throw new Error("Nieprawidłowy format kopii.");
    if (data.history.length > 200 || data.history.some(item => !item || typeof item !== "object" || (item.pgn != null && (typeof item.pgn !== "string" || item.pgn.length > 50000)))) throw new Error("Historia partii w kopii ma nieprawidłowy format.");
    const r = data.rating;
    for (const key of ["rating", "games", "wins", "draws", "losses"]) {
      const value = Number(r[key]);
      if (!Number.isFinite(value) || value < 0 || value > 10000000) throw new Error("Kopia zawiera nieprawidłowe statystyki.");
    }
    if (Number(r.wins) + Number(r.draws) + Number(r.losses) > Number(r.games)) throw new Error("Statystyki wyników nie zgadzają się z liczbą partii.");
    if (r.log != null && (!Array.isArray(r.log) || r.log.length > 500)) throw new Error("Dziennik ELO w kopii jest nieprawidłowy.");
    if (data.boardView != null && !["2d", "3d"].includes(data.boardView)) throw new Error("Nieprawidłowy tryb planszy w kopii.");
    if (data.appearance != null) {
      const a = data.appearance;
      if (typeof a !== "object" || !["marble", "wood", "obsidian", "glass", "tournament", "neon"].includes(a.board) || !["staunton", "modern", "luxury", "fantasy"].includes(a.pieces) || !["free", "fixed"].includes(a.camera)) throw new Error("Ustawienia wyglądu w kopii są nieprawidłowe.");
    }
    if (data.settings != null && (typeof data.settings !== "object" || typeof data.settings.sound !== "boolean" || typeof data.settings.animations !== "boolean" || !Number.isFinite(Number(data.settings.volume)) || Number(data.settings.volume) < 0 || Number(data.settings.volume) > 100)) throw new Error("Ustawienia dźwięku w kopii są nieprawidłowe.");
    if (data.savedPositions != null) {
      if (!Array.isArray(data.savedPositions) || data.savedPositions.length > 30 || data.savedPositions.some(item => !item || typeof item.fen !== "string" || item.fen.length > 200)) throw new Error("Zapisane pozycje w kopii są nieprawidłowe.");
      for (const item of data.savedPositions) { const position = new Chess(); position.load(item.fen); }
    }
    if (data.tactics != null && (!Array.isArray(data.tactics) || data.tactics.length > 500 || data.tactics.some(n => !Number.isInteger(n) || n < 0 || n > 10000))) throw new Error("Postęp zadań w kopii jest nieprawidłowy.");
    if (data.rewards != null) {
      const rewardData = data.rewards;
      if (typeof rewardData !== "object" || !Number.isFinite(Number(rewardData.coins)) || Number(rewardData.coins) < 0 || Number(rewardData.coins) > 10000000 || !Number.isFinite(Number(rewardData.xp)) || Number(rewardData.xp) < 0 || Number(rewardData.xp) > 10000000 || !Array.isArray(rewardData.owned) || !Array.isArray(rewardData.claimed) || rewardData.owned.length > 200 || rewardData.claimed.length > 50 || [...rewardData.owned, ...rewardData.claimed].some(value => typeof value !== "string" || value.length > 80)) throw new Error("Dane nagród w kopii są nieprawidłowe.");
      if (rewardData.progress != null && (typeof rewardData.progress !== "object" || ["moves", "games", "tactics"].some(key => rewardData.progress[key] != null && (!Number.isFinite(Number(rewardData.progress[key])) || Number(rewardData.progress[key]) < 0 || Number(rewardData.progress[key]) > 100000)))) throw new Error("Postęp wyzwań w kopii jest nieprawidłowy.");
    }
    if (data.activeGame != null) {
      if (typeof data.activeGame !== "object" || typeof data.activeGame.fen !== "string" || !Array.isArray(data.activeGame.timeline) || data.activeGame.timeline.length < 1 || data.activeGame.timeline.length > 300) throw new Error("Zapis bieżącej partii jest nieprawidłowy.");
      const checkPosition = new Chess(); checkPosition.load(data.activeGame.fen);
      for (const item of data.activeGame.timeline) {
        if (!item || typeof item.fen !== "string" || item.fen.length > 200) throw new Error("Historia bieżącej partii jest nieprawidłowa.");
        const timelinePosition = new Chess(); timelinePosition.load(item.fen);
      }
      if (data.activeGame.timeline[data.activeGame.timeline.length - 1].fen !== data.activeGame.fen) throw new Error("Pozycja końcowa nie zgadza się z zapisem bieżącej partii.");
    }
    if (!confirm("Przywrócić kopię? Zastąpi ona obecne ELO, historię i ustawienia.")) return;
    try {
      ratingData = { rating:1200, peakRating:1200, games:0, wins:0, draws:0, losses:0, currentWinStreak:0, bestWinStreak:0, log:[], ...r };
      ratingData.log = Array.isArray(r.log) ? r.log.slice(0, 500) : [];
      localStorage.setItem(STORE, JSON.stringify(ratingData));
      localStorage.setItem(HISTORY, JSON.stringify(data.history.slice(0, 200)));
      if (data.appearance) localStorage.setItem(APPEARANCE, JSON.stringify(data.appearance));
      if (data.boardView) localStorage.setItem("chessMasterBoardView_v1", JSON.stringify(data.boardView));
      if (data.settings) localStorage.setItem(SETTINGS_KEY, JSON.stringify(data.settings));
      if (Array.isArray(data.savedPositions)) localStorage.setItem(SAVED_POSITIONS_KEY, JSON.stringify(data.savedPositions));
      if (data.rewards && typeof data.rewards === "object") localStorage.setItem(REWARD_KEY, JSON.stringify(data.rewards));
      if (Array.isArray(data.tactics)) localStorage.setItem("chessMasterTactics_v1", JSON.stringify(data.tactics));
      if (data.activeGame && typeof data.activeGame === "object") localStorage.setItem(ACTIVE_GAME_KEY, JSON.stringify(data.activeGame));
    } catch (writeError) {
      for (const key of keys) { if (previous[key] == null) localStorage.removeItem(key); else localStorage.setItem(key, previous[key]); }
      throw new Error("Nie udało się zapisać kopii. Poprzednie dane zostały przywrócone.");
    }
    appearance = safeAppearance(); boardView = safeGet("chessMasterBoardView_v1", "3d");
    gameSettings = loadGameSettings(); rewards = rewardState();
    renderRating(); renderHistory(); renderSavedPositions(); renderRewards(); setupGameSettings(); render();
    $("backupStatus").textContent = "Kopia przywrócona. Odśwież aplikację, aby zastosować wszystkie ustawienia.";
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
  if (worker && engineReady) cancelEngineSearch();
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
  const destinations = ["home", "play", "progress", "about", "shop", "analysis", "settings", "online"];
  const settingsScreen = $("settings"), shopScreen = $("shop");
  const settingsPanel = $("settingsPanel");
  const enginePanel = $("engineState")?.closest(".panel");
  const rewardsPanel = $("rewardsPanel");
  const appearancePanel = $("appearancePanel");
  if (appearancePanel && settingsScreen && appearancePanel.parentElement !== settingsScreen) settingsScreen.append(appearancePanel);
  if (settingsPanel && settingsScreen && settingsPanel.parentElement !== settingsScreen) settingsScreen.append(settingsPanel);
  if (enginePanel && settingsScreen && enginePanel.parentElement !== settingsScreen) settingsScreen.append(enginePanel);
  if (rewardsPanel && shopScreen && rewardsPanel.parentElement !== shopScreen) shopScreen.append(rewardsPanel);
  function show(tab) {
    if (!destinations.includes(tab)) tab = "home";
    destinations.forEach(id => $(id)?.classList.toggle("hidden", id !== tab));
    document.querySelectorAll("[data-tab]").forEach(item => {
      const active = item.dataset.tab === tab;
      item.classList.toggle("active", active);
      item.setAttribute("aria-pressed", active ? "true" : "false");
    });
    if (tab === "play") requestAnimationFrame(() => { window.dispatchEvent(new Event("resize")); board3D?.resize(); });
    if (tab === "home") {
      const r = Number($("rating")?.textContent || 1200), g = Number($("played")?.textContent || 0), w = Number($("winRate")?.textContent?.replace("%", "") || 0);
      if($("homeRating")) $("homeRating").textContent = r;
      if($("homePlayed")) $("homePlayed").textContent = g;
      if($("homeWinRate")) $("homeWinRate").textContent = w + "%";
    }
    if(tab === "shop"){
      if($("shopCoins")) $("shopCoins").textContent=rewards.coins;
      if($("shopXP")) $("shopXP").textContent=rewards.xp;
      if($("shopOwned")) $("shopOwned").textContent=rewards.owned.length;
      renderRewards();
    }
    window.scrollTo({top:0,behavior:"instant"});
  }
  document.querySelectorAll("[data-tab]").forEach(button => button.addEventListener("click", () => show(button.dataset.tab)));
  updateOpponentInfo();
  show("home");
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
  {id:"victory_spark",name:"Efekt zwycięstwa: iskry",cost:160,desc:"Ekskluzywny efekt po wygranej"},
  {id:"title_grandmaster",name:"Tytuł: Pretendent",cost:220,desc:"Kolekcjonerski tytuł profilu"},
  {id:"frame_obsidian",name:"Ramka: Obsydian",cost:260,desc:"Ciemna ramka profilu"},
  {id:"victory_crown",name:"Efekt zwycięstwa: korona",cost:320,desc:"Złoty motyw zwycięstwa"},
  {id:"interface_royal",name:"Motyw interfejsu: Królewski",cost:400,desc:"Ekskluzywny akcent kolorystyczny"},
  {id:"piece_set_royal",name:"Zestaw figur: Królewski",cost:480,desc:"Ekskluzywna nagroda kolekcjonerska"},
  {id:"avatar_set_classic",name:"Kolekcja portretów: Klasyczna",cost:180,desc:"Dodatkowe portrety do profilu"},
  {id:"frame_silver",name:"Ramka: Srebro",cost:140,desc:"Elegancka srebrna ramka profilu"},
  {id:"title_strategist",name:"Tytuł: Strateg",cost:200,desc:"Tytuł kolekcjonerski"},
  {id:"board_wood_unlock",name:"Plansza: Szlachetne drewno",cost:240,desc:"Klasyczny motyw planszy"},
  {id:"victory_glow",name:"Efekt zwycięstwa: blask",cost:280,desc:"Złoty efekt po wygranej"},
  {id:"avatar_set_elite",name:"Kolekcja portretów: Elita",cost:360,desc:"Ekskluzywne portrety profilu"}
];
// CHESS MASTER v6.0 — local profile and character coach
const PLAYER_PROFILE_KEY="chessMasterPlayerProfile_v1", COACH_SETTINGS_KEY="chessMasterCoach_v1";
const AVATAR_FILES={jack:"jack.svg",beata:"beata.svg",norbert:"norbert.svg",grazyna:"grazyna.svg",andrzej:"andrzej.svg",barbara:"barbara.svg",marek:"marek.svg",aleksandra:"aleksandra.svg",krzysztof:"krzysztof.svg",grandmaster:"grandmaster.svg"};
function readPlayerProfile(){try{return {name:"Gracz",avatar:"jack",frame:"default",title:"",...JSON.parse(localStorage.getItem(PLAYER_PROFILE_KEY)||"{}")};}catch{return {name:"Gracz",avatar:"jack",frame:"default",title:""};}}
let playerProfile=readPlayerProfile();
function renderPlayerProfile(){const img=`./portraits/${AVATAR_FILES[playerProfile.avatar]||AVATAR_FILES.jack}`;const preview=$("playerAvatarPreview");if(preview){preview.innerHTML=`<img src="${img}" alt="Awatar gracza">`;preview.style.border=playerProfile.frame==="frame_gold"?"3px solid #e2bd72":playerProfile.frame==="frame_obsidian"?"3px solid #6f7d8c":"1px solid #806b49";}if($("playerDisplayName"))$("playerDisplayName").textContent=playerProfile.name||"Gracz";if($("playerTitleDisplay"))$("playerTitleDisplay").textContent=playerProfile.title==="title_tactician"?"Taktyk":playerProfile.title==="title_grandmaster"?"Pretendent":"Gracz CHESS MASTER";}
function openProfileEditor(open=true){$("profileEditor")?.classList.toggle("hidden",!open);if(open){$("profileName").value=playerProfile.name;$("profileAvatar").value=playerProfile.avatar;$("profileFrame").value=playerProfile.frame;$("profileTitle").value=playerProfile.title;}}
$("editProfileButton")?.addEventListener("click",()=>openProfileEditor(true));$("cancelProfileButton")?.addEventListener("click",()=>openProfileEditor(false));
$("saveProfileButton")?.addEventListener("click",()=>{const frame=$("profileFrame").value,title=$("profileTitle").value;if(frame!=="default"&&!rewards.owned.includes(frame)){ $("profileStatus").textContent="Najpierw odblokuj tę ramkę w sklepie.";return;}if(title&&!rewards.owned.includes(title)){ $("profileStatus").textContent="Najpierw odblokuj ten tytuł w sklepie.";return;}playerProfile={name:$("profileName").value.trim().slice(0,20)||"Gracz",avatar:$("profileAvatar").value,frame,title};localStorage.setItem(PLAYER_PROFILE_KEY,JSON.stringify(playerProfile));renderPlayerProfile();openProfileEditor(false);$("profileStatus").textContent="Profil zapisany na tym urządzeniu.";});
renderPlayerProfile();
let coachSettings={enabled:true,during:true,after:true,rate:1,...(()=>{try{return JSON.parse(localStorage.getItem(COACH_SETTINGS_KEY)||"{}");}catch{return {};}})()};
function saveCoachSettings(){coachSettings={enabled:$("coachEnabled").checked,during:$("coachDuring").checked,after:$("coachAfter").checked,rate:Number($("coachRate").value)/10};localStorage.setItem(COACH_SETTINGS_KEY,JSON.stringify(coachSettings));}
function coachSpeak(message,force=false){if(!coachSettings.enabled||(!force&&!coachSettings.during)||!message||!("speechSynthesis" in window))return;try{speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(message);u.lang="pl-PL";u.rate=coachSettings.rate||1;u.pitch=.92;u.volume=.9;speechSynthesis.speak(u);}catch(e){console.debug("Głos trenera niedostępny",e);}}
function coachMoveComment(move,color){
  if(!coachSettings.during)return;
  const san=move.san||"", mover=color||"w";
  let msg="",fen=chess.fen(),turn=chess.turn();
  const board=chess.board();
  const material={p:1,n:3,b:3,r:5,q:9};
  const counts={w:0,b:0};
  for(const row of board)for(const piece of row)if(piece&&piece.type!=="k")counts[piece.color]+=material[piece.type]||0;
  const materialDiff=counts.w-counts.b;
  const threats=chess.isCheck();
  const history=chess.history();
  if(san.includes("#")) msg="Świetnie! To mat. Zwróć uwagę, jak współpracowały twoje figury, aby ograniczyć królowi pola ucieczki.";
  else if(san.includes("+")) msg="Szach! Najpierw sprawdź wszystkie odpowiedzi przeciwnika: odejście królem, zasłonę i możliwe zbicie figury szachującej.";
  else if(move.captured) msg=`Bicie ${move.captured}. Po każdej wymianie policz materiał i sprawdź, czy twoja figura po zbiciu nie zostaje bez obrony.`;
  else if(move.flags?.includes("k")||move.flags?.includes("q")) msg="Roszada poprawia bezpieczeństwo króla i aktywizuje wieżę. Teraz pomyśl o połączeniu wież.";
  else if(move.piece==="n"||move.piece==="b") msg="Rozwijasz figurę. Dobra zasada: wyprowadzaj lekkie figury na aktywne pola, zanim zaczniesz wielokrotnie ruszać tym samym pionem.";
  else if(["e4","d4","e5","d5"].includes(san)) msg="Walczysz o centrum. Kontrola centralnych pól daje twoim figurom więcej możliwości.";
  else if(history.length<12) msg="Jesteśmy w debiucie. Rozwijaj figury, walcz o centrum i nie wyprowadzaj hetmana zbyt wcześnie bez konkretnego powodu.";
  else if(materialDiff>2) msg="Masz przewagę materialną. Wymieniaj aktywne figury przeciwnika, ale nie pozwól mu stworzyć groźnego ataku na króla.";
  else if(materialDiff< -2) msg="Jesteś w gorszej sytuacji materialnej. Szukaj aktywności, szachów, gróźb i możliwości odzyskania materiału — nie wymieniaj figur automatycznie.";
  else if(threats) msg="Król jest szachowany. To pozycja krytyczna: znajdź legalną odpowiedź i nie wykonuj ruchu, który ignoruje szacha.";
  else msg="Zanim zatwierdzisz kolejny ruch, zadaj sobie trzy pytania: co grozi przeciwnik, czy moja figura jest atakowana i jaki jest mój najlepszy plan?";
  const panel=$("coachStatus");if(panel)panel.textContent=msg;
  coachSpeak(msg);
}
function coachGameSummary(){
  if(!coachSettings.enabled||!coachSettings.after)return;
  let msg;
  if(chess.isCheckmate())msg=chess.turn()==="w"?"Partia zakończona matem. Czarne wygrały. W analizie sprawdź, w którym momencie król stracił bezpieczne pola.":"Gratulacje! Znalazłeś mata. Warto zapamiętać motyw i sprawdzić, czy prowadziły do niego wymuszone ruchy.";
  else if(chess.isDraw())msg="Partia zakończyła się remisem. Sprawdź w analizie, czy można było uniknąć powtórzenia pozycji albo wykorzystać przewagę.";
  else msg="Partia zakończona. Otwórz analizę Stockfisha. Zwróć szczególną uwagę na pierwszy poważny błąd, zmianę oceny i najlepszy wariant.";
  const panel=$("coachStatus");if(panel)panel.textContent=msg;
  coachSpeak(msg,true);
}
function setupCoachSettings(){for(const [id,key] of [["coachEnabled","enabled"],["coachDuring","during"],["coachAfter","after"],["coachRate","rate"]]){const el=$(id);if(!el)continue;el.checked=key==="rate"?undefined:!!coachSettings[key];if(key==="rate")el.value=String(Math.round((coachSettings.rate||1)*10));el.addEventListener("change",saveCoachSettings);el.addEventListener("input",saveCoachSettings);}$("coachTest")?.addEventListener("click",()=>{coachSpeak("Witaj w Chess Master. Jestem Arkadiusz, twoim trenerem szachowym. Pomogę ci analizować pozycje i rozwijać umiejętności.",true);$("coachStatus").textContent="Odtwarzam próbkę głosu.";});}
setupCoachSettings();
$("coachAnalyzeNow")?.addEventListener("click",coachAnalyzeCurrentPosition);

function rewardState(){
  const now=new Date();const today=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,"0")}-${String(now.getDate()).padStart(2,"0")}`;
  let state=safeGet(REWARD_KEY,null);
  if(!state||typeof state!=="object") state={coins:0,xp:0,owned:[],claimed:[],date:today,progress:{moves:0,games:0}};
  if(state.date!==today){state.date=today;state.progress={moves:0,games:0,tactics:0};state.claimed=[];}
  state.coins=Number(state.coins)||0;state.xp=Number(state.xp)||0;
  if(!Array.isArray(state.owned))state.owned=[];
  if(!Array.isArray(state.claimed))state.claimed=[];
  if(!state.progress || typeof state.progress!=="object")state.progress={moves:0,games:0};
  state.progress.moves=Math.max(0,Number(state.progress.moves)||0);
  state.progress.games=Math.max(0,Number(state.progress.games)||0);
  state.progress.tactics=Math.max(0,Number(state.progress.tactics)||0);
  return state;
}
let rewards=rewardState();
function saveRewards(){localStorage.setItem(REWARD_KEY,JSON.stringify(rewards));renderRewards();}
function renderRewards(){
  const tasks=$("dailyTasks"),shop=$("chessShop"),shopPage=$("shopCatalog");if(!tasks||!shop)return;
  const defs=[
    {id:"moves",name:"Wykonaj 5 ruchów",goal:5,progress:rewards.progress.moves,reward:25,xp:40},
    {id:"games",name:"Zakończ 1 partię",goal:1,progress:rewards.progress.games,reward:40,xp:60},
    {id:"tactics",name:"Rozwiąż 1 zadanie taktyczne",goal:1,progress:rewards.progress.tactics,reward:30,xp:50}
  ];
  tasks.innerHTML=defs.map(t=>{const done=rewards.claimed.includes(t.id);return `<div class="feature"><div><strong>${t.name}</strong><p>${Math.min(t.progress,t.goal)}/${t.goal} · nagroda ${t.reward} monet i ${t.xp} XP</p></div><button type="button" data-claim="${t.id}" ${t.progress<t.goal||done?"disabled":""}>${done?"Odebrano":"Odbierz"}</button></div>`;}).join("");
  $("walletStatus").textContent=`Monety: ${rewards.coins} · XP: ${rewards.xp} · Zdobyte przedmioty: ${rewards.owned.length}`;
  const equipped=safeGet("chessMasterEquipped_v1",{});
  const shopMarkup=SHOP_ITEMS.map(item=>{const owned=rewards.owned.includes(item.id),active=equipped[item.category]===item.id;return `<div class="feature"><div><strong>${item.name}</strong><p>${item.desc} · ${item.cost} monet ${active?"· Wyposażono":""}</p></div><button type="button" data-${owned?"equip":"buy"}="${item.id}" ${owned?(active?"disabled":""):(rewards.coins<item.cost?"disabled":"")}>${active?"Aktywne":owned?"Wyposaż":`Kup · ${item.cost}`}</button></div>`;}).join("");
  shop.innerHTML=shopMarkup;
  if(shopPage) shopPage.innerHTML=`<div class="section-title">Dzisiejsze wyzwania</div>${tasks.innerHTML}<div class="section-title">Przedmioty do zdobycia</div>${shopMarkup}`;
  if($("shopCoins")) $("shopCoins").textContent=rewards.coins;
  if($("shopXP")) $("shopXP").textContent=rewards.xp;
  if($("shopOwned")) $("shopOwned").textContent=rewards.owned.length;
}
function progressRewardTask(kind){
  if(kind==="move")rewards.progress.moves=Math.min(5,(Number(rewards.progress.moves)||0)+1);
  if(kind==="game")rewards.progress.games=Math.min(1,(Number(rewards.progress.games)||0)+1);
  if(kind==="tactic")rewards.progress.tactics=Math.min(1,(Number(rewards.progress.tactics)||0)+1);
  saveRewards();
}
$("dailyTasks")?.addEventListener("click",event=>{
  const id=event.target.closest("[data-claim]")?.dataset.claim;if(!id||rewards.claimed.includes(id))return;
  const config={moves:{reward:25,xp:40,goal:5},games:{reward:40,xp:60,goal:1},tactics:{reward:30,xp:50,goal:1}}[id];
  if(!config)return;
  const {reward,xp,goal}=config;
  if((Number(rewards.progress[id])||0)<goal)return;
  rewards.claimed.push(id);rewards.coins+=reward;rewards.xp+=xp;saveRewards();
});
function handleShopAction(event){
  const buyId=event.target.closest("[data-buy]")?.dataset.buy;
  const equipId=event.target.closest("[data-equip]")?.dataset.equip;
  if(buyId){const item=SHOP_ITEMS.find(x=>x.id===buyId);if(!item||rewards.owned.includes(buyId)||rewards.coins<item.cost)return;rewards.coins-=item.cost;rewards.owned.push(buyId);saveRewards();return;}
  if(equipId){const item=SHOP_ITEMS.find(x=>x.id===equipId);if(!item||!rewards.owned.includes(equipId))return;const equipped=safeGet("chessMasterEquipped_v1",{});equipped[item.category]=item.id;localStorage.setItem("chessMasterEquipped_v1",JSON.stringify(equipped));saveRewards();}
}
$("chessShop")?.addEventListener("click",handleShopAction);
$("shopCatalog")?.addEventListener("click",event=>{
  const claimId=event.target.closest("[data-claim]")?.dataset.claim;
  if(claimId && !rewards.claimed.includes(claimId)){
    const config={moves:{reward:25,xp:40,goal:5},games:{reward:40,xp:60,goal:1},tactics:{reward:30,xp:50,goal:1}}[claimId];
    if(config&&(Number(rewards.progress[claimId])||0)>=config.goal){rewards.claimed.push(claimId);rewards.coins+=config.reward;rewards.xp+=config.xp;saveRewards();}
    return;
  }
  if(event.target.closest("[data-equip]")){handleShopAction(event);return;}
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
  $("exportPgnButton")?.addEventListener("click", exportCurrentPGN);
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
  $("exportAllHistory")?.addEventListener("click", exportAllHistory);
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
  
function setupPuzzleRush(){
  const puzzles=[
    {fen:"r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 3 3",san:"Qxf7#",hint:"Hetman może zbić pionka f7, a goniec c4 wspiera atak."},
    {fen:"7k/8/5KQ1/8/8/8/8/8 w - - 0 1",san:"Qg7#",hint:"Król białych wspiera hetmana. Szukaj mata na g7."},
    {fen:"7k/5K2/8/6Q1/8/8/8/8 w - - 0 1",san:"Qg7#",hint:"Wykorzystaj bliskość własnego króla i ograniczenie pól ucieczki."},
    {fen:"k7/2K5/8/1Q6/8/8/8/8 w - - 0 1",san:"Qb7#",hint:"Hetman musi wejść na b7, osłaniany przez króla."},
    {fen:"4k1q1/8/8/3N4/8/8/8/4K3 w - - 0 1",san:"Nf6+",hint:"Skoczek daje szacha i atakuje hetmana na g8."},
    {fen:"4k3/8/2n5/8/B7/8/8/4K3 w - - 0 1",san:"Bb5",hint:"Ustaw gońca na przekątnej e8–c6, wiążąc skoczka."},
    {fen:"4k3/4q3/8/8/8/8/4B3/4R1K1 w - - 0 1",san:"Bf3",hint:"Odsuń gońca z linii wieży i zaatakuj hetmana."}
  ];
  const $id=id=>document.getElementById(id);
  const board=$id("rushBoard"); if(!board)return;
  const bestKey="chessMasterPuzzleRushBest_v1";
  let best=Number(localStorage.getItem(bestKey)||0),score=0,seconds=180,game=null,selected=null,active=false,timer=null,current=null,order=[],cursor=0,hinted=false;
  const files="abcdefgh";
  const glyph={wk:"♔",wq:"♕",wr:"♖",wb:"♗",wn:"♘",wp:"♙",bk:"♚",bq:"♛",br:"♜",bb:"♝",bn:"♞",bp:"♟"};
  function update(){
    $id("rushTime").textContent=`${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,"0")}`;
    $id("rushScore").textContent=score;$id("rushBest").textContent=best;
  }
  function stop(message){
    active=false;clearInterval(timer);timer=null;
    if(score>best){best=score;localStorage.setItem(bestKey,String(best));}
    update();$id("rushFeedback").textContent=message+` Wynik: ${score}. Rekord: ${best}.`;
    $id("rushStart").textContent="Zagraj ponownie";$id("rushHint").disabled=true;
  }
  function draw(){
    board.innerHTML="";
    for(let rank=8;rank>=1;rank--)for(let file=0;file<8;file++){
      const sq=files[file]+rank,piece=game.get(sq),cell=document.createElement("button");
      cell.type="button";cell.className="lesson-square";
      if((file+rank)%2===0)cell.classList.add("dark-square");
      if(selected===sq)cell.classList.add("guide");
      if(piece){cell.textContent=glyph[piece.color+piece.type];cell.classList.add(piece.color==="w"?"white-piece":"black-piece");}
      cell.setAttribute("aria-label",sq);cell.addEventListener("click",()=>tap(sq));board.appendChild(cell);
    }
  }
  function nextPuzzle(){
    if(cursor>=order.length)order=order.concat([...Array(puzzles.length).keys()].sort(()=>Math.random()-.5));
    current=order[cursor++];game=new Chess(puzzles[current].fen);selected=null;hinted=false;draw();
    $id("rushHint").disabled=false;
    $id("rushFeedback").textContent=`Zadanie ${score+1}: znajdź najlepszy ruch.`;
  }
  function tap(sq){
    if(!active||!game)return;
    const piece=game.get(sq);
    if(!selected){if(piece?.color==="w"){selected=sq;draw();}return;}
    if(piece?.color==="w"&&sq!==selected){selected=sq;draw();return;}
    let move=null;
    try{move=game.move({from:selected,to:sq,promotion:"q"});}catch{}
    selected=null;
    if(!move){draw();return;}
    draw();
    if(move.san===puzzles[current].san){
      score++;progressRewardTask("tactic");$id("rushFeedback").textContent="Dobrze! Następna pozycja…";
      update();setTimeout(()=>{if(active)nextPuzzle();},450);
    }else stop(`Niepoprawny ruch (${move.san}).`);
  }
  $id("rushStart").addEventListener("click",()=>{
    clearInterval(timer);score=0;seconds=180;cursor=0;order=[...Array(puzzles.length).keys()].sort(()=>Math.random()-.5);active=true;
    $id("rushStart").textContent="Restart";update();nextPuzzle();
    timer=setInterval(()=>{seconds--;update();if(seconds<=0)stop("Koniec czasu!");},1000);
  });
  $id("rushHint").addEventListener("click",()=>{
    if(!active||hinted)return;hinted=true;score=Math.max(0,score-1);
    $id("rushFeedback").textContent=puzzles[current].hint;update();$id("rushHint").disabled=true;
  });
  update();
}

setupTactics();
setupPuzzleRush();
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
