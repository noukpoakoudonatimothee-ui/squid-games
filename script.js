const $ = id => document.getElementById(id);
const cv = $('cv'), cx = cv.getContext('2d');
const W = 800, H = 400;

// ---------- Épreuves ----------
const TW = [
  {n:'Glisse',    d:'Tu continues de glisser après avoir lâché. Anticipe.'},
  {n:'Feinte',    d:'La poupée fait semblant de se retourner. Ne panique pas.'},
  {n:'Brouillard',d:'Tu distingues à peine la poupée. Écoute la voix.'},
  {n:'Fatigue',   d:'Ton endurance est limitée. À zéro, tu dois récupérer.'},
  {n:'Vent',      d:'Le vent te repousse en arrière.'},
  {n:'Clics',     d:'Tape sur ESPACE pour avancer. Maintenir ne sert à rien.'},
  {n:'Éclairs',   d:'Retournements très brefs et imprévisibles.'},
  {n:'Poids',     d:'Tu accélères lentement et tu freines mal.'},
  {n:'Chrono',    d:'Tu as un temps limité pour arriver.'},
  {n:'Décalage',  d:'Ce que tu vois et entends a une demi-seconde de retard.'},
  {n:'Turbo',     d:'Très rapide, mais presque impossible à arrêter vite.'},
  {n:'Chaos',     d:'Deux épreuves mélangées.'}
];

function cfg(n){
  if (n === 0) return {n:0, practice:true, boss:false, tw:new Set(), speed:20, gMin:2, gMax:3.5,
    rMin:2, rMax:3, grace:.6, time:99, name:'Entraînement', desc:'Apprends les bases. Personne n’est éliminé ici.'};
  const d = n - 1, k = Math.min(d, 99), tw = new Set(), t = d % 12;
  if (t === 11){
    const a = (n * 3) % 11; let b = (n * 5 + 4) % 11;
    if (a === b) b = (b + 1) % 11;
    tw.add(a); tw.add(b);
  } else tw.add(t);
  const boss = n % 10 === 0;
  if (boss) tw.add((n * 7 + 2) % 11);
  return {
    n, boss, tw,
    speed: (tw.has(10) ? 30 : 20) + k * 0.08,
    gMin: Math.max(.6, 1.7 - k * .011),
    gMax: Math.max(1.3, 3.8 - k * .025),
    rMin: .8 + k * .012,
    rMax: 1.8 + k * .022,
    grace: Math.max(.1, .5 - k * .004),
    time: Math.max(12, 24 - k * .12),
    name: (boss ? 'BOSS – ' : '') + TW[t].n,
    desc: [...tw].map(i => TW[i].d).join(' ')
  };
}

// ---------- Sauvegarde ----------
let unlocked = 1, sound = true;
let P = {suit:'#029f8b', skin:'#f2c9a0', style:'court', num:'456'};
try {
  unlocked = +localStorage.getItem('j123_unlocked') || 1;
  P = Object.assign(P, JSON.parse(localStorage.getItem('j123_perso') || '{}'));
  sound = localStorage.getItem('j123_sound') !== '0';
} catch(e){}
function save(){
  try {
    localStorage.setItem('j123_unlocked', unlocked);
    localStorage.setItem('j123_perso', JSON.stringify(P));
    localStorage.setItem('j123_sound', sound ? '1' : '0');
  } catch(e){}
}

