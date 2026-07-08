/* =====================================================================
   NUMBER FACTORY ADVENTURE
   Vanilla JS game engine — no external libraries, fully offline.
===================================================================== */
'use strict';

/* ---------------------------------------------------------------------
   0. SMALL HELPERS
--------------------------------------------------------------------- */
const $ = (id) => document.getElementById(id);
const rand = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function announce(msg){ const el = $('liveRegion'); if(el){ el.textContent = ''; requestAnimationFrame(()=>el.textContent = msg); } }

/* ---------------------------------------------------------------------
   1. PERSISTENT STATE  (localStorage — this is a downloaded offline app,
      not a hosted Claude artifact, so normal browser storage is fine)
--------------------------------------------------------------------- */
const DEFAULT_STATE = {
  score: 0,
  coins: 0,
  streak: 0,
  correct: 0,
  wrong: 0,
  questionsAnswered: 0,
  totalResponseMs: 0,
  difficulty: 'easy',
  soundOn: true,
  musicOn: false,
  speechOn: true,
  highContrast: false,
  badges: []
};
let state = loadState();
function loadState(){
  try{
    const raw = localStorage.getItem('nfa_state');
    if(raw) return Object.assign({}, DEFAULT_STATE, JSON.parse(raw));
  }catch(e){ /* ignore corrupted storage */ }
  return Object.assign({}, DEFAULT_STATE);
}
function saveState(){
  try{ localStorage.setItem('nfa_state', JSON.stringify(state)); }catch(e){ /* storage unavailable */ }
}

/* ---------------------------------------------------------------------
   2. SCREEN NAVIGATION
--------------------------------------------------------------------- */
function showScreen(id){
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  $(id).classList.add('active');
}
document.querySelectorAll('[data-back]').forEach(btn=>{
  btn.addEventListener('click', ()=> showScreen(btn.dataset.back));
});

/* ---------------------------------------------------------------------
   3. AUDIO ENGINE  (Web Audio API — synthesized, no audio files needed)
--------------------------------------------------------------------- */
let audioCtx = null;
function ctx(){
  if(!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if(audioCtx.state === 'suspended') audioCtx.resume();
  return audioCtx;
}
function tone(freq, start, dur, type='sine', gainPeak=0.18){
  if(!state.soundOn) return;
  const c = ctx();
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0, c.currentTime + start);
  gain.gain.linearRampToValueAtTime(gainPeak, c.currentTime + start + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.001, c.currentTime + start + dur);
  osc.connect(gain).connect(c.destination);
  osc.start(c.currentTime + start);
  osc.stop(c.currentTime + start + dur + 0.05);
}
const SFX = {
  click: () => tone(520, 0, 0.08, 'square', 0.1),
  pickup: () => tone(660, 0, 0.06, 'triangle', 0.12),
  snap: () => { tone(880,0,0.08,'triangle',0.14); tone(1180,0.05,0.08,'triangle',0.1); },
  incorrect: () => { tone(300,0,0.18,'sawtooth',0.12); tone(220,0.12,0.22,'sawtooth',0.12); },
  success: () => { [523,659,784,1047].forEach((f,i)=>tone(f, i*0.09, 0.22,'triangle',0.16)); },
  cheer: () => { [784,988,1175,1568].forEach((f,i)=>tone(f, i*0.06, 0.3,'sine',0.14)); }
};

let musicTimer = null;
function startMusic(){
  if(!state.musicOn || musicTimer) return;
  const notes = [392,440,523,440,392,349,392,523];
  let i = 0;
  musicTimer = setInterval(()=>{
    if(state.musicOn && state.soundOn) tone(notes[i % notes.length], 0, 0.5, 'sine', 0.045);
    i++;
  }, 620);
}
function stopMusic(){ clearInterval(musicTimer); musicTimer = null; }

/* ---------------------------------------------------------------------
   4. SPEECH SYNTHESIS  (number-to-words + speak helper)
--------------------------------------------------------------------- */
const ONES_WORDS = ['zero','one','two','three','four','five','six','seven','eight','nine',
  'ten','eleven','twelve','thirteen','fourteen','fifteen','sixteen','seventeen','eighteen','nineteen'];
