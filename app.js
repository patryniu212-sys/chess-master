import { Chess } from "https://cdn.jsdelivr.net/npm/chess.js@1.4.0/+esm";

const $ = id => document.getElementById(id);
const chess = new Chess();
const glyph = {w:{k:"♔",q:"♕",r:"♖",b:"♗",n:"♘",p:"♙"},b:{k:"♚",q:"♛",r:"♜",b:"♝",n:"♞",p:"♟"}};
let selected=null, flipped=false, worker=null, engineReady=false, waiting=false, history=[];
let lastMove=null;
const depthFor = () => Number($("level").value);
const styleTime = () => ({stockfish:0,tactical:1200,positional:1600,aggressive:850,creative:1400}[$("opponent").value]||0);
function startEngine(){
  try{
    worker = new Worker("./engine/stockfish-19-lite-single.js");
    worker.onmessage = e => {
      const line = String(e.data || "");
      if(line === "uciok"){ worker.postMessage("isready"); return; }
      if(line === "readyok"){ engineReady=true; $("engineState").textContent="Stockfish 19 Lite gotowy."; $("thinking").textContent="Twój ruch"; $("status").textContent="Białe zaczynają"; return; }
      if(line.startsWith("bestmove")){
        waiting=false; const move=line.split(/\s+/)[1];
        if(move && move!=="(none)" && chess.turn()==="b"){
          chess.move({from:move.slice(0,2),to:move.slice(2,4),promotion:move[4]||"q"});
          lastMove=move.slice(0,4); render(); $("thinking").textContent="Twój ruch";
        } else render();
      }
      if(line.startsWith("info") && line.includes("depth")) {
        const d=line.match(/depth (\d+)/)?.[1]; if(d) $("thinking").textContent="Analiza · głębokość "+d;
      }
    };
    worker.onerror = () => { $("engineState").textContent="Nie udało się uruchomić silnika. Sprawdź pliki w folderze engine/."; $("thinking").textContent="Silnik niedostępny"; };
    worker.postMessage("uci");
  }catch(err){$("engineState").textContent="Błąd silnika: "+err.message;}
}
function askEngine(){
  if(!engineReady || waiting || chess.isGameOver()) return;
  waiting=true; $("thinking").textContent="Przeciwnik analizuje…";
  worker.postMessage("position fen "+chess.fen());
  const ms=styleTime();
  if(ms) worker.postMessage("go movetime "+ms);
  else worker.postMessage("go depth "+depthFor());
}
function render(){
  const board=$("board"); board.innerHTML="";
  const files=flipped? "hgfedcba":"abcdefgh";
  const ranks=flipped? [1,2,3,4,5,6,7,8]:[8,7,6,5,4,3,2,1];
  const legal=selected?chess.moves({square:selected,verbose:true}):[];
  for(const rank of ranks) for(const file of files){
    const sq=file+rank, piece=chess.get(sq), btn=document.createElement("button");
    const fileIndex="abcdefgh".indexOf(file), rankIndex=8-rank;
    btn.className="square "+((fileIndex+rankIndex)%2===0?"light":"dark");
    if(selected===sq) btn.classList.add("selected");
    if(legal.some(m=>m.to===sq)) btn.classList.add("target");
    if(lastMove && (lastMove.slice(0,2)===sq||lastMove.slice(2,4)===sq)) btn.classList.add("last");
    btn.textContent=piece?glyph[piece.color][piece.type]:"";
    btn.setAttribute("aria-label",sq+(piece?" "+piece.color+" "+piece.type:""));
    btn.onclick=()=>tap(sq); board.appendChild(btn);
  }
  $("turn").textContent=chess.turn()==="w"?"Ruch białych":"Ruch czarnych";
  $("status").textContent=chess.isCheckmate()?"Szach-mat · "+(chess.turn()==="w"?"Czarne":"Białe")+" wygrywają":chess.isDraw()?"Remis":chess.isCheck()?"Szach!":chess.turn()==="w"?"Twój ruch":"Ruch przeciwnika";
  const hist=chess.history();
  $("moves").textContent=hist.length?hist.reduce((a,m,i)=>{if(i%2===0)a.push((Math.floor(i/2)+1)+". "+m);else a[a.length-1]+=" "+m;return a;},[]).join("   "):"Brak ruchów.";
  $("undo").disabled=hist.length===0;
}
function tap(sq){
  if(chess.turn()!=="w"||waiting||chess.isGameOver()) return;
  if(selected){
    const moves=chess.moves({square:selected,verbose:true});
    const candidate=moves.find(m=>m.to===sq);
    if(candidate){
      const promo=candidate.flags.includes("p")? "q":undefined;
      chess.move({from:selected,to:sq,promotion:promo}); lastMove=selected+sq; selected=null; render(); askEngine(); return;
    }
  }
  const p=chess.get(sq); selected=p&&p.color==="w"?sq:null; render();
}
$("undo").onclick=()=>{if(waiting)return;chess.undo();if(chess.turn()==="b")chess.undo();selected=null;lastMove=null;render();};
$("restart").onclick=()=>{if(waiting&&worker)worker.postMessage("stop");waiting=false;chess.reset();selected=null;lastMove=null;render();};
$("flip").onclick=()=>{flipped=!flipped;render();};
$("level").onchange=()=>{if($("level").value==="20")$("engineState").textContent="Maksymalna siła dostępna w wersji Lite; pełny silnik jest znacznie większy.";};
$("opponent").onchange=()=>{$("engineState").textContent="Zmieniono styl gry.";};
render(); startEngine();
if("serviceWorker" in navigator) window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}));