// ---------- Voix et sons ----------
let actx = null;
function beep(f, d){
  if (!sound) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator(), g = actx.createGain();
    o.frequency.value = f; g.gain.value = .07;
    o.connect(g); g.connect(actx.destination);
    o.start(); o.stop(actx.currentTime + d);
  } catch(e){}
}
function say(t){
  if (!sound || !('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(t);
  u.lang = 'fr-FR'; u.rate = 1.25; u.pitch = 1.7;
  const v = speechSynthesis.getVoices().find(v => v.lang && v.lang.toLowerCase().startsWith('fr'));
  if (v) u.voice = v;
  speechSynthesis.speak(u);
}
function shout(txt, speech){ G.bub = {t:txt, left:.9}; if (speech) say(speech); }
function updSound(){ $('bSound').textContent = 'Son : ' + (sound ? 'oui' : 'non') + ' (M)'; }

// ---------- Overlays ----------
const MODALS = ['help', 'levels', 'charBox'];
const modalOpen = () => MODALS.some(i => !$(i).classList.contains('hidden'));
const ovOpen = () => !$('overlay').classList.contains('hidden');
function showOv(title, text, btn, fn){
  $('ovTitle').textContent = title; $('ovText').textContent = text;
  $('ovBtn').textContent = btn; $('ovBtn').onclick = fn;
  $('overlay').classList.remove('hidden');
}
function hideOv(){ $('overlay').classList.add('hidden'); }
function openModal(id){
  if (G && !G.over && !G.paused){ G.paused = true; press(false); }
  if (id === 'levels') buildGrid();
  if (id === 'charBox') buildChar();
  $(id).classList.remove('hidden');
}
function closeModals(){
  const was = modalOpen();
  MODALS.forEach(i => $(i).classList.add('hidden'));
  if (was){ save(); if (G && G.paused && !G.over && !ovOpen()) showPause(); }
  return was;
}
function showPause(){ showOv('Pause', 'Appuie sur Entrée ou P pour continuer.', 'Continuer', resume); }
function pauseGame(){
  if (!G || G.over || G.paused) return;
  G.paused = true; press(false);
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  showPause();
}
function resume(){ if (G) G.paused = false; hideOv(); }
function togglePause(){
  if (!G || G.over || modalOpen()) return;
  G.paused ? resume() : pauseGame();
}

// ---------- Partie ----------
let G = null, last = 0, holding = false;
const CDT = ['1', '2', '3', 'GO !'], CDS = ['Un', 'Deux', 'Trois', 'Go !'];

function start(n){
  const c = cfg(n);
  G = {c, pos:0, vel:0, phase:'green', pt:0, plen:2, t:0, hist:[{t:0, p:'green'}], lastVP:'green',
       stam:1, locked:false, taps:0, face:0, over:false, paused:false, shake:0, cool:0,
       ready:false, cdT:0, cdN:0, bub:{t:'', left:0}, ph:0, mv:0, anim:0, flash:0, parts:[]};
  buildBg(n || 9); initParts();
  $('lvlName').textContent = (n === 0 ? c.name : `Niveau ${n} – ${c.name}`) + ' · ' + TH.n;
  $('lvlDesc').textContent = c.desc;
  $('stamWrap').style.visibility = c.tw.has(3) ? 'visible' : 'hidden';
  MODALS.forEach(i => $(i).classList.add('hidden'));
  hideOv();
}
const restart = () => { if (G) start(G.c.n); };
function goLevel(n){ if (n >= 1 && n <= 100 && n <= unlocked) start(n); }

function nextPhase(){
  const c = G.c, r = (a, b) => a + Math.random() * (b - a);
  if (G.phase !== 'green'){
    G.phase = 'green'; G.plen = r(c.gMin, c.gMax);
  } else if (c.tw.has(1) && Math.random() < .4){
    G.phase = 'fake'; G.plen = c.grace * .7;
  } else {
    G.phase = 'red';
    G.plen = (c.tw.has(6) && Math.random() < .55 ? r(.2, .45) : r(c.rMin, c.rMax)) + c.grace;
  }
  G.pt = 0;
  G.hist.push({t:G.t, p:G.phase});
}

function visualPhase(){
  const t = G.t - (G.c.tw.has(9) ? .5 : 0);
  let p = 'green';
  for (const h of G.hist) if (h.t <= t) p = h.p;
  return p;
}

function end(win, msg){
  G.over = true; press(false);
  const n = G.c.n;
  if (win){
    if (n < 100 && unlocked < n + 1){ unlocked = n + 1; save(); }
    if (n === 0) showOv('Entraînement terminé', 'Tu connais les bases. Direction le niveau 1.', 'Niveau 1', () => start(1));
    else if (n === 100) showOv('Tu as gagné !', 'Les 100 niveaux sont terminés.', 'Rejouer le niveau 100', () => start(100));
    else showOv('Niveau réussi', `Prochain : niveau ${n + 1}.`, 'Niveau suivant', () => start(n + 1));
    beep(880, .3); say('Bravo !');
  } else {
    showOv('Éliminé', msg, 'Réessayer', () => start(n));
    beep(150, .5);
  }
}

function update(dt){
  const c = G.c;
  if (!G.ready){
    G.cdT += dt;
    while (G.cdN < 4 && G.cdT >= G.cdN * .8){
      shout(CDT[G.cdN], CDS[G.cdN]); beep(G.cdN < 3 ? 440 : 660, .12); G.cdN++;
    }
    if (G.cdT >= 2.7) G.ready = true;
    return;
  }
  G.t += dt; G.pt += dt; G.cool -= dt;
  if (G.bub.left > 0) G.bub.left -= dt;
  if (G.pt >= G.plen) nextPhase();

  const tap = c.tw.has(5);
  let run = holding && !tap && !G.locked;

  if (c.tw.has(3)){
    G.stam = run ? Math.max(0, G.stam - dt * .3) : Math.min(1, G.stam + dt * .22);
    if (G.stam <= 0) G.locked = true;
    if (G.locked && G.stam > .35) G.locked = false;
    run = run && !G.locked;
  }

  let fr = 1e6, acc = 90; // arrêt immédiat quand tu lâches la touche
  if (c.tw.has(0)) fr = 15;
  if (c.tw.has(7)){ fr = 7; acc = 9; }
  if (c.tw.has(10)) fr = 9;
  if (tap) fr = 18;

  if (run) G.vel = Math.min(c.speed, G.vel + acc * dt);
  else G.vel = Math.max(0, G.vel - fr * dt);
  if (tap && G.taps > 0){ G.vel = Math.min(c.speed * .9, G.vel + c.speed * .6 * G.taps); G.taps = 0; }
  G.taps = 0;

  G.pos += G.vel * dt;
  G.ph += G.vel * dt * .5;
  G.mv += ((G.vel > .5 ? 1 : 0) - G.mv) * Math.min(1, dt * 14);
  if (c.tw.has(4)) G.pos -= (G.phase === 'green' ? 5 : 3) * dt * (1 + .5 * Math.sin(G.t * 2));
  G.pos = Math.max(0, G.pos);

  // voix : suit ce que le joueur voit (donc le décalage aussi)
  const vp = visualPhase();
  if (vp !== G.lastVP){
    if (vp === 'green'){ shout('GO !', 'Go !'); beep(660, .1); }
    if (vp === 'red'){ shout('STOP !', 'Stop !'); beep(220, .25); }
    G.lastVP = vp;
  }
  const target = vp === 'red' ? 1 : vp === 'fake' ? .6 : 0;
  const step = dt * 1.2 / Math.max(.08, c.grace);
  G.face += Math.max(-step, Math.min(step, target - G.face));

  if (G.phase === 'red' && G.pt > c.grace && G.vel > .5){
    G.shake = .3;
    if (c.practice){
      if (G.cool <= 0){ G.pos = Math.max(0, G.pos - 10); G.vel = 0; G.cool = .8; G.bub = {t:'Tu as bougé !', left:.9}; }
    } else return end(false, 'Tu as bougé pendant que la poupée te regardait.');
  }
  if (c.tw.has(8) && G.t > c.time) return end(false, 'Temps écoulé.');
  if (G.pos >= 100) return end(true);
}

// ---------- Décors : 10 ambiances x 6 teintes, formes tirées du numéro => chaque niveau est unique ----------
const THEMES = [
  {n:'Désert',     sky:[40,70,72,38,60,88],  gr:[38,45,66], deco:'dunes', sun:1},
  {n:'Prairie',    sky:[200,70,72,190,60,90],gr:[105,42,46],deco:'hills', sun:1, cloud:1},
  {n:'Crépuscule', sky:[12,85,52,45,90,76],  gr:[25,35,34], deco:'hills', sun:2},
  {n:'Nuit',       sky:[230,50,10,240,40,26],gr:[230,22,24],deco:'trees', stars:1, moon:1},
  {n:'Neige',      sky:[205,30,78,210,25,93],gr:[210,30,93],deco:'hills', snow:1, cloud:1},
  {n:'Forêt',      sky:[150,30,58,140,30,76],gr:[95,35,30], deco:'trees'},
  {n:'Orage',      sky:[220,15,26,220,12,48],gr:[220,10,28],deco:'hills', rain:1, cloud:1},
  {n:'Ville néon', sky:[280,60,12,320,60,30],gr:[270,20,16],deco:'city', stars:1},
  {n:'Cour d’école',sky:[330,60,86,190,55,86],gr:[32,40,70],deco:'wall'},
  {n:'Volcan',     sky:[0,70,14,22,85,36],   gr:[10,30,18], deco:'hills', ember:1}
];
function rng(s){ return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const BG = document.createElement('canvas'); BG.width = W; BG.height = H;
let TH = THEMES[0];

function buildBg(n){
  TH = THEMES[(n - 1) % 10];
  const sh = (Math.floor((n - 1) / 10) * 23 % 60) - 30, R = rng(n * 7919), b = BG.getContext('2d');
  const hsl = (h, s, l, a = 1) => `hsla(${(h + sh + 360) % 360},${s}%,${l}%,${a})`;
  const k = TH.sky, gr = TH.gr, g = b.createLinearGradient(0, 0, 0, 240);
  g.addColorStop(0, hsl(k[0], k[1], k[2])); g.addColorStop(1, hsl(k[3], k[4], k[5]));
  b.fillStyle = g; b.fillRect(0, 0, W, H);
  if (TH.stars) for (let i = 0; i < 70; i++){ b.fillStyle = `rgba(255,255,255,${.3 + R() * .7})`; b.fillRect(R() * W, R() * 160, 1.6, 1.6); }
  if (TH.moon){ b.fillStyle = '#f4f1d0'; b.beginPath(); b.arc(100 + R() * 500, 60, 22, 0, 7); b.fill(); }
  if (TH.sun){ const low = TH.sun === 2; b.fillStyle = low ? '#ff9a3c' : '#fff3a8'; b.beginPath(); b.arc(100 + R() * 500, low ? 205 : 70, low ? 48 : 30, 0, 7); b.fill(); }
  if (TH.cloud) for (let i = 0; i < 5; i++){ const cx0 = R() * W, cy = 30 + R() * 90; b.fillStyle = 'rgba(255,255,255,.55)'; for (let j = 0; j < 4; j++){ b.beginPath(); b.ellipse(cx0 + j * 22, cy + (j % 2) * 6, 30, 14, 0, 0, 7); b.fill(); } }
  if (TH.ember){ const e = b.createLinearGradient(0, 150, 0, 240); e.addColorStop(0, 'rgba(255,120,30,0)'); e.addColorStop(1, 'rgba(255,120,30,.6)'); b.fillStyle = e; b.fillRect(0, 150, W, 90); }

  if (TH.deco === 'hills' || TH.deco === 'dunes'){
    for (let l = 0; l < 2; l++){
      const p1 = R() * 6, p2 = R() * 6, base = 228 - l * 28;
      b.fillStyle = hsl(gr[0], Math.max(10, gr[1] - 5), gr[2] + (TH.deco === 'dunes' ? 4 : -8 - l * 7));
      b.beginPath(); b.moveTo(0, 240);
      for (let x = 0; x <= W; x += 10) b.lineTo(x, base - 22 * Math.sin(x / (110 + l * 60) + p1) - 10 * Math.sin(x / 47 + p2));
      b.lineTo(W, 240); b.fill();
    }
  } else if (TH.deco === 'trees'){
    for (let i = 0; i < 16; i++){
      const x = R() * W, h = 50 + R() * 70;
      b.fillStyle = hsl(140, 35, 12 + R() * 12);
      b.beginPath(); b.moveTo(x, 240); b.lineTo(x - 18, 240); b.lineTo(x, 240 - h); b.lineTo(x + 18, 240); b.fill();
    }
  } else if (TH.deco === 'city'){
    for (let x = 0; x < W; x += 52){
      const w = 40 + R() * 14, h = 60 + R() * 130;
      b.fillStyle = hsl(265, 30, 9 + R() * 8); b.fillRect(x, 240 - h, w, h);
      for (let y = 240 - h + 8; y < 230; y += 14) for (let xx = x + 5; xx < x + w - 6; xx += 11){
        if (R() < .45){ b.fillStyle = R() < .5 ? 'rgba(255,230,120,.85)' : hsl(320, 90, 65, .85); b.fillRect(xx, y, 5, 7); }
      }
    }
  } else if (TH.deco === 'wall'){
    b.fillStyle = hsl(30, 45, 78); b.fillRect(0, 70, W, 170);
    b.fillStyle = hsl(340, 70, 60); b.beginPath(); b.arc(150, 150, 40, 0, 7); b.fill();
    b.fillStyle = hsl(170, 80, 36); b.beginPath(); b.moveTo(330, 190); b.lineTo(400, 190); b.lineTo(365, 110); b.fill();
    b.fillStyle = hsl(45, 90, 55); b.fillRect(520, 110, 80, 80);
    b.fillStyle = 'rgba(0,0,0,.12)'; b.fillRect(0, 225, W, 15);
  }
  b.fillStyle = hsl(gr[0], gr[1], gr[2]); b.fillRect(0, 238, W, H - 238);
  b.fillStyle = 'rgba(0,0,0,.07)';
  for (let y = 262; y < H; y += 30) b.fillRect(0, y, W, 2);
  b.fillStyle = 'rgba(0,0,0,.12)';
  for (let i = 0; i < 160; i++) b.fillRect(R() * W, 245 + R() * 150, 2, 2);
}
function initParts(){
  G.parts = [];
  const m = (TH.snow || TH.rain || TH.ember) ? 80 : 0;
  for (let i = 0; i < m; i++) G.parts.push({x:Math.random() * W, y:Math.random() * H, r:1 + Math.random() * 2, s:.6 + Math.random() * .8});
}

// ---------- Personnage réaliste (vue de profil, squelette animé) ----------
function limb(c, x1, y1, x2, y2, w, col){
  c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
}
function bone(c, x1, y1, x2, y2, w, shade){
  limb(c, x1, y1, x2, y2, w, P.suit);
  limb(c, x1, y1, x2, y2, 1.6, 'rgba(255,255,255,.85)');
  if (shade) limb(c, x1, y1, x2, y2, w, 'rgba(0,0,0,.28)');
}
function leg(c, hx, hy, th, kn, shade){
  const kx = hx + Math.sin(th) * 15, ky = hy + Math.cos(th) * 15, fa = th - kn;
  const fx = kx + Math.sin(fa) * 15, fy = ky + Math.cos(fa) * 15;
  bone(c, hx, hy, kx, ky, 8, shade); bone(c, kx, ky, fx, fy, 7, shade);
  c.fillStyle = shade ? '#bbb' : '#f5f5f5'; c.beginPath(); c.ellipse(fx + 3, fy + 1, 7, 3.5, 0, 0, 7); c.fill();
}
function arm(c, sx, sy, sh, el, shade){
  const ex = sx + Math.sin(sh) * 12, ey = sy + Math.cos(sh) * 12, fa = sh + el;
  const hx = ex + Math.sin(fa) * 11, hy = ey + Math.cos(fa) * 11;
  bone(c, sx, sy, ex, ey, 6, shade); bone(c, ex, ey, hx, hy, 5.5, shade);
  c.fillStyle = P.skin; c.beginPath(); c.arc(hx, hy, 3.2, 0, 7); c.fill();
}
// ph = phase de course, mv = 0 (immobile) à 1 (en course), t = temps pour la respiration
function drawPlayer(c, x, y, ph, mv, s, t){
  c.save(); c.translate(x, y); c.scale(s, s); c.lineCap = 'round';
  c.fillStyle = 'rgba(0,0,0,.22)'; c.beginPath(); c.ellipse(0, 0, 17, 4, 0, 0, 7); c.fill();
  c.translate(0, -Math.abs(Math.sin(ph)) * 2.5 * mv - Math.sin(t * 2.2) * .6 * (1 - mv));
  const sw = Math.sin(ph) * mv * .85, kn = a => mv * (.2 + Math.max(0, Math.cos(a)));
  const hipY = -30, idleArm = .08 * (1 - mv);
  leg(c, 0, hipY, -sw, kn(ph + Math.PI), true);
  arm(c, 0, hipY - 21, sw * 1.05 + idleArm, mv * 1.1 + .15, true);
  c.save(); c.translate(0, hipY); c.rotate(.14 * mv);
  c.fillStyle = P.suit; c.beginPath(); c.moveTo(-7, 0); c.lineTo(7, 0); c.lineTo(9, -22); c.lineTo(-9, -22); c.closePath(); c.fill();
  c.fillStyle = '#fff'; c.fillRect(-1, -22, 2, 22); c.fillRect(1.5, -19, 7, 9);
  c.fillStyle = '#1d2b3a'; c.font = 'bold 6px sans-serif'; c.textAlign = 'center'; c.fillText(String(P.num).slice(0, 3), 5, -12.5);
  c.fillStyle = P.skin; c.fillRect(-2.5, -27, 5, 6);
  c.save(); c.translate(1, -33);
  if (P.style === 'long'){ c.fillStyle = '#2a1a12'; c.beginPath(); c.ellipse(-7 - 2 * mv, 5, 5, 14, .1 + .3 * mv, 0, 7); c.fill(); }
  c.fillStyle = P.skin; c.beginPath(); c.ellipse(0, 0, 8, 9.5, 0, 0, 7); c.fill();
  c.beginPath(); c.moveTo(8, 1); c.lineTo(11, 3); c.lineTo(8, 4); c.fill();
  c.beginPath(); c.arc(-1.5, 1, 2, 0, 7); c.fillStyle = 'rgba(0,0,0,.15)'; c.fill();
  c.fillStyle = '#222'; c.beginPath(); c.arc(4, -1, 1.2, 0, 7); c.fill();
  c.fillStyle = '#2a1a12';
  if (P.style === 'court' || P.style === 'long'){ c.beginPath(); c.ellipse(-1, -3, 9, 7.5, 0, Math.PI * .95, Math.PI * 2.2); c.fill(); }
  if (P.style === 'casquette'){ c.fillStyle = '#e53935'; c.beginPath(); c.ellipse(0, -3, 9, 7.5, 0, Math.PI, Math.PI * 2); c.fill(); c.fillRect(2, -4, 12, 3); }
  c.restore(); c.restore();
  leg(c, 0, hipY, sw, kn(ph), false);
  arm(c, 0, hipY - 21, -sw * 1.05 + idleArm, mv * 1.1 + .15, false);
  c.restore();
}

// ---------- Poupée (la tête tourne : dos -> profil -> visage) ----------
function drawDoll(c, x, y, f){
  const w = Math.cos(f * Math.PI), a = Math.abs(w);
  c.save(); c.translate(x, y); c.scale(1.4, 1.4);
  c.fillStyle = '#f3f3f3'; c.fillRect(-9, -26, 6, 22); c.fillRect(3, -26, 6, 22);
  c.fillStyle = '#222'; c.fillRect(-11, -5, 9, 5); c.fillRect(2, -5, 9, 5);
  c.fillStyle = '#f7d23e'; c.fillRect(-14, -64, 5, 22); c.fillRect(9, -64, 5, 22);
  c.fillStyle = '#f2c9a0'; c.fillRect(-14, -43, 5, 5); c.fillRect(9, -43, 5, 5);
  c.fillStyle = '#f08a24'; c.beginPath(); c.moveTo(-9, -64); c.lineTo(9, -64); c.lineTo(17, -24); c.lineTo(-17, -24); c.fill();
  c.fillStyle = '#fff'; c.beginPath(); c.moveTo(-8, -64); c.lineTo(8, -64); c.lineTo(0, -56); c.fill();
  const px = 22 * w;
  c.fillStyle = '#111'; [px, -px].forEach(v => { c.beginPath(); c.ellipse(v, -76, 5, 11, 0, 0, 7); c.fill(); });
  c.fillStyle = '#e53935'; [px, -px].forEach(v => c.fillRect(v - 3, -88, 6, 4));
  c.fillStyle = w > 0 ? '#111' : '#f2c9a0';
  c.beginPath(); c.ellipse(0, -78, 17 * Math.max(.12, a), 19, 0, 0, 7); c.fill();
  if (w <= 0 && a > .3){
    c.fillStyle = '#111'; c.beginPath(); c.ellipse(0, -80, 17 * a, 17, 0, Math.PI, Math.PI * 2); c.fill();
    c.fillRect(-17 * a, -82, 34 * a, 7);
    c.fillStyle = 'rgba(240,100,110,.5)'; c.beginPath(); c.arc(-10 * a, -68, 3.5, 0, 7); c.arc(10 * a, -68, 3.5, 0, 7); c.fill();
    const red = f > .9; c.fillStyle = red ? '#e00' : '#222';
    if (red){ c.shadowColor = '#f00'; c.shadowBlur = 8; }
    c.beginPath(); c.arc(-6 * a, -73, 2.4, 0, 7); c.arc(6 * a, -73, 2.4, 0, 7); c.fill(); c.shadowBlur = 0;
    c.fillStyle = '#b3202a'; c.fillRect(-3 * a, -65, 6 * a, 1.8);
  }
  c.restore();
}

function draw(dt){
  const c = G.c, fog = c.tw.has(2);
  G.anim += dt;
  cx.save();
  if (G.shake > 0){ G.shake -= dt; cx.translate((Math.random() - .5) * 8, (Math.random() - .5) * 8); }
  cx.drawImage(BG, 0, 0);
  cx.fillStyle = 'rgba(255,255,255,.85)'; cx.fillRect(40, 255, 4, 125);
  for (let i = 0; i < 14; i++){
    cx.fillStyle = i % 2 ? '#111' : '#fff'; cx.fillRect(660, 255 + i * 9, 6, 9);
    cx.fillStyle = i % 2 ? '#fff' : '#111'; cx.fillRect(666, 255 + i * 9, 6, 9);
  }
  cx.globalAlpha = fog ? .12 : 1; drawDoll(cx, 725, 300, G.face); cx.globalAlpha = 1;
  const px = 52 + G.pos * 6.0;
  drawPlayer(cx, px, 340, G.ph, G.mv, 1.5, G.anim);

  for (const p of G.parts){
    if (TH.snow){ p.y += 40 * p.s * dt; p.x += Math.sin(G.anim + p.r) * 20 * dt; cx.fillStyle = '#fff'; cx.beginPath(); cx.arc(p.x, p.y, p.r, 0, 7); cx.fill(); }
    else if (TH.rain){ p.y += 650 * dt; p.x -= 90 * dt; cx.strokeStyle = 'rgba(200,220,255,.5)'; cx.lineWidth = 1; cx.beginPath(); cx.moveTo(p.x, p.y); cx.lineTo(p.x + 3, p.y - 12); cx.stroke(); }
    else { p.y -= 50 * p.s * dt; p.x += 15 * dt; cx.fillStyle = 'rgba(255,140,40,.9)'; cx.fillRect(p.x, p.y, p.r, p.r); }
    if (p.y > H) p.y = -10; if (p.y < -10) p.y = H; if (p.x > W) p.x = 0; if (p.x < 0) p.x = W;
  }
  if (TH.rain){
    if (Math.random() < .003) G.flash = .3;
    if (G.flash > 0){ cx.fillStyle = `rgba(255,255,255,${G.flash * 1.5})`; cx.fillRect(0, 0, W, H); G.flash -= dt; }
  }
  if (fog){ const g = cx.createLinearGradient(0, 0, W, 0); g.addColorStop(0, '#fff0'); g.addColorStop(1, '#fffd'); cx.fillStyle = g; cx.fillRect(0, 0, W, H); }
  if (!c.tw.has(9)){
    cx.fillStyle = G.phase === 'red' ? '#e00' : G.phase === 'fake' ? '#f2b705' : '#0b0';
    cx.beginPath(); cx.arc(30, 30, 10, 0, 7); cx.fill();
  }
  if (G.bub.left > 0 && G.ready){
    cx.font = 'bold 26px sans-serif'; cx.textAlign = 'center';
    const tw = cx.measureText(G.bub.t).width + 28;
    cx.fillStyle = '#fff'; cx.fillRect(675 - tw / 2, 60, tw, 44);
    cx.fillStyle = G.bub.t.startsWith('STOP') ? '#e00' : '#1d2b3a';
    cx.fillText(G.bub.t, 675, 91);
  }
  if (!G.ready){
    cx.fillStyle = '#fff'; cx.strokeStyle = '#1d2b3a'; cx.lineWidth = 6; cx.font = 'bold 90px sans-serif'; cx.textAlign = 'center';
    const t = G.cdN ? CDT[G.cdN - 1] : ''; cx.strokeText(t, W / 2, 190); cx.fillText(t, W / 2, 190);
  }
  cx.restore();

  $('prog').style.width = G.pos + '%';
  $('stam').style.width = (G.stam * 100) + '%';
  $('timer').textContent = c.tw.has(8) ? Math.max(0, c.time - G.t).toFixed(1) + ' s' : '';

  let h = 'Prépare-toi…';
  if (G.ready) h = G.face > .5 ? 'STOP : lâche la touche !' : (c.tw.has(5) ? 'GO : tape ESPACE plusieurs fois' : 'GO : maintiens ESPACE pour courir');
  if (G.paused) h = 'En pause';
  $('hint').textContent = h;
}

function loop(ts){
  const dt = Math.min(.05, (ts - last) / 1000 || 0); last = ts;
  if (G){
    if (!G.paused && !G.over) update(dt);
    if (G.over && G.bub.left > 0) G.bub.left -= dt;
    draw(G.paused ? 0 : dt);
  }
  requestAnimationFrame(loop);
}

// ---------- Contrôles ----------
function press(on, fresh){
  holding = on;
  if (on && fresh && G) G.taps++;
  $('runBtn').classList.toggle('on', on);
}
const RUN = ['Space', 'ArrowRight', 'KeyD'];
addEventListener('keydown', e => {
  const k = e.code;
  if (RUN.includes(k)){
    e.preventDefault();
    if (!modalOpen() && !ovOpen()) press(true, !e.repeat);
    return;
  }
  if (e.repeat) return;
  if (k === 'Enter'){
    if (ovOpen()){ e.preventDefault(); $('ovBtn').click(); }
    return;
  }
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  if (k === 'Escape'){ if (!closeModals()) togglePause(); }
  else if (k === 'KeyP') togglePause();
  else if (k === 'KeyR') restart();
  else if (k === 'KeyN') G && goLevel(G.c.n + 1);
  else if (k === 'KeyB') G && goLevel(G.c.n - 1);
  else if (k === 'KeyL') openModal('levels');
  else if (k === 'KeyH' || k === 'F1'){ e.preventDefault(); openModal('help'); }
  else if (k === 'KeyC') openModal('charBox');
  else if (k === 'KeyT') start(0);
  else if (k === 'KeyM'){ sound = !sound; updSound(); save(); if (!sound && 'speechSynthesis' in window) speechSynthesis.cancel(); }
});
addEventListener('keyup', e => { if (RUN.includes(e.code)) press(false); });
addEventListener('blur', () => { press(false); pauseGame(); });

const rb = $('runBtn');
rb.addEventListener('pointerdown', e => { e.preventDefault(); press(true, true); });
['pointerup', 'pointerleave', 'pointercancel'].forEach(t => rb.addEventListener(t, () => press(false)));

$('bPause').onclick = () => { $('bPause').blur(); togglePause(); };
$('bRestart').onclick = () => { $('bRestart').blur(); restart(); };
$('bLevels').onclick = () => openModal('levels');
$('bChar').onclick = () => openModal('charBox');
$('bHelp').onclick = () => openModal('help');
$('bSound').onclick = () => { sound = !sound; updSound(); save(); };
$('bTrain').onclick = () => start(0);
document.querySelectorAll('.close').forEach(b => b.onclick = closeModals);

// ---------- Niveaux, personnage, aide ----------
function buildGrid(){
  const g = $('grid'); g.innerHTML = '';
  for (let i = 1; i <= 100; i++){
    const b = document.createElement('button');
    b.textContent = i; b.disabled = i > unlocked;
    if (i % 10 === 0) b.className = 'boss';
    b.onclick = () => start(i);
    g.appendChild(b);
  }
}
function swatches(id, list, key){
  const box = $(id); box.innerHTML = '';
  list.forEach(col => {
    const b = document.createElement('button');
    b.style.background = col; b.setAttribute('aria-label', col);
    if (P[key] === col) b.className = 'sel';
    b.onclick = () => { P[key] = col; buildChar(); };
    box.appendChild(b);
  });
}
function buildChar(){
  swatches('suits', ['#029f8b', '#1e88e5', '#f2b705', '#8e44ad', '#e53935', '#ffffff'], 'suit');
  swatches('skins', ['#f2c9a0', '#d9a273', '#a8704a', '#6b4226'], 'skin');
  $('style').value = P.style; $('num').value = P.num;
  const p = $('pv').getContext('2d');
  p.clearRect(0, 0, 120, 140);
  drawPlayer(p, 60, 128, 0, 0, 1.6, 0);
}
$('style').onchange = e => { P.style = e.target.value; buildChar(); };
$('num').oninput = e => { const v = Math.max(1, Math.min(456, +e.target.value || 1)); P.num = String(v); const p = $('pv').getContext('2d'); p.clearRect(0, 0, 120, 140); drawPlayer(p, 60, 128, 0, 0, 1.6, 0); };

$('twList').innerHTML = TW.map(t => `<li><b>${t.n} :</b> ${t.d}</li>`).join('');

// ---------- Lancement ----------
updSound();
start(unlocked > 1 ? unlocked : 1);
G.paused = true;
showOv('1, 2, 3 Soleil', 'Cours quand la poupée dit « Go », arrête-toi quand elle dit « Stop ». Appuie sur H à tout moment pour l’aide.', 'Commencer', resume);
requestAnimationFrame(loop);