const TENS_WORDS = ['','','twenty','thirty','forty','fifty','sixty','seventy','eighty','ninety'];

function numberToWords(n){
  if(n === 0) return 'zero';
  let h = Math.floor(n/100), rest = n%100;
  let parts = [];
  if(h) parts.push(ONES_WORDS[h] + ' hundred');
  if(rest){
    if(rest < 20) parts.push(ONES_WORDS[rest]);
    else{
      const t = Math.floor(rest/10), o = rest%10;
      parts.push(TENS_WORDS[t] + (o ? '-' + ONES_WORDS[o] : ''));
    }
  }
  return parts.join(' ');
}
function speak(text){
  if(!state.speechOn || !('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.rate = 0.85;
  utter.pitch = 1.15;
  window.speechSynthesis.speak(utter);
}

/* ---------------------------------------------------------------------
   5. BRIX THE ROBOT MASCOT
--------------------------------------------------------------------- */
function buildBrixMarkup(){
  return `
    <div class="brix">
      <div class="brix-head">
        <div class="brix-antenna"></div>
        <div class="brix-eye left"></div>
        <div class="brix-eye right"></div>
        <div class="brix-mouth"></div>
      </div>
      <div class="brix-body"></div>
      <div class="brix-arm left"></div>
      <div class="brix-arm right"></div>
    </div>`;
}
$('brixHome').innerHTML = buildBrixMarkup();
$('brixGame').innerHTML = buildBrixMarkup();

let speechTimeout = null;
function brixSay(text, duration=2600){
  const bubble = $('brixSpeech');
  bubble.textContent = text;
  bubble.hidden = false;
  announce(text);
  clearTimeout(speechTimeout);
  speechTimeout = setTimeout(()=> bubble.hidden = true, duration);
}

/* ---------------------------------------------------------------------
   6. SVG PIECE GENERATORS
--------------------------------------------------------------------- */
// gradient defs injected once for the gold star
(function injectStarGradient(){
  const svgns = 'http://www.w3.org/2000/svg';
  const svg = document.getElementById('svgDefsRoot');
  const defs = svg.querySelector('defs');
  const grad = document.createElementNS(svgns,'linearGradient');
  grad.setAttribute('id','starGradient');
  grad.setAttribute('x1','0%'); grad.setAttribute('y1','0%'); grad.setAttribute('x2','100%'); grad.setAttribute('y2','100%');
  grad.innerHTML = `<stop offset="0%" stop-color="#fff6c9"/><stop offset="55%" stop-color="#ffd23f"/><stop offset="100%" stop-color="#e0a800"/>`;
  defs.appendChild(grad);
})();

function makeHundredBlock(){
  const el = document.createElement('div');
  el.className = 'piece hundred-block';
  el.dataset.type = 'hundreds';
  el.setAttribute('tabindex','0');
  el.setAttribute('role','img');
  el.setAttribute('aria-label','Hundreds block, worth one hundred');
  const grid = document.createElement('div');
  grid.className = 'hundred-grid';
  for(let i=0;i<100;i++){
    const cube = document.createElement('div');
    cube.className = 'hundred-cube';
    grid.appendChild(cube);
  }
  el.appendChild(grid);
  return el;
}
function makeDiamondRod(){
  const el = document.createElement('div');
  el.className = 'piece diamond-rod';
  el.dataset.type = 'tens';
  el.setAttribute('tabindex','0');
  el.setAttribute('role','img');
  el.setAttribute('aria-label','Diamond rod, worth ten');
  for(let i=0;i<10;i++){
    const d = document.createElement('div');
    d.className = 'diamond';
    el.appendChild(d);
  }
  return el;
}
function makeGoldStar(){
  const el = document.createElement('div');
  el.className = 'piece gold-star';
  el.dataset.type = 'ones';
  el.setAttribute('tabindex','0');
  el.setAttribute('role','img');
  el.setAttribute('aria-label','Gold star, worth one');
  el.innerHTML = `<svg viewBox="0 0 100 100"><use href="#tpl-star"/></svg>`;
  return el;
}
function makePiece(type){
  if(type === 'hundreds') return makeHundredBlock();
  if(type === 'tens') return makeDiamondRod();
  return makeGoldStar();
}

/* ---------------------------------------------------------------------
   7. CONFETTI / CELEBRATION CANVAS
--------------------------------------------------------------------- */
const confettiCanvas = $('confettiCanvas');
const cctx = confettiCanvas.getContext('2d');
function resizeCanvas(){ confettiCanvas.width = innerWidth; confettiCanvas.height = innerHeight; }
resizeCanvas();
window.addEventListener('resize', resizeCanvas);

let confettiParticles = [];
let confettiRAF = null;
const CONFETTI_COLORS = ['#7c6cf0','#21d6b5','#ffd23f','#ff7fa8','#4c8dff'];
function launchConfetti(count = 90){
  for(let i=0;i<count;i++){
    confettiParticles.push({
      x: Math.random()*confettiCanvas.width,
      y: -20 - Math.random()*200,
      vx: (Math.random()-0.5)*3,
      vy: 2 + Math.random()*3.5,
      size: 5 + Math.random()*6,
      color: CONFETTI_COLORS[rand(0,CONFETTI_COLORS.length-1)],
      rot: Math.random()*Math.PI,
      vr: (Math.random()-0.5)*0.3,
      life: 0
    });
  }
  if(!confettiRAF) confettiTick();
}
function confettiTick(){
  cctx.clearRect(0,0,confettiCanvas.width,confettiCanvas.height);
  confettiParticles.forEach(p=>{
    p.x += p.vx; p.y += p.vy; p.rot += p.vr; p.life++;
    cctx.save();
    cctx.translate(p.x,p.y);
    cctx.rotate(p.rot);
    cctx.fillStyle = p.color;
    cctx.fillRect(-p.size/2,-p.size/2,p.size,p.size*0.6);
    cctx.restore();
  });
  confettiParticles = confettiParticles.filter(p => p.y < confettiCanvas.height + 40 && p.life < 400);
  if(confettiParticles.length){
    confettiRAF = requestAnimationFrame(confettiTick);
  }else{
    confettiRAF = null;
    cctx.clearRect(0,0,confettiCanvas.width,confettiCanvas.height);
  }
}

/* ---------------------------------------------------------------------
   8. REWARD / BADGE SYSTEM
--------------------------------------------------------------------- */
const BADGE_DEFS = [
  { id:'first_builder',   name:'First Builder',        icon:'🔧', test:(s)=> s.correct >= 1 },
  { id:'number_hero',     name:'Number Hero',          icon:'🦸', test:(s)=> s.correct >= 10 },
  { id:'place_value_champ',name:'Place Value Champion',icon:'👑', test:(s)=> s.correct >= 25 },
  { id:'factory_master',  name:'Factory Master',       icon:'🏭', test:(s)=> s.correct >= 50 },
  { id:'streak_star',     name:'Streak Star',          icon:'🔥', test:(s)=> s.streak >= 5 }
];
function checkBadges(){
  BADGE_DEFS.forEach(b=>{
    if(!state.badges.includes(b.id) && b.test(state)){
      state.badges.push(b.id);
      showReward(b.icon, 'New Badge!', b.name);
    }
  });
}
function showReward(icon, title, text){
  $('rewardIcon').textContent = icon;
  $('rewardTitle').textContent = title;
  $('rewardText').textContent = text;
  $('rewardOverlay').hidden = false;
  SFX.cheer();
  launchConfetti(70);
}
$('btnRewardClose').addEventListener('click', ()=> $('rewardOverlay').hidden = true);

function renderBadgeShelf(){
  const shelf = $('badgeShelf');
  shelf.innerHTML = '';
  BADGE_DEFS.forEach(b=>{
    const earned = state.badges.includes(b.id);
    const div = document.createElement('div');
    div.className = 'badge' + (earned ? '' : ' locked');
    div.innerHTML = `<div class="badge-icon">${b.icon}</div>${b.name}`;
    shelf.appendChild(div);
  });
}

/* ---------------------------------------------------------------------
   9. NUMBER GENERATION BY DIFFICULTY
--------------------------------------------------------------------- */
function generateNumber(difficulty){
  let h,t,o;
  switch(difficulty){
    case 'easy':      h = rand(1,9); t = 0; o = 0; break;
    case 'medium':    h = rand(1,9); t = rand(1,9); o = 0; break;
    case 'hard':      h = rand(1,9); t = rand(0,9); o = rand(1,9); break;
    case 'challenge':
    default:{
      const pool = ['easy','medium','hard'];
      return generateNumber(pool[rand(0,2)]);
    }
  }
  const value = h*100 + t*10 + o;
  return { h, t, o, value };
}

/* ---------------------------------------------------------------------
   10. GAME SESSION STATE
--------------------------------------------------------------------- */
const session = {
  mode: 'build',
  difficulty: 'easy',
  current: null,       // { h, t, o, value }
  questionStart: 0,
  placed: { hundreds:0, tens:0, ones:0 }
};

/* ---------------------------------------------------------------------
   11. MODE SELECT SCREEN WIRING
--------------------------------------------------------------------- */
$('btnStart').addEventListener('click', ()=>{ SFX.click(); showScreen('screen-modes'); });
$('btnTeacher').addEventListener('click', ()=>{ SFX.click(); updateTeacherDashboard(); showScreen('screen-teacher'); });
$('btnSettings').addEventListener('click', ()=>{ SFX.click(); showScreen('screen-settings'); });

document.querySelectorAll('.mode-card').forEach(card=>{
  card.addEventListener('click', ()=>{
    SFX.click();
    document.querySelectorAll('.mode-card').forEach(c=>c.classList.remove('selected'));
    card.classList.add('selected');
    session.mode = card.dataset.mode;
    startGame();
  });
});
document.querySelectorAll('.chip').forEach(chip=>{
  chip.addEventListener('click', ()=>{
    SFX.click();
    document.querySelectorAll('.chip').forEach(c=>c.classList.remove('selected'));
    chip.classList.add('selected');
    session.difficulty = chip.dataset.diff;
    state.difficulty = chip.dataset.diff;
    saveState();
  });
});
// pre-select saved difficulty
(function initDifficultyChip(){
  const chip = document.querySelector(`.chip[data-diff="${state.difficulty}"]`);
  if(chip) chip.classList.add('selected');
  session.difficulty = state.difficulty;
})();

/* ---------------------------------------------------------------------
   12. GAME FLOW
--------------------------------------------------------------------- */
function startGame(){
  showScreen('screen-game');
  updateHUD();
  nextQuestion();
}
function updateHUD(){
  $('hudScore').textContent = state.score;
  $('hudCoins').textContent = state.coins;
  $('hudStreak').textContent = state.streak;
}
function nextQuestion(){
  $('feedbackBanner').hidden = true;
  $('expandedForm').hidden = true;
  session.current = generateNumber(session.difficulty);
  session.questionStart = Date.now();
  session.placed = { hundreds:0, tens:0, ones:0 };

  const mode = session.difficulty === 'challenge'
    ? ['build','count','missing','expanded','word','compare'][rand(0,5)]
    : session.mode;

  session.activeMode = mode;

  const buildWS = $('buildWorkspace');
  const choiceWS = $('choiceWorkspace');

  if(mode === 'build'){
    buildWS.hidden = false; choiceWS.hidden = true;
    setupBuildQuestion();
  }else{
    buildWS.hidden = true; choiceWS.hidden = false;
    setupChoiceQuestion(mode);
  }
}

/* ---------------------------------------------------------------------
   13. BUILD-THE-NUMBER MODE
--------------------------------------------------------------------- */
function setupBuildQuestion(){
  const { h, t, o, value } = session.current;
  $('questionPrompt').textContent = 'Build the Number';
  $('questionTarget').textContent = value;
  speak(numberToWords(value));

  // reset drop zones
  ['hundreds','tens','ones'].forEach(z=>{
    document.querySelector(`.column-drop[data-zone="${z}"]`).innerHTML = '';
    $(`count${cap(z)}`).textContent = '0';
  });

  const tray = $('pieceTray');
  tray.innerHTML = '';
  const pieces = [];
  for(let i=0;i<h;i++) pieces.push('hundreds');
  for(let i=0;i<t;i++) pieces.push('tens');
  for(let i=0;i<o;i++) pieces.push('ones');
  shuffleArray(pieces).forEach(type=>{
    const piece = makePiece(type);
    attachDrag(piece);
    tray.appendChild(piece);
  });
}
function cap(s){ return s.charAt(0).toUpperCase()+s.slice(1); }
function shuffleArray(arr){
  for(let i=arr.length-1;i>0;i--){ const j=rand(0,i); [arr[i],arr[j]]=[arr[j],arr[i]]; }
  return arr;
}

/* ---- drag & drop (pointer events: works for mouse, touch, pen) ---- */
let dragCtx = null;
function attachDrag(piece){
  piece.addEventListener('pointerdown', onPointerDown);
  piece.addEventListener('keydown', onPieceKeydown);
}
function onPointerDown(e){
  const piece = e.currentTarget;
  piece.setPointerCapture(e.pointerId);
  const rect = piece.getBoundingClientRect();
  dragCtx = {
    piece,
    offsetX: e.clientX - rect.left,
    offsetY: e.clientY - rect.top,
    originParent: piece.parentElement,
    width: rect.width, height: rect.height
  };
  piece.classList.add('dragging');
  piece.style.width = rect.width + 'px';
  piece.style.height = rect.height + 'px';
  document.body.appendChild(piece);
  positionDragPiece(e.clientX, e.clientY);
  SFX.pickup();
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
}
function positionDragPiece(x,y){
  if(!dragCtx) return;
  dragCtx.piece.style.left = (x - dragCtx.offsetX) + 'px';
  dragCtx.piece.style.top = (y - dragCtx.offsetY) + 'px';
  dragCtx.piece.style.position = 'fixed';
}
function onPointerMove(e){
  if(!dragCtx) return;
  positionDragPiece(e.clientX, e.clientY);
  document.querySelectorAll('.column-drop').forEach(z=>{
    const r = z.getBoundingClientRect();
    const hit = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    z.classList.toggle('drag-over', hit);
  });
}
function onPointerUp(e){
  if(!dragCtx) return;
  const { piece } = dragCtx;
  window.removeEventListener('pointermove', onPointerMove);
  window.removeEventListener('pointerup', onPointerUp);
  piece.classList.remove('dragging');
  piece.style.position = '';
  piece.style.left = ''; piece.style.top = ''; piece.style.width=''; piece.style.height='';

  let dropZone = null;
  document.querySelectorAll('.column-drop').forEach(z=>{
    const r = z.getBoundingClientRect();
    if(e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) dropZone = z;
    z.classList.remove('drag-over');
  });

  if(dropZone && dropZone.dataset.zone === piece.dataset.type){
    dropZone.appendChild(piece);
    piece.classList.add('bounce');
    setTimeout(()=>piece.classList.remove('bounce'), 400);
    SFX.snap();
  }else if(dropZone){
    // wrong column: reject, return to tray
    $('pieceTray').appendChild(piece);
    piece.classList.add('reject');
    setTimeout(()=>piece.classList.remove('reject'), 400);
  }else{
    dragCtx.originParent.appendChild(piece);
  }
  updateColumnCounts();
  dragCtx = null;
}
function onPieceKeydown(e){
  const piece = e.currentTarget;
  const key = e.key.toLowerCase();
  const map = { h:'hundreds', t:'tens', o:'ones' };
  if(map[key] && map[key] === piece.dataset.type){
    document.querySelector(`.column-drop[data-zone="${map[key]}"]`).appendChild(piece);
    piece.classList.add('bounce');
    setTimeout(()=>piece.classList.remove('bounce'), 400);
    SFX.snap();
    updateColumnCounts();
  }else if(map[key]){
    piece.classList.add('reject');
    setTimeout(()=>piece.classList.remove('reject'), 400);
  }
}
function updateColumnCounts(){
  ['hundreds','tens','ones'].forEach(z=>{
    const n = document.querySelector(`.column-drop[data-zone="${z}"]`).children.length;
    session.placed[z] = n;
    $(`count${cap(z)}`).textContent = n;
  });
}

$('btnCheck').addEventListener('click', ()=>{
  SFX.click();
  const { h, t, o } = session.current;
  const ok = session.placed.hundreds === h && session.placed.tens === t && session.placed.ones === o;
  handleAnswer(ok, { showExpanded: true });
});

/* ---------------------------------------------------------------------
   14. CHOICE-BASED MODES: count / missing / expanded / word / compare
--------------------------------------------------------------------- */
function setupChoiceQuestion(mode){
  const visual = $('choiceVisual');
  const options = $('choiceOptions');
  visual.innerHTML = ''; options.innerHTML = '';
  const { h, t, o, value } = session.current;

  if(mode === 'count'){
    $('questionPrompt').textContent = 'Count the Objects — how many in all?';
    $('questionTarget').textContent = '';
    renderStaticPieces(visual, h, t, o);
    buildOptions(options, value, [value-10, value+10, value+1]);
  }
  else if(mode === 'missing'){
    const digits = [h,t,o];
    const blankIdx = rand(0,2);
    const labels = ['H','T','O'];
    $('questionPrompt').textContent = 'Missing Digit — what goes in the blank?';
    const displayDigits = digits.map((d,i)=> i===blankIdx ? '?' : d);
    $('questionTarget').textContent = displayDigits.join(' ') + `  (${labels.join(' ')}) = ${value}`;
    const answer = digits[blankIdx];
    buildOptions(options, answer, [clamp(answer+1,0,9), clamp(answer-1,0,9), clamp(answer+2,0,9)]);
  }
  else if(mode === 'expanded'){
    $('questionPrompt').textContent = 'Expanded Form — which matches this number?';
    $('questionTarget').textContent = value;
    const correctText = `${h*100} + ${t*10} + ${o}`;
    const wrong1 = `${o*100} + ${t*10} + ${h}`;
    const wrong2 = `${h*100} + ${o*10} + ${t}`;
    buildTextOptions(options, correctText, [wrong1, wrong2].filter(w=>w!==correctText));
  }
  else if(mode === 'word'){
    $('questionPrompt').textContent = 'Word Form — which words match this number?';
    $('questionTarget').textContent = value;
    const correctText = capitalizeWords(numberToWords(value));
    const decoy = generateNumber(session.difficulty === 'challenge' ? 'hard' : session.difficulty).value;
    const decoy2 = clamp(value + rand(1,9),100,999);
    buildTextOptions(options, correctText, [capitalizeWords(numberToWords(decoy)), capitalizeWords(numberToWords(decoy2))].filter(w=>w!==correctText));
  }
  else if(mode === 'compare'){
    const other = generateNumber(session.difficulty === 'challenge' ? 'hard' : session.difficulty).value;
    $('questionPrompt').textContent = 'Compare Numbers — which is greater?';
    visual.innerHTML = `<div class="compare-card">${value}</div><div class="compare-card">${other}</div>`;
    const correctVal = Math.max(value, other);
    const btnA = document.createElement('button');
    btnA.className = 'choice-btn'; btnA.textContent = value;
    const btnB = document.createElement('button');
    btnB.className = 'choice-btn'; btnB.textContent = other;
    [btnA, btnB].forEach(btn=>{
      btn.addEventListener('click', ()=>{
        SFX.click();
        const chosen = Number(btn.textContent);
        flashChoice(btn, chosen === correctVal);
        handleAnswer(chosen === correctVal, {});
      });
    });
    options.appendChild(btnA); options.appendChild(btnB);
    if(value === other) return setupChoiceQuestion(mode); // avoid ties
    return;
  }
}
function renderStaticPieces(container, h, t, o){
  for(let i=0;i<h;i++) container.appendChild(makeHundredBlock());
  for(let i=0;i<t;i++) container.appendChild(makeDiamondRod());
  for(let i=0;i<o;i++) container.appendChild(makeGoldStar());
  container.querySelectorAll('.piece').forEach(p=>{ p.removeAttribute('tabindex'); p.style.cursor='default'; });
}
function capitalizeWords(s){ return s.replace(/(^|\s|-)([a-z])/g, (m,pre,ch)=>pre+ch.toUpperCase()); }
function buildOptions(container, correct, wrongsRaw){
  const wrongs = wrongsRaw.filter(w=>w!==correct).slice(0,3);
  const opts = shuffleArray([correct, ...wrongs]);
  opts.forEach(val=>{
    const btn = document.createElement('button');
    btn.className = 'choice-btn';
    btn.textContent = val;
    btn.addEventListener('click', ()=>{
      SFX.click();
      const ok = val === correct;
      flashChoice(btn, ok);
      handleAnswer(ok, {});
    });
    container.appendChild(btn);
  });
}
function buildTextOptions(container, correct, wrongs){
  const opts = shuffleArray([correct, ...wrongs]);
  opts.forEach(text=>{
    const btn = document.createElement('button');
    btn.className = 'choice-btn';
    btn.textContent = text;
    btn.addEventListener('click', ()=>{
      SFX.click();
      const ok = text === correct;
      flashChoice(btn, ok);
      handleAnswer(ok, {});
    });
    container.appendChild(btn);
  });
}
function flashChoice(btn, ok){
  btn.classList.add(ok ? 'correct-flash' : 'wrong-flash');
}

/* ---------------------------------------------------------------------
   15. ANSWER HANDLING (shared by all modes)
--------------------------------------------------------------------- */
function handleAnswer(correct, opts){
  const responseMs = Date.now() - session.questionStart;
  state.questionsAnswered++;
  state.totalResponseMs += responseMs;

  const banner = $('feedbackBanner');
  banner.hidden = false;

  if(correct){
    state.correct++;
    state.streak++;
    state.score += 10 + Math.min(state.streak, 10);
    state.coins += 2;
    banner.className = 'feedback-banner correct';
    banner.textContent = '🎉 Fantastic!';
    brixSay('Fantastic! 🎉');
    SFX.success();
    launchConfetti(60);

    if(opts && opts.showExpanded){
      const { h, t, o, value } = session.current;
      $('expH').textContent = h*100;
      $('expT').textContent = t*10;
      $('expO').textContent = o;
      $('expTotal').textContent = value;
      $('expandedForm').hidden = false;
    }
    speak(`Yes! ${session.current.value} is ${numberToWords(session.current.value)}.`);
    checkBadges();
    saveState();
    updateHUD();
    setTimeout(nextQuestion, 2600);
  }else{
    state.wrong++;
    state.streak = 0;
    banner.className = 'feedback-banner incorrect';
    banner.textContent = '💡 Almost! Let\'s try again.';
    brixSay("Almost! Let's try again.");
    SFX.incorrect();
    saveState();
    updateHUD();
    // allow another attempt; for build mode, kick wrong pieces back after a beat
    setTimeout(()=>{ banner.hidden = true; }, 2200);
  }
}

/* ---------------------------------------------------------------------
   16. HINT & SPEAK BUTTONS
--------------------------------------------------------------------- */
$('btnSpeak').addEventListener('click', ()=>{
  SFX.click();
  if(session.current) speak(numberToWords(session.current.value));
});
$('btnHint').addEventListener('click', ()=>{
  SFX.click();
  if(!session.current) return;
  const { h, t, o, value } = session.current;
  brixSay(`${value} has ${h} hundred${h!==1?'s':''}, ${t} ten${t!==1?'s':''}, ${o} one${o!==1?'s':''}.`, 4000);
});

/* ---------------------------------------------------------------------
   17. TEACHER DASHBOARD
--------------------------------------------------------------------- */
function updateTeacherDashboard(){
  $('statScore').textContent = state.score;
  $('statCorrect').textContent = state.correct;
  $('statWrong').textContent = state.wrong;
  const total = state.correct + state.wrong;
  $('statAccuracy').textContent = total ? Math.round((state.correct/total)*100) + '%' : '0%';
  const avg = state.questionsAnswered ? (state.totalResponseMs / state.questionsAnswered / 1000) : 0;
  $('statAvgTime').textContent = avg.toFixed(1) + 's';
  $('statQuestions').textContent = state.questionsAnswered;
  $('statDifficulty').textContent = cap(state.difficulty);
  $('statBadges').textContent = state.badges.length;
  renderBadgeShelf();
}
$('btnResetStats').addEventListener('click', ()=>{
  if(!confirm('Reset all student progress? This cannot be undone.')) return;
  const keepSettings = { soundOn: state.soundOn, musicOn: state.musicOn, speechOn: state.speechOn, highContrast: state.highContrast, difficulty: state.difficulty };
  state = Object.assign({}, DEFAULT_STATE, keepSettings);
  saveState();
  updateTeacherDashboard();
  updateHUD();
});

/* ---------------------------------------------------------------------
   18. SETTINGS WIRING
--------------------------------------------------------------------- */
$('toggleSound').checked = state.soundOn;
$('toggleMusic').checked = state.musicOn;
$('toggleSpeech').checked = state.speechOn;
$('toggleContrast').checked = state.highContrast;
$('selectDifficulty').value = state.difficulty;
document.body.classList.toggle('high-contrast', state.highContrast);

$('toggleSound').addEventListener('change', e=>{ state.soundOn = e.target.checked; syncSoundIcon(); saveState(); });
$('toggleMusic').addEventListener('change', e=>{ state.musicOn = e.target.checked; saveState(); state.musicOn ? startMusic() : stopMusic(); });
$('toggleSpeech').addEventListener('change', e=>{ state.speechOn = e.target.checked; saveState(); });
$('toggleContrast').addEventListener('change', e=>{
  state.highContrast = e.target.checked;
  document.body.classList.toggle('high-contrast', state.highContrast);
  saveState();
});
$('selectDifficulty').addEventListener('change', e=>{
  state.difficulty = e.target.value;
  session.difficulty = e.target.value;
  saveState();
  document.querySelectorAll('.chip').forEach(c=>c.classList.toggle('selected', c.dataset.diff === e.target.value));
});

function syncSoundIcon(){
  const icon = state.soundOn ? '🔊' : '🔇';
  $('btnSound').textContent = icon;
  $('btnSound').setAttribute('aria-pressed', String(state.soundOn));
}
$('btnSound').addEventListener('click', ()=>{
  state.soundOn = !state.soundOn;
  syncSoundIcon();
  saveState();
  if(state.soundOn) SFX.click();
});
syncSoundIcon();

/* ---------------------------------------------------------------------
   19. FULLSCREEN
--------------------------------------------------------------------- */
$('btnFullscreen').addEventListener('click', ()=>{
  SFX.click();
  if(!document.fullscreenElement){
    document.documentElement.requestFullscreen?.().catch(()=>{});
  }else{
    document.exitFullscreen?.();
  }
});

/* ---------------------------------------------------------------------
   20. FIRST-INTERACTION AUDIO UNLOCK (autoplay policies)
--------------------------------------------------------------------- */
function unlockAudioOnce(){
  ctx();
  if(state.musicOn) startMusic();
  window.removeEventListener('pointerdown', unlockAudioOnce);
}
window.addEventListener('pointerdown', unlockAudioOnce);

/* ---------------------------------------------------------------------
   21. INITIAL WELCOME
--------------------------------------------------------------------- */
setTimeout(()=> brixSay("Hi! I'm Brix! Let's build some numbers!", 3400), 600);
