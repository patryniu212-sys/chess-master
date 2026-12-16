import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";

const THEMES = {
  marble: { light: "#e8e3d8", dark: "#555b62", frame: "#252b32", roughness: .28, metalness: .12 },
  wood: { light: "#d8b98b", dark: "#70452c", frame: "#3b2419", roughness: .62, metalness: 0 },
  obsidian: { light: "#b8bdc5", dark: "#171d27", frame: "#080d14", roughness: .2, metalness: .35 },
  glass: { light: "#c8e3e7", dark: "#527b89", frame: "#203c49", roughness: .12, metalness: .48 },
  tournament: { light: "#e8dfc7", dark: "#64816f", frame: "#263b32", roughness: .78, metalness: 0 },
  neon: { light: "#b7d8e8", dark: "#273d75", frame: "#11152f", roughness: .22, metalness: .3 }
};
const PIECES = {
  staunton: { scale: 1, accent: false },
  modern: { scale: .92, accent: false },
  luxury: { scale: 1.02, accent: true },
  fantasy: { scale: 1.12, accent: true }
};

export class Chess3D {
  constructor(container, onSquare) {
    this.container = container;
    this.onSquare = onSquare;
    this.settings = { board: "marble", pieces: "staunton", camera: "free" };
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color("#111b25");
    this.camera = new THREE.PerspectiveCamera(36, 1, .1, 100);
    this.camera.position.set(0, 9.5, 11.5);
    this.camera.lookAt(0, 0, 0);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "low-power" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.7));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.domElement.setAttribute("aria-label", "Trójwymiarowa plansza szachowa. Przeciągnij, aby obrócić kamerę, dotknij pola, aby wykonać ruch.");
    this.renderer.domElement.style.display = "block";
    this.renderer.domElement.style.position = "absolute";
    this.renderer.domElement.style.inset = "0";
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    this.renderer.domElement.style.aspectRatio = "auto";
    this.renderer.domElement.style.touchAction = "none";
    this.container.replaceChildren(this.renderer.domElement);

    this.scene.add(new THREE.HemisphereLight(0xdceaff, 0x33271e, 2.0));
    const key = new THREE.DirectionalLight(0xffedcf, 3.2);
    key.position.set(-5, 10, 7); key.castShadow = true; key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -7; key.shadow.camera.right = 7; key.shadow.camera.top = 7; key.shadow.camera.bottom = -7;
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x9ecbff, 1.15); rim.position.set(6, 6, -6); this.scene.add(rim);

    this.boardGroup = new THREE.Group(); this.scene.add(this.boardGroup);
    this.pieceGroup = new THREE.Group(); this.scene.add(this.pieceGroup);
    this.highlightGroup = new THREE.Group(); this.scene.add(this.highlightGroup);
    this.pickables = []; this.pieceModels = new Map(); this.moveAnimations = [];
    this.raycaster = new THREE.Raycaster(); this.pointer = new THREE.Vector2();
    this.drag = null; this.azimuth = 0; this.polar = 0.62; this.distance = 15.2;
    this.buildBoard(); this.bindControls(); this.resize();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    window.addEventListener("resize", this.onWindowResize = () => this.resize(), { passive: true });
    window.addEventListener("orientationchange", this.onOrientationChange = () => requestAnimationFrame(() => this.resize()), { passive: true });
    requestAnimationFrame(() => this.resize());
    this.animate();
  }

  buildBoard() {
    const theme = THEMES[this.settings.board] || THEMES.marble;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(8.42, .34, 8.42), new THREE.MeshStandardMaterial({ color: theme.frame, roughness: .35, metalness: .18 }));
    frame.position.y = -.2; frame.receiveShadow = true; frame.castShadow = true; this.boardGroup.add(frame);
    const tileGeo = new THREE.BoxGeometry(.99, .12, .99);
    this.squareMeshes = [];
    for (let rank = 1; rank <= 8; rank++) for (let file = 0; file < 8; file++) {
      const light = (file + rank) % 2 === 1;
      const mat = new THREE.MeshStandardMaterial({ color: light ? theme.light : theme.dark, roughness: theme.roughness, metalness: theme.metalness });
      const tile = new THREE.Mesh(tileGeo, mat);
      tile.position.set(file - 3.5, -.005, 3.5 - (rank - 1));
      tile.receiveShadow = true; tile.userData.square = "abcdefgh"[file] + rank;
      this.boardGroup.add(tile); this.squareMeshes.push(tile);
    }
    const foot = new THREE.Mesh(new THREE.BoxGeometry(8.65, .18, 8.65), new THREE.MeshStandardMaterial({ color: theme.frame, roughness: .42, metalness: .2 }));
    foot.position.y = -.43; foot.receiveShadow = true; this.boardGroup.add(foot);
  }

  setSettings(settings = {}) {
    const previousBoard = this.settings.board;
    this.settings = { ...this.settings, ...settings };
    if (previousBoard !== this.settings.board) {
      this.boardGroup.clear(); this.buildBoard();
    }
    if (this.settings.camera === "fixed") { this.azimuth = 0; this.polar = .62; this.distance = 15.2; }
    this.updateCamera();
  }

  makePiece(piece) {
    const group = new THREE.Group();
    const white = piece.color === "w";
    const style = PIECES[this.settings.pieces] || PIECES.staunton;
    const mainColor = style.accent ? (white ? "#e8d7ad" : "#8e6a32") : (white ? "#f2eee4" : "#171c23");
    const accentColor = white ? "#b18b4d" : "#d2b16b";
    const material = new THREE.MeshStandardMaterial({ color: mainColor, roughness: this.settings.pieces === "luxury" ? .2 : .34, metalness: this.settings.pieces === "luxury" ? .62 : .16 });
    const accent = new THREE.MeshStandardMaterial({ color: accentColor, roughness: .24, metalness: .7 });
    const addLathe = (points, mat = material) => {
      const geo = new THREE.LatheGeometry(points.map(p => new THREE.Vector2(p[0], p[1])), 24);
      const mesh = new THREE.Mesh(geo, mat); mesh.castShadow = true; mesh.receiveShadow = true; group.add(mesh); return mesh;
    };
    const base = [[0,.02],[.28,.02],[.34,.07],[.33,.13],[.25,.18],[.22,.25],[.16,.31]];
    addLathe(base);
    const stem = [[0,.28],[.15,.28],[.17,.34],[.12,.4],[.1,.55],[.16,.62],[.2,.68],[0,.68]];
    const crown = {
      p: [[0,.55],[.13,.55],[.18,.66],[.12,.78],[.1,.9],[0,.94]],
      r: [[0,.55],[.18,.55],[.2,.64],[.25,.68],[.25,.79],[.18,.82],[.18,.92],[0,.92]],
      b: [[0,.58],[.14,.58],[.19,.67],[.13,.78],[.12,.9],[.08,.96],[0,1.02]],
      n: [[0,.5],[.15,.5],[.2,.61],[.16,.72],[.1,.82],[0,.9]],
      q: [[0,.58],[.16,.58],[.2,.68],[.14,.79],[.18,.88],[.12,.98],[0,1.02]],
      k: [[0,.58],[.17,.58],[.2,.68],[.15,.8],[.16,.91],[.12,1.02],[0,1.04]]
    };
    if (piece.type !== "p") addLathe(stem);
    addLathe(crown[piece.type] || crown.p);
    if (piece.type === "k") {
      const cross = new THREE.Mesh(new THREE.BoxGeometry(.075,.32,.075), accent); cross.position.y = 1.2; cross.castShadow = true; group.add(cross);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(.25,.07,.075), accent); bar.position.y = 1.24; bar.castShadow = true; group.add(bar);
    } else if (piece.type === "q") {
      for (let i=0;i<5;i++) { const a=i*Math.PI*2/5; const orb=new THREE.Mesh(new THREE.SphereGeometry(.055,12,10),accent); orb.position.set(Math.cos(a)*.14,1.05,Math.sin(a)*.14); orb.castShadow=true; group.add(orb); }
    } else if (piece.type === "b") {
      const orb=new THREE.Mesh(new THREE.SphereGeometry(.065,16,12),accent); orb.position.y=1.02; orb.castShadow=true; group.add(orb);
    } else if (piece.type === "n") {
      const head = new THREE.Mesh(new THREE.SphereGeometry(.17,16,14), material); head.scale.set(.78,1.22,.72); head.position.set(.03,.88,-.02); head.castShadow=true; group.add(head);
      const muzzle = new THREE.Mesh(new THREE.ConeGeometry(.09,.23,12),material); muzzle.rotation.x=Math.PI/2; muzzle.position.set(.04,.82,-.18); muzzle.castShadow=true; group.add(muzzle);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(.025,8,8),accent); eye.position.set(.13,.93,-.13); group.add(eye);
    } else if (piece.type === "r") {
      for(let i=0;i<4;i++){const a=i*Math.PI/2;const block=new THREE.Mesh(new THREE.BoxGeometry(.12,.13,.12),material);block.position.set(Math.cos(a)*.16,.97,Math.sin(a)*.16);block.castShadow=true;group.add(block);}
    } else if (piece.type === "p") {
      const ball=new THREE.Mesh(new THREE.SphereGeometry(.13,20,16),material);ball.position.y=.83;ball.castShadow=true;group.add(ball);
    }
    group.scale.setScalar(style.scale);
    return group;
  }

  render(chess, selected, targets, lastMove, flipped, checkedSquare = null) {
    this.highlightGroup.clear();
    this.pickables = [...this.squareMeshes];
    const highlightMat = new THREE.MeshBasicMaterial({ color: 0xffd45e, transparent: true, opacity: .42, side: THREE.DoubleSide });
    const targetMat = new THREE.MeshBasicMaterial({ color: 0x163f37, transparent: true, opacity: .55, side: THREE.DoubleSide });
    const lastMat = new THREE.MeshBasicMaterial({ color: 0xf2c45e, transparent: true, opacity: .22, side: THREE.DoubleSide });
    const checkMat = new THREE.MeshBasicMaterial({ color: 0xe33d42, transparent: true, opacity: .62, side: THREE.DoubleSide });
    for (let rank=1;rank<=8;rank++) for(let file=0;file<8;file++) {
      const square="abcdefgh"[file]+rank;
      if (square===selected || targets.includes(square) || square===checkedSquare || (lastMove && (lastMove.slice(0,2)===square || lastMove.slice(2,4)===square))) {
        const mat = square===checkedSquare ? checkMat : square===selected ? highlightMat : targets.includes(square) ? targetMat : lastMat;
        const plane = new THREE.Mesh(new THREE.PlaneGeometry(.86,.86),mat); plane.rotation.x=-Math.PI/2; plane.position.set(file-3.5,.071,3.5-(rank-1)); this.highlightGroup.add(plane);
      }
    }

    const desired = new Map();
    for (let rank=1;rank<=8;rank++) for(let file=0;file<8;file++) {
      const square="abcdefgh"[file]+rank, piece=chess.get(square);
      if(piece) desired.set(square, { color:piece.color, type:piece.type });
    }
    const removed = [];
    for (const [square, model] of this.pieceModels) {
      const next = desired.get(square);
      const old = model.userData.piece;
      if (next && next.color===old.color && next.type===old.type) continue;
      removed.push({square,model,old});
      this.pieceModels.delete(square);
    }
    for (const [square,piece] of desired) {
      if (this.pieceModels.has(square)) continue;
      const matchIndex = removed.findIndex(item => item.old.color===piece.color && item.old.type===piece.type);
      let model;
      if(matchIndex>=0) {
        const moved=removed.splice(matchIndex,1)[0];
        model=moved.model;
        const from=model.position.clone();
        const file="abcdefgh".indexOf(square[0]), rank=Number(square[1]);
        const to=new THREE.Vector3(file-3.5,.06,3.5-(rank-1));
        if (this.animationsEnabled !== false) this.moveAnimations.push({model,from,to,start:performance.now(),duration:piece.type==="n"?260:190,knight:piece.type==="n"});
        else model.position.copy(to);
      } else {
        model=this.makePiece(piece);
        const file="abcdefgh".indexOf(square[0]), rank=Number(square[1]);
        model.position.set(file-3.5,.06,3.5-(rank-1));
        this.pieceGroup.add(model);
      }
      model.userData.piece={...piece};
      if(piece.type==="n" && piece.color==="b") model.rotation.y=Math.PI;
      else model.rotation.y=0;
      this.pieceModels.set(square,model);
    }
    for(const item of removed) this.pieceGroup.remove(item.model);
    this.flipped = flipped;
    this.pieceGroup.rotation.y = flipped ? Math.PI : 0;
    this.highlightGroup.rotation.y = flipped ? Math.PI : 0;
  }

  bindControls() {
    const el=this.renderer.domElement;
    this.activePointers = new Map();
    this.pinchDistance = null;
    el.addEventListener("pointerdown",e=>{
      this.activePointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
      if(this.activePointers.size===1)this.drag={x:e.clientX,y:e.clientY,lastX:e.clientX,lastY:e.clientY,moved:false};
      if(this.activePointers.size===2){const pts=[...this.activePointers.values()];this.pinchDistance=Math.hypot(pts[0].x-pts[1].x,pts[0].y-pts[1].y);if(this.drag)this.drag.moved=true;}
      el.setPointerCapture(e.pointerId);
    });
    el.addEventListener("pointermove",e=>{
      if(!this.activePointers.has(e.pointerId))return;
      this.activePointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
      if(this.activePointers.size>=2){
        const pts=[...this.activePointers.values()].slice(0,2);const distance=Math.hypot(pts[0].x-pts[1].x,pts[0].y-pts[1].y);
        if(this.pinchDistance!==null){this.distance=Math.max(11,Math.min(21,this.distance+(this.pinchDistance-distance)*.025));this.updateCamera();}
        this.pinchDistance=distance;return;
      }
      if(!this.drag)return;
      const dx=e.clientX-this.drag.lastX,dy=e.clientY-this.drag.lastY;
      if(Math.abs(e.clientX-this.drag.x)+Math.abs(e.clientY-this.drag.y)>5)this.drag.moved=true;
      if(this.drag.moved && this.settings.camera!=="fixed"){
        this.azimuth-=dx*.008;this.polar=Math.max(.28,Math.min(1.15,this.polar+dy*.006));this.updateCamera();
      }
      this.drag.lastX=e.clientX;this.drag.lastY=e.clientY;
    });
    const end=e=>{
      const wasSingle=this.activePointers.size===1;
      if(wasSingle && this.drag && !this.drag.moved){const rect=el.getBoundingClientRect();this.pointer.x=((e.clientX-rect.left)/rect.width)*2-1;this.pointer.y=-((e.clientY-rect.top)/rect.height)*2+1;this.raycaster.setFromCamera(this.pointer,this.camera);const hit=this.raycaster.intersectObjects(this.squareMeshes,false)[0];if(hit?.object?.userData?.square){let square=hit.object.userData.square;if(this.flipped)square="abcdefgh"[7-"abcdefgh".indexOf(square[0])]+(9-Number(square[1]));this.onSquare(square);}}
      this.activePointers.delete(e.pointerId);this.drag=null;this.pinchDistance=null;
    };
    el.addEventListener("pointerup",end);el.addEventListener("pointercancel",end);
    el.addEventListener("wheel",e=>{e.preventDefault();this.distance=Math.max(11,Math.min(21,this.distance+e.deltaY*.012));this.updateCamera();},{passive:false});
  }

  rotateCamera(step = Math.PI / 2){ this.azimuth += step; this.updateCamera(); }
  resetCamera(){ this.azimuth = 0; this.polar = .62; this.distance = 15.2; this.updateCamera(); }

  updateCamera(){
    const p=this.polar,d=this.distance;
    this.camera.position.set(Math.sin(this.azimuth)*Math.sin(p)*d,Math.cos(p)*d,Math.cos(this.azimuth)*Math.sin(p)*d);
    this.camera.lookAt(0,0,0);
  }
  resize(){
    const rect = this.container.getBoundingClientRect();
    const w = Math.round(rect.width || this.container.clientWidth || 0);
    const h = Math.round(rect.height || this.container.clientHeight || 0);
    if (w < 80 || h < 80) return;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.7));
    this.renderer.setSize(w, h, false);
    const canvas = this.renderer.domElement;
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.aspectRatio = "auto";
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
  animate(){
    const now=performance.now();
    this.moveAnimations=this.moveAnimations.filter(a=>{
      const t=Math.min(1,(now-a.start)/a.duration), eased=t*t*(3-2*t);
      a.model.position.lerpVectors(a.from,a.to,eased);
      if(a.knight) a.model.position.y += Math.sin(Math.PI*eased)*.42;
      return t<1;
    });
    this.renderer.render(this.scene,this.camera);this.frame=requestAnimationFrame(()=>this.animate());
  }
  destroy(){cancelAnimationFrame(this.frame);this.resizeObserver?.disconnect();window.removeEventListener("resize",this.onWindowResize);window.removeEventListener("orientationchange",this.onOrientationChange);this.renderer.dispose();}
}
