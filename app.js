'use strict';
/* ═══════════════════════════════════════════════════════════
   app.js  v2.0 — Cyberpunk Quantum Sandbox
   Features:
     1. Interactive Sandbox Mode (Drag-and-Drop Circuit Builder)
     2. Multi-Qubit Bloch View + Entanglement Visualizer
     3. Cyberpunk UI/UX Polish (glowing pulses, neon effects)
     4. Slerp Wavefunction Animation (geodesic Bloch paths)
     5. Quantum Noise Simulation (T1/T2/Depolarizing)
   ═══════════════════════════════════════════════════════════ */

// ── App state ──────────────────────────────────────────────
let currentAlgo     = null;
let stateHistory    = [];
let currentStep     = -1;
let isPlaying       = false;
let playTimer       = null;
let selectedQubit   = 0;
let measureResults  = {};
let currentCategory = 'protocol';
let appMode         = 'guided';   // 'guided' | 'sandbox'

// ── Multi-Bloch state (one entry per qubit) ────────────────
const blochInstances = [];  // { scene, camera, renderer, arrow, tip, trail, trailPoints, animFrom, animTo, animT, animDur, animQuat }
let numQubits = 1;

// ── Colour palette ─────────────────────────────────────────
const CLR = {
  cyan:   0x00e5ff,
  violet: 0x9c27b0,
  violet2:0xba68c8,
  green:  0x00ff9d,
  amber:  0xffd740,
  red:    0xff1744,
  white:  0xe3f2fd,
  dim:    0x0c2040,
};

// ── SLERP helpers ──────────────────────────────────────────
// Convert Bloch vector to THREE.Quaternion representing the rotation
// from +Z (|0⟩) to the bloch vector direction, then slerp between them.
function blochToQuat(bv) {
  // Map Bloch→Three.js: bloch.x→three.x, bloch.y→three.z, bloch.z→three.y
  const tx = bv.x, ty = bv.z, tz = bv.y;
  const len = Math.sqrt(tx*tx + ty*ty + tz*tz);
  if (len < 0.001) return new THREE.Quaternion();
  const dir = new THREE.Vector3(tx/len, ty/len, tz/len);
  const up  = new THREE.Vector3(0, 1, 0);   // Three.js +Y = Bloch +Z = |0⟩
  const q   = new THREE.Quaternion();
  q.setFromUnitVectors(up, dir);
  return q;
}

// ═══════════════════════════════════════════════════════════
//  INIT
// ═══════════════════════════════════════════════════════════
window.addEventListener('DOMContentLoaded', () => {
  buildNav('protocol');
  initAllBloch(1);
  bindControls();
  bindNoiseSlider();
  bindTwoQSlider();
  bindSandbox();
  const first = PROTOCOLS[0];
  loadAlgorithm(first);
  requestAnimationFrame(renderLoop);
});

// ── Mode switch ────────────────────────────────────────────
function switchMode(mode) {
  appMode = mode;
  document.getElementById('mode-guided').classList.toggle('active', mode === 'guided');
  document.getElementById('mode-sandbox').classList.toggle('active', mode === 'sandbox');
  document.getElementById('guided-nav-area').style.display = mode === 'guided' ? '' : 'none';
  document.getElementById('guided-panel').style.display    = mode === 'guided' ? '' : 'none';
  document.getElementById('sandbox-panel').style.display   = mode === 'sandbox' ? '' : 'none';

  if (mode === 'sandbox') {
    document.getElementById('bloch-title-mode').textContent = 'Sandbox — Bloch Sphere';
    initSandboxMode();
  } else {
    document.getElementById('bloch-title-mode').textContent = 'Bloch Sphere';
    if (currentAlgo) loadAlgorithm(currentAlgo);
  }
}

// ── Category switch ────────────────────────────────────────
function switchCategory(cat) {
  currentCategory = cat;
  document.getElementById('tab-protocols').classList.toggle('active', cat === 'protocol');
  document.getElementById('tab-algorithms').classList.toggle('active', cat === 'algorithm');
  buildNav(cat);
  const list = cat === 'protocol' ? PROTOCOLS : ALGORITHMS;
  loadAlgorithm(list[0]);
}

// ── Nav buttons ────────────────────────────────────────────
function buildNav(cat) {
  const nav  = document.getElementById('algo-nav');
  const list = cat === 'protocol' ? PROTOCOLS : ALGORITHMS;
  nav.innerHTML = '';
  list.forEach((a, i) => {
    const btn = document.createElement('button');
    btn.className = 'algo-btn' + (cat === 'protocol' ? ' proto' : '') + (i === 0 ? ' active' : '');
    btn.textContent = a.name;
    btn.dataset.id  = a.id;
    btn.onclick = () => {
      nav.querySelectorAll('.algo-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      loadAlgorithm(a);
    };
    nav.appendChild(btn);
  });
}

// ── Load algorithm/protocol ────────────────────────────────
function loadAlgorithm(algo) {
  stopPlay();
  currentAlgo    = algo;
  measureResults = {};
  selectedQubit  = 0;
  numQubits      = algo.qubits;
  buildQubitTabs(algo.qubits);
  initAllBloch(algo.qubits);
  buildStateHistory(algo);
  currentStep = -1;
  renderAll();
  updateStepInfo(-1);
  document.getElementById('algo-desc').textContent = algo.description;
}

// ── Build state snapshots ──────────────────────────────────
function buildStateHistory(algo) {
  stateHistory = [];
  let qs = new QuantumState(algo.qubits);
  stateHistory.push(qs.clone());
  for (const step of algo.steps) {
    qs = applyStep(qs, step);
    stateHistory.push(qs.clone());
  }
  document.getElementById('step-tot').textContent = algo.steps.length;
}

function applyStep(qs, step) {
  const q = qs.clone();
  switch (step.type) {
    case 'gate': {
      const G = typeof GATES[step.gate] === 'function'
        ? GATES[step.gate](step.param || 0)
        : GATES[step.gate];
      q.gate(G, step.qubit);
      break;
    }
    case 'cnot':    q.cnot(step.control, step.target);               break;
    case 'cz':      q.cz(step.control, step.target);                 break;
    case 'swap':    q.swap(step.a, step.b);                          break;
    case 'cphase':  q.cphase(step.control, step.target, step.theta); break;
    case 'toffoli': q.toffoli(step.c1, step.c2, step.target);        break;
    case 'measure': {
      const stepIdx = stateHistory.length;
      const outcome = q.measure(step.qubit);
      measureResults[stepIdx] = { qubit: step.qubit, outcome };
      break;
    }
    case 'barrier': break;
  }
  return q;
}

// ═══════════════════════════════════════════════════════════
//  STEP LOGIC
// ═══════════════════════════════════════════════════════════
function goToStep(n) {
  n = Math.max(-1, Math.min(currentAlgo.steps.length - 1, n));
  if (n === currentStep) return;
  const prevStep = currentStep;
  currentStep = n;
  renderAll();
  updateStepInfo(n);
  animateAllBlochTransition(prevStep, n);
  triggerWirePulse(n);
}

function goNext()  { goToStep(currentStep + 1); }
function goPrev()  { goToStep(currentStep - 1); }
function goReset() {
  measureResults = {};
  buildStateHistory(currentAlgo);
  blochInstances.forEach(bi => { bi.trailPoints = []; updateTrailGeometry(bi); });
  goToStep(-1);
}

// ── Auto-play ──────────────────────────────────────────────
function startPlay() {
  isPlaying = true;
  document.getElementById('btn-play').textContent = '⏸';
  document.getElementById('btn-play').classList.add('playing');
  setStatus('RUNNING', true);
  scheduleNext();
}
function stopPlay() {
  isPlaying = false;
  if (playTimer) { clearTimeout(playTimer); playTimer = null; }
  document.getElementById('btn-play').textContent = '▶';
  document.getElementById('btn-play').classList.remove('playing');
  setStatus('READY', false);
}
function scheduleNext() {
  if (!isPlaying) return;
  const delay = 1850 - parseInt(document.getElementById('speed-slider').value);
  playTimer = setTimeout(() => {
    if (currentStep >= currentAlgo.steps.length - 1) { stopPlay(); return; }
    goNext();
    scheduleNext();
  }, delay);
}

function setStatus(label, busy) {
  document.getElementById('status-label').textContent = label;
  const dot = document.getElementById('status-dot');
  dot.className = 'status-dot' + (busy ? ' busy' : '') +
    (QuantumNoise.level > 0.01 ? ' noise-active' : '');
}

// ── Controls ───────────────────────────────────────────────
function bindControls() {
  document.getElementById('btn-reset').onclick = goReset;
  document.getElementById('btn-prev').onclick  = goPrev;
  document.getElementById('btn-next').onclick  = goNext;
  document.getElementById('btn-play').onclick  = () => isPlaying ? stopPlay() : startPlay();
}

// ── Qubit selector tabs ────────────────────────────────────
function buildQubitTabs(n) {
  const el = document.getElementById('qubit-tabs');
  el.innerHTML = '';
  for (let k = 0; k < n; k++) {
    const btn = document.createElement('button');
    btn.className = 'qubit-tab' + (k === 0 ? ' active' : '');
    btn.textContent = 'q' + k;
    btn.onclick = () => {
      document.querySelectorAll('.qubit-tab').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      selectedQubit = k;
      renderPhasor(currentQS());
    };
    el.appendChild(btn);
  }
}

function currentQS() {
  const idx = currentStep + 1;
  return stateHistory[idx] || stateHistory[0];
}

// ═══════════════════════════════════════════════════════════
//  RENDER ALL
// ═══════════════════════════════════════════════════════════
function renderAll() {
  const qs = currentQS();
  drawCircuit();
  renderStateVector(qs);
  renderProbCanvas(qs);
  renderPhasor(qs);
  updateEntanglementVisual(qs);
  renderQubitStats(qs);
  renderHardwareStats();
  renderLiveInterpret(qs);
  document.getElementById('step-cur').textContent =
    currentStep < 0 ? '0' : currentStep + 1;
}

function updateStepInfo(n) {
  const badge = document.getElementById('gate-badge');
  const qubEl = document.getElementById('gate-qubits');
  const desc  = document.getElementById('gate-desc');
  if (n < 0 || !currentAlgo) {
    badge.textContent = '—';
    qubEl.textContent = '';
    desc.textContent  = 'Press ▶ or step forward to begin.';
    return;
  }
  const step = currentAlgo.steps[n];
  badge.textContent = step.gateSymbol || step.type.toUpperCase();
  qubEl.textContent = stepQubitLabel(step);
  desc.textContent  = step.description || '';
}

function stepQubitLabel(step) {
  if (step.type === 'gate')    return `q${step.qubit}`;
  if (step.type === 'cnot')    return `ctrl: q${step.control}  tgt: q${step.target}`;
  if (step.type === 'cz')      return `ctrl: q${step.control}  tgt: q${step.target}`;
  if (step.type === 'swap')    return `q${step.a} ↔ q${step.b}`;
  if (step.type === 'cphase')  return `ctrl: q${step.control}  tgt: q${step.target}`;
  if (step.type === 'toffoli') return `c1:q${step.c1}  c2:q${step.c2}  tgt:q${step.target}`;
  if (step.type === 'measure') return `q${step.qubit}`;
  return '';
}

// ═══════════════════════════════════════════════════════════
//  WIRE PULSE ANIMATION (Cyberpunk effect — Feature 3)
// ═══════════════════════════════════════════════════════════
function triggerWirePulse(stepIdx) {
  if (stepIdx < 0 || !currentAlgo) return;
  const step = currentAlgo.steps[stepIdx];
  if (!step || step.type === 'barrier') return;

  const wrap = document.querySelector('.circuit-wrap');
  if (!wrap) return;

  // Determine which qubit rows to pulse
  const qrows = [];
  if (step.type === 'gate' || step.type === 'measure') qrows.push(step.qubit);
  else if (step.type === 'cnot' || step.type === 'cz' || step.type === 'cphase') {
    qrows.push(step.control, step.target);
  } else if (step.type === 'swap') { qrows.push(step.a, step.b); }
  else if (step.type === 'toffoli') { qrows.push(step.c1, step.c2, step.target); }

  // Column dimensions (must match drawCircuit)
  const MARG_L = 36, GATE_W = 26, GAP = 7, COL_W = GATE_W + GAP;
  const ROW_H = 34, HEADER_H = 12;

  // Count non-barrier steps before this one to get column index
  let col = 0;
  for (let i = 0; i < stepIdx; i++) {
    if (currentAlgo.steps[i].type !== 'barrier') col++;
  }
  const xStart = MARG_L + col * COL_W + GATE_W / 2;

  qrows.forEach(qk => {
    const y = HEADER_H + qk * ROW_H + ROW_H / 2 - 1;
    const pulse = document.createElement('div');
    pulse.className = 'wire-pulse-el';
    const clr = qrows.length > 1 ? '#ba68c8' : '#00e5ff';
    pulse.style.cssText = `left: ${xStart}px; top: ${y}px; width: ${GATE_W}px; background: ${clr};
      box-shadow: 0 0 8px ${clr}; position:absolute;`;
    wrap.style.position = 'relative';
    wrap.appendChild(pulse);
    setTimeout(() => pulse.remove(), 700);
  });
}

// ═══════════════════════════════════════════════════════════
//  CIRCUIT CANVAS
// ═══════════════════════════════════════════════════════════
function drawCircuit() {
  const canvas = document.getElementById('circuit-canvas');
  if (!currentAlgo) return;

  const n     = currentAlgo.qubits;
  const steps = currentAlgo.steps;

  const MARG_L = 36, MARG_R = 14;
  const ROW_H  = 34, HEADER_H = 12, PAD_B = 10;
  const GATE_W = 26, GATE_H = 20, GAP = 7;
  const COL_W  = GATE_W + GAP;

  const cols = [];
  let col = 0;
  steps.forEach(s => {
    if (s.type === 'barrier') { cols.push(-1); }
    else { cols.push(col); col++; }
  });
  const numCols = col;

  const W = MARG_L + numCols * COL_W + MARG_R;
  const H = HEADER_H + n * ROW_H + PAD_B;

  canvas.width  = W;
  canvas.height = H;
  canvas.style.height = H + 'px';

  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, W, H);

  const BG         = '#091525';
  const WIRE       = 'rgba(0,229,255,0.2)';
  const WIRE_HI    = 'rgba(0,229,255,0.8)';
  const GATE_BG    = '#0c1d35';
  const GATE_BD    = 'rgba(0,229,255,0.28)';
  const GATE_HI    = 'rgba(0,229,255,0.14)';
  const GATE_BD_HI = '#00e5ff';
  const TEXT_CLR   = '#90caf9';
  const TEXT_HI    = '#00e5ff';
  const CTRL_CLR   = '#00e5ff';
  const MEAS_CLR   = '#ffd740';
  const BARRIER_CLR = 'rgba(0,229,255,0.08)';

  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, W, H);

  // Grid dots
  ctx.fillStyle = 'rgba(0,229,255,0.04)';
  for (let gx = MARG_L; gx < W; gx += 8) {
    for (let gy = HEADER_H; gy < H - PAD_B; gy += 8) {
      ctx.fillRect(gx, gy, 1, 1);
    }
  }

  // Qubit labels + wires
  for (let k = 0; k < n; k++) {
    const y = HEADER_H + k * ROW_H + ROW_H / 2;
    ctx.font = '10px "Share Tech Mono"';
    ctx.fillStyle = 'rgba(186,104,200,0.8)';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(`q${k}`, MARG_L - 5, y);

    const isActiveWire = currentStep >= 0 && currentAlgo.steps[currentStep] &&
      stepAffectsQubit(currentAlgo.steps[currentStep], k);

    ctx.strokeStyle = isActiveWire ? WIRE_HI : WIRE;
    ctx.lineWidth = isActiveWire ? 1.5 : 1;
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.moveTo(MARG_L, y);
    ctx.lineTo(W - MARG_R, y);
    ctx.stroke();
    ctx.setLineDash([]);

    if (isActiveWire) {
      ctx.shadowColor = '#00e5ff';
      ctx.shadowBlur = 6;
      ctx.beginPath();
      ctx.moveTo(MARG_L, y);
      ctx.lineTo(W - MARG_R, y);
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
  }

  // Barriers
  steps.forEach((step, i) => {
    if (step.type !== 'barrier') return;
    const prevCol = cols.slice(0, i).reverse().find(c => c >= 0);
    const c = (prevCol !== undefined ? prevCol + 1 : 0);
    const x = MARG_L + c * COL_W - GAP / 2;
    ctx.strokeStyle = BARRIER_CLR;
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 3]);
    ctx.beginPath();
    ctx.moveTo(x, HEADER_H);
    ctx.lineTo(x, HEADER_H + n * ROW_H);
    ctx.stroke();
    ctx.setLineDash([]);
  });

  // Gates
  steps.forEach((step, i) => {
    const c = cols[i];
    if (c < 0) return;
    const isActive = (i === currentStep);
    const x = MARG_L + c * COL_W;

    if (isActive) {
      // Full-column active glow strip
      const grd = ctx.createLinearGradient(x - 4, 0, x + GATE_W + 4, 0);
      grd.addColorStop(0, 'transparent');
      grd.addColorStop(0.5, 'rgba(0,229,255,0.06)');
      grd.addColorStop(1, 'transparent');
      ctx.fillStyle = grd;
      ctx.fillRect(x - 4, HEADER_H, GATE_W + 8, n * ROW_H);
    }

    if (step.type === 'cnot' || step.type === 'cz') {
      const cy2 = HEADER_H + step.control * ROW_H + ROW_H / 2;
      const ty2 = HEADER_H + step.target  * ROW_H + ROW_H / 2;
      ctx.strokeStyle = isActive ? WIRE_HI : WIRE;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x + GATE_W / 2, cy2);
      ctx.lineTo(x + GATE_W / 2, ty2);
      ctx.stroke();
      ctx.fillStyle = isActive ? TEXT_HI : CTRL_CLR;
      ctx.beginPath();
      ctx.arc(x + GATE_W / 2, cy2, 4.5, 0, Math.PI * 2);
      ctx.fill();
      if (step.type === 'cnot') {
        ctx.strokeStyle = isActive ? TEXT_HI : CTRL_CLR;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(x + GATE_W / 2, ty2, 8, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x + GATE_W / 2 - 8, ty2); ctx.lineTo(x + GATE_W / 2 + 8, ty2);
        ctx.moveTo(x + GATE_W / 2, ty2 - 8); ctx.lineTo(x + GATE_W / 2, ty2 + 8);
        ctx.stroke();
      } else {
        ctx.fillStyle = isActive ? TEXT_HI : CTRL_CLR;
        ctx.beginPath();
        ctx.arc(x + GATE_W / 2, ty2, 4.5, 0, Math.PI * 2);
        ctx.fill();
        drawGateBox(ctx, x, ty2 - GATE_H/2, GATE_W, GATE_H, 'CZ', isActive,
          GATE_BG, GATE_BD, GATE_HI, GATE_BD_HI, TEXT_CLR, TEXT_HI);
      }
    } else if (step.type === 'toffoli') {
      const cy1 = HEADER_H + step.c1 * ROW_H + ROW_H / 2;
      const cy2 = HEADER_H + step.c2 * ROW_H + ROW_H / 2;
      const ty2 = HEADER_H + step.target * ROW_H + ROW_H / 2;
      ctx.strokeStyle = isActive ? WIRE_HI : WIRE;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x + GATE_W / 2, Math.min(cy1, cy2, ty2));
      ctx.lineTo(x + GATE_W / 2, Math.max(cy1, cy2, ty2));
      ctx.stroke();
      [cy1, cy2].forEach(cy => {
        ctx.fillStyle = isActive ? TEXT_HI : CTRL_CLR;
        ctx.beginPath(); ctx.arc(x + GATE_W / 2, cy, 4.5, 0, Math.PI * 2); ctx.fill();
      });
      ctx.strokeStyle = isActive ? TEXT_HI : CTRL_CLR;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x + GATE_W / 2, ty2, 8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x + GATE_W / 2 - 8, ty2); ctx.lineTo(x + GATE_W / 2 + 8, ty2);
      ctx.moveTo(x + GATE_W / 2, ty2 - 8); ctx.lineTo(x + GATE_W / 2, ty2 + 8);
      ctx.stroke();
    } else if (step.type === 'swap') {
      const ay = HEADER_H + step.a * ROW_H + ROW_H / 2;
      const by = HEADER_H + step.b * ROW_H + ROW_H / 2;
      ctx.strokeStyle = isActive ? WIRE_HI : WIRE;
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(x + GATE_W / 2, ay); ctx.lineTo(x + GATE_W / 2, by); ctx.stroke();
      drawXMark(ctx, x + GATE_W / 2, ay, 7, isActive ? TEXT_HI : CTRL_CLR);
      drawXMark(ctx, x + GATE_W / 2, by, 7, isActive ? TEXT_HI : CTRL_CLR);
    } else if (step.type === 'cphase') {
      const cy2 = HEADER_H + step.control * ROW_H + ROW_H / 2;
      const ty2 = HEADER_H + step.target  * ROW_H + ROW_H / 2;
      ctx.strokeStyle = isActive ? WIRE_HI : WIRE;
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(x + GATE_W / 2, cy2); ctx.lineTo(x + GATE_W / 2, ty2); ctx.stroke();
      ctx.fillStyle = isActive ? TEXT_HI : CTRL_CLR;
      ctx.beginPath(); ctx.arc(x + GATE_W / 2, cy2, 4.5, 0, Math.PI * 2); ctx.fill();
      const lbl = step.gateSymbol || ('R' + (Math.round(Math.PI / Math.abs(step.theta))));
      drawGateBox(ctx, x, ty2 - GATE_H/2, GATE_W, GATE_H, lbl,
        isActive, GATE_BG, GATE_BD, GATE_HI, GATE_BD_HI, TEXT_CLR, TEXT_HI);
    } else if (step.type === 'measure') {
      const qy = HEADER_H + step.qubit * ROW_H + ROW_H / 2;
      drawMeasureBox(ctx, x, qy - GATE_H/2, GATE_W, GATE_H, isActive, MEAS_CLR, GATE_BD_HI);
    } else if (step.type === 'gate') {
      const qy = HEADER_H + step.qubit * ROW_H + ROW_H / 2;
      drawGateBox(ctx, x, qy - GATE_H/2, GATE_W, GATE_H, step.gateSymbol || step.gate,
        isActive, GATE_BG, GATE_BD, GATE_HI, GATE_BD_HI, TEXT_CLR, TEXT_HI);
    }
  });

  // Active step highlight border
  if (currentStep >= 0 && currentStep < steps.length) {
    const c = cols[currentStep];
    if (c >= 0) {
      const x = MARG_L + c * COL_W - 2;
      ctx.strokeStyle = 'rgba(0,229,255,0.6)';
      ctx.lineWidth = 1;
      ctx.shadowColor = '#00e5ff';
      ctx.shadowBlur = 6;
      ctx.strokeRect(x, HEADER_H - 1, GATE_W + 4, n * ROW_H + 2);
      ctx.shadowBlur = 0;
    }
  }
}

function stepAffectsQubit(step, k) {
  if (!step) return false;
  if (step.type === 'gate' || step.type === 'measure') return step.qubit === k;
  if (step.type === 'cnot' || step.type === 'cz' || step.type === 'cphase')
    return step.control === k || step.target === k;
  if (step.type === 'swap') return step.a === k || step.b === k;
  if (step.type === 'toffoli') return step.c1 === k || step.c2 === k || step.target === k;
  return false;
}

function drawGateBox(ctx, x, y, w, h, label, active, bg, bd, bgHi, bdHi, tc, tcHi) {
  ctx.fillStyle   = active ? bgHi : bg;
  ctx.strokeStyle = active ? bdHi : bd;
  ctx.lineWidth   = active ? 1.5 : 1;
  if (active) { ctx.shadowColor = bdHi; ctx.shadowBlur = 8; }
  roundRect(ctx, x, y, w, h, 3);
  ctx.fill(); ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.font = label.length > 2 ? '7px "Share Tech Mono"' : '10px "Share Tech Mono"';
  ctx.fillStyle = active ? tcHi : tc;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + w / 2, y + h / 2);
}

function drawMeasureBox(ctx, x, y, w, h, active, clr, bdHi) {
  ctx.fillStyle   = active ? 'rgba(255,215,64,0.12)' : 'rgba(255,215,64,0.05)';
  ctx.strokeStyle = active ? bdHi : clr + '66';
  ctx.lineWidth   = active ? 1.5 : 1;
  if (active) { ctx.shadowColor = clr; ctx.shadowBlur = 8; }
  roundRect(ctx, x, y, w, h, 3);
  ctx.fill(); ctx.stroke();
  ctx.shadowBlur = 0;
  const cx = x + w / 2, cy = y + h * 0.65, r = w * 0.2;
  ctx.strokeStyle = active ? bdHi : clr;
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(cx, cy, r, Math.PI, 0); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + r * 0.7, cy - r * 0.8); ctx.stroke();
}

function drawXMark(ctx, cx, cy, r, color) {
  ctx.strokeStyle = color; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - r, cy - r); ctx.lineTo(cx + r, cy + r);
  ctx.moveTo(cx + r, cy - r); ctx.lineTo(cx - r, cy + r);
  ctx.stroke();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h - r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h);
  ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}

// ═══════════════════════════════════════════════════════════
//  STATE VECTOR DISPLAY
// ═══════════════════════════════════════════════════════════
// ═══════════════════════════════════════════════════════════
//  FEATURE 1 — Per-Qubit Stats
// ═══════════════════════════════════════════════════════════
function renderQubitStats(qs) {
  // Build or refresh qubit selector tabs
  const tabGroup = document.getElementById('qstat-tabs');
  if (tabGroup) {
    if (tabGroup.children.length !== qs.n) {
      tabGroup.innerHTML = '';
      for (let k = 0; k < qs.n; k++) {
        const btn = document.createElement('button');
        btn.className = 'qstat-tab';
        btn.textContent = `q${k}`;
        btn.onclick = () => { selectedQubit = k; renderQubitStats(currentQS()); };
        tabGroup.appendChild(btn);
      }
    }
    [...tabGroup.children].forEach((b, k) =>
      b.classList.toggle('active', k === selectedQubit));
  }

  // Clamp selectedQubit in case n changed
  const sq = Math.min(selectedQubit, qs.n - 1);
  const p  = qs.qubitParams(sq);

  const fmt3 = v => v.toFixed(3);
  const pct  = v => (Math.max(0, Math.min(1, v)) * 100).toFixed(1) + '%';

  const set = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };

  // Unipolar bar (0..1): bar starts at left, width = value%
  const setUniBar = (id, v) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.style.left  = '0';
    el.style.width = (Math.max(0, Math.min(1, v)) * 100) + '%';
  };

  // Bipolar bar (−1..1): bar grows left or right from centre
  const setBiBar = (id, v) => {
    const el = document.getElementById(id);
    if (!el) return;
    const clamped = Math.max(-1, Math.min(1, v));
    if (clamped >= 0) {
      el.style.left  = '50%';
      el.style.width = (clamped * 50) + '%';
    } else {
      el.style.left  = (50 + clamped * 50) + '%';
      el.style.width = (-clamped * 50) + '%';
    }
  };

  set('qs-alpha', pct(p.alpha2));       setUniBar('qs-alpha-bar', p.alpha2);
  set('qs-beta',  pct(p.beta2));        setUniBar('qs-beta-bar',  p.beta2);

  const phaseStr = (p.alpha2 > 0.001 && p.beta2 > 0.001)
    ? `${p.phaseDeg.toFixed(1)}°  /  ${p.phaseRad.toFixed(3)} rad`
    : 'N/A (not in superposition)';
  set('qs-phase', phaseStr);

  set('qs-expX', fmt3(p.expX)); setBiBar('qs-x-bar', p.expX);
  set('qs-expY', fmt3(p.expY)); setBiBar('qs-y-bar', p.expY);
  set('qs-expZ', fmt3(p.expZ)); setBiBar('qs-z-bar', p.expZ);

  set('qs-purity',  (p.purity * 100).toFixed(1) + '%'); setUniBar('qs-purity-bar', p.purity);
  set('qs-entropy', p.entropy.toFixed(3) + ' bits');     setUniBar('qs-entropy-bar', p.entropy);
}

// ═══════════════════════════════════════════════════════════
//  FEATURE 2 — Hardware Stats
// ═══════════════════════════════════════════════════════════
function renderHardwareStats() {
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };

  if (!currentAlgo || currentStep < 0) {
    ['hw-depth','hw-time','hw-1q','hw-2q'].forEach(id => set(id, '—'));
    return;
  }

  const stats = circuitStats(currentAlgo.steps, currentStep);

  set('hw-depth', stats.depth);
  set('hw-time',  stats.execNs >= 1000
    ? (stats.execNs / 1000).toFixed(2) + ' µs'
    : stats.execNs + ' ns');
  set('hw-1q', stats.gateCount1q);
  set('hw-2q', stats.gateCount2q);
}

// ═══════════════════════════════════════════════════════════
//  FEATURE 3 — Live Interpretation
// ═══════════════════════════════════════════════════════════
function renderLiveInterpret(qs) {
  const el = document.getElementById('live-interpret');
  if (!el) return;

  const lines = analyzeSystemState(qs, currentStep, currentAlgo);

  el.innerHTML = lines.map((line, i) => {
    const isDanger = line.startsWith('⚠ CRITICAL');
    const isWarn   = line.startsWith('⚠ WARNING') || line.startsWith('ℹ');
    const cls = isDanger ? ' interp-danger' : isWarn ? ' interp-warn' : '';
    return `<p class="interp-line${cls}">${line}</p>`;
  }).join('');
}

function renderStateVector(qs) {
  const el    = document.getElementById('state-vector-display');
  const probs = qs.probs();
  const maxP  = Math.max(...probs, 0.01);
  const rows  = [];

  for (let i = 0; i < qs.dim; i++) {
    const p   = probs[i];
    const a   = qs.amp[i];
    const arg = C.arg(a);
    const hue = ((arg / (2 * Math.PI)) * 360 + 360) % 360;
    const clr = `hsl(${hue.toFixed(0)},85%,60%)`;
    const pct = (p / maxP * 100).toFixed(1);
    const isActive = p > 0.001;

    rows.push(`
      <div class="sv-row ${isActive ? 'active' : ''}">
        <span class="sv-basis">${qs.label(i)}</span>
        <div class="sv-amp">
          <div class="sv-amp-bar-wrap">
            <div class="sv-amp-bar" style="width:${pct}%;background:${clr}"></div>
          </div>
        </div>
        <span class="sv-prob">${(p * 100).toFixed(1)}%</span>
        ${isActive ? `<span class="sv-val">${fmtAmp(a)}</span>` : ''}
      </div>
    `);
  }

  const terms = [];
  for (let i = 0; i < qs.dim; i++) {
    if (C.abs(qs.amp[i]) > 0.005) {
      const m  = C.abs(qs.amp[i]).toFixed(2);
      const ph = C.arg(qs.amp[i]);
      const phStr = Math.abs(ph) < 0.05 ? '' : `∠${(ph * 180 / Math.PI).toFixed(0)}°`;
      terms.push(`${m}${phStr}${qs.label(i)}`);
    }
  }
  document.getElementById('state-eq').textContent = terms.join(' + ').slice(0, 60);
  el.innerHTML = rows.join('');
}

function fmtAmp(a) {
  const re = a.re, im = a.im;
  const rs = Math.abs(re) > 0.001 ? re.toFixed(3) : '0';
  const is = Math.abs(im) > 0.001 ? (im >= 0 ? '+' : '') + im.toFixed(3) + 'i' : '';
  return rs + is || '0';
}

// ═══════════════════════════════════════════════════════════
//  PROBABILITY BARS
// ═══════════════════════════════════════════════════════════
function renderProbCanvas(qs) {
  const wrap   = document.getElementById('prob-chart-wrap');
  const canvas = document.getElementById('prob-canvas');
  const probs  = qs.probs();
  const n      = probs.length;

  const DPR   = Math.min(window.devicePixelRatio || 1, 2);
  const W_css = wrap.clientWidth || 300;
  const H_css = 150;

  canvas.style.width  = W_css + 'px';
  canvas.style.height = H_css + 'px';
  canvas.width  = W_css * DPR;
  canvas.height = H_css * DPR;

  const ctx = canvas.getContext('2d');
  ctx.scale(DPR, DPR);
  ctx.clearRect(0, 0, W_css, H_css);
  ctx.fillStyle = '#091525';
  ctx.fillRect(0, 0, W_css, H_css);

  const PAD_L = 36, PAD_R = 8, PAD_T = 14, PAD_B = 28;
  const chartW = W_css - PAD_L - PAD_R;
  const chartH = H_css - PAD_T - PAD_B;
  const maxP   = Math.max(...probs, 0.01);

  // Grid
  ctx.font = '8px "Share Tech Mono"';
  ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  [0.25, 0.5, 0.75, 1.0].forEach(frac => {
    const y = PAD_T + chartH * (1 - frac / maxP);
    if (y < PAD_T || y > PAD_T + chartH) return;
    ctx.strokeStyle = 'rgba(0,229,255,0.07)';
    ctx.lineWidth = 1; ctx.setLineDash([2, 4]);
    ctx.beginPath(); ctx.moveTo(PAD_L, y); ctx.lineTo(PAD_L + chartW, y); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(144,202,249,0.35)';
    ctx.fillText((frac * 100).toFixed(0) + '%', PAD_L - 3, y);
  });

  const barW   = Math.max(7, chartW / n - 5);
  const barGap = (chartW - barW * n) / (n + 1);

  probs.forEach((p, i) => {
    const a   = qs.amp[i];
    const arg = C.arg(a);
    const hue = ((arg / (2 * Math.PI)) * 360 + 360) % 360;
    const barH = (p / maxP) * chartH;
    const bx   = PAD_L + barGap * (i + 1) + barW * i;
    const by   = PAD_T + chartH - barH;

    const grad = ctx.createLinearGradient(bx, by, bx, PAD_T + chartH);
    grad.addColorStop(0, `hsl(${hue},90%,65%)`);
    grad.addColorStop(1, `hsla(${hue},90%,45%,0.25)`);
    ctx.fillStyle = grad;
    roundRectCtx(ctx, bx, by, barW, barH, 2);
    ctx.fill();

    ctx.strokeStyle = `hsl(${hue},90%,65%)`;
    ctx.lineWidth = 0.5;
    ctx.shadowColor = `hsl(${hue},90%,65%)`;
    ctx.shadowBlur  = 6;
    roundRectCtx(ctx, bx, by, barW, barH, 2);
    ctx.stroke();
    ctx.shadowBlur = 0;

    if (p > 0.005) {
      ctx.font = '8px "Share Tech Mono"';
      ctx.fillStyle = `hsl(${hue},85%,70%)`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      ctx.fillText((p * 100).toFixed(1) + '%', bx + barW / 2, by - 2);
    }
    ctx.font = '8px "Share Tech Mono"';
    ctx.fillStyle = 'rgba(186,104,200,0.8)';
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.fillText(qs.label(i), bx + barW / 2, PAD_T + chartH + 5);
  });

  ctx.strokeStyle = 'rgba(0,229,255,0.18)';
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(PAD_L, PAD_T); ctx.lineTo(PAD_L, PAD_T + chartH); ctx.stroke();
}

function roundRectCtx(ctx, x, y, w, h, r) {
  if (h < r * 2) r = h / 2;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ═══════════════════════════════════════════════════════════
//  PHASOR DIAGRAM
// ═══════════════════════════════════════════════════════════
function renderPhasor(qs) {
  const canvas = document.getElementById('phasor-canvas');
  const W = canvas.offsetWidth || 300;
  const H = 120;
  canvas.width = W; canvas.height = H;

  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#091525';
  ctx.fillRect(0, 0, W, H);

  const probs   = qs.probs();
  const n       = qs.dim;
  const radius  = Math.min(H / 2 - 12, 42);
  const spacing = W / n;

  for (let i = 0; i < n; i++) {
    const cx  = spacing * i + spacing / 2;
    const cy  = H / 2 + 2;
    const p   = probs[i];
    const a   = qs.amp[i];
    const arg = C.arg(a);
    const mag = Math.sqrt(p);
    const r   = radius * Math.min(1, mag * 1.2);
    const hue = ((arg / (2 * Math.PI)) * 360 + 360) % 360;
    const clr = `hsl(${hue.toFixed(0)},85%,60%)`;

    ctx.strokeStyle = 'rgba(0,229,255,0.08)';
    ctx.lineWidth = 0.5;
    ctx.beginPath(); ctx.arc(cx, cy, radius, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(0,229,255,0.06)';
    ctx.beginPath();
    ctx.moveTo(cx - radius - 2, cy); ctx.lineTo(cx + radius + 2, cy);
    ctx.moveTo(cx, cy - radius - 2); ctx.lineTo(cx, cy + radius + 2);
    ctx.stroke();

    if (p > 0.001) {
      const ex = cx + r * Math.cos(arg);
      const ey = cy - r * Math.sin(arg);
      ctx.strokeStyle = clr; ctx.lineWidth = 1.5;
      ctx.shadowColor = clr; ctx.shadowBlur = 5;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(ex, ey); ctx.stroke();
      ctx.shadowBlur = 0;

      const angle = Math.atan2(-(ey - cy), ex - cx);
      ctx.fillStyle = clr;
      ctx.beginPath();
      ctx.moveTo(ex, ey);
      ctx.lineTo(ex - 5 * Math.cos(angle - 0.4), ey + 5 * Math.sin(angle - 0.4));
      ctx.lineTo(ex - 5 * Math.cos(angle + 0.4), ey + 5 * Math.sin(angle + 0.4));
      ctx.closePath(); ctx.fill();

      const deg = ((arg * 180 / Math.PI) + 360) % 360;
      ctx.font = '7px "Share Tech Mono"';
      ctx.fillStyle = `hsla(${hue},80%,65%,0.7)`;
      ctx.textAlign = 'center';
      ctx.fillText(deg.toFixed(0) + '°', cx, cy + radius + 9);
    }

    ctx.font = '8px "Share Tech Mono"';
    ctx.fillStyle = 'rgba(186,104,200,0.7)';
    ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    ctx.fillText(qs.label(i), cx, cy - radius - 3);
  }
}

// ═══════════════════════════════════════════════════════════
//  MULTI-BLOCH SPHERES — Feature 2
// ═══════════════════════════════════════════════════════════

// BLOCH AXIS LABELS (equatorial)
const BLOCH_AXIS_LABELS = [
  { pos: {x: 1.42, y: 0,    z: 0   }, text: '|+⟩ X',  color: '#00ff9d' },
  { pos: {x:-1.42, y: 0,    z: 0   }, text: '|−⟩ X',  color: '#00cc7a' },
  { pos: {x: 0,    y: 0,    z: 1.42}, text: '|+i⟩ Y', color: '#ffd740' },
  { pos: {x: 0,    y: 0,    z:-1.42}, text: '|−i⟩ Y', color: '#cc9e20' },
];

// Shared orbit state
const orbitEuler = { theta: 0.6, phi: 0.4 };
let orbitDragging = false, orbitPrev = null;

function initAllBloch(nQubits) {
  numQubits = nQubits;
  // Destroy old renderers
  blochInstances.forEach(bi => {
    if (bi.renderer) bi.renderer.dispose();
  });
  blochInstances.length = 0;

  const container = document.getElementById('multi-bloch-container');
  container.innerHTML = '';

  // Remove old entanglement SVG
  const oldSvg = document.getElementById('entanglement-svg');
  if (oldSvg) oldSvg.remove();

  // Create entanglement SVG overlay
  const entSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  entSvg.id = 'entanglement-svg';
  entSvg.style.cssText = 'position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none;z-index:6;';
  container.style.position = 'relative';
  container.appendChild(entSvg);

  for (let k = 0; k < nQubits; k++) {
    const cell = document.createElement('div');
    cell.className = 'bloch-cell';
    cell.dataset.qubit = k;

    const lbl = document.createElement('div');
    lbl.className = 'bloch-cell-label';
    lbl.innerHTML = `q<sub>${k}</sub> <span class="bloch-state-name" id="bloch-state-${k}"></span>`;
    cell.appendChild(lbl);

    // |0⟩ label
    const lbl0 = document.createElement('div');
    lbl0.className = 'bloch-label lbl-0';
    lbl0.textContent = '|0⟩';

    const lbl1 = document.createElement('div');
    lbl1.className = 'bloch-label lbl-1';
    lbl1.textContent = '|1⟩';

    const wrap = document.createElement('div');
    wrap.className = 'bloch-3d-wrap';
    wrap.id = `bloch-wrap-${k}`;
    wrap.appendChild(lbl0);
    wrap.appendChild(lbl1);

    const canvas = document.createElement('canvas');
    canvas.id = `bloch-canvas-${k}`;
    wrap.appendChild(canvas);
    cell.appendChild(wrap);
    container.appendChild(cell);

    // Build Three.js scene for this qubit
    const bi = buildBlochScene(canvas, k);
    blochInstances.push(bi);
  }

  // Bind orbit once on the container
  setupOrbitOnContainer(container);

  // Rebuild qubit tabs
  buildQubitTabs(nQubits);
  resizeAllBloch();
  window.addEventListener('resize', resizeAllBloch);
}

function buildBlochScene(canvas, qubitIdx) {
  const scene    = new THREE.Scene();
  const camera   = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
  camera.position.set(2.2, 1.5, 2.2);
  camera.lookAt(0, 0, 0);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setClearColor(0x000000, 0);

  // Wireframe sphere
  const sGeo = new THREE.SphereGeometry(1, 24, 16);
  const wGeo = new THREE.WireframeGeometry(sGeo);
  const wMat = new THREE.LineBasicMaterial({ color: 0x0d2a4a, transparent: true, opacity: 0.5 });
  scene.add(new THREE.LineSegments(wGeo, wMat));

  // Equator rings
  const eGeo = new THREE.TorusGeometry(1, 0.004, 8, 80);
  scene.add(new THREE.Mesh(eGeo, new THREE.MeshBasicMaterial({ color: 0x07305a, transparent: true, opacity: 0.55 })));
  const eGeo2 = new THREE.TorusGeometry(1, 0.003, 8, 80);
  eGeo2.rotateX(Math.PI / 2);
  scene.add(new THREE.Mesh(eGeo2, new THREE.MeshBasicMaterial({ color: 0x0d2240, transparent: true, opacity: 0.4 })));

  // Axes
  addAxisLine(scene, new THREE.Vector3(1, 0, 0),  1.35, CLR.green,  0.014);
  addAxisLine(scene, new THREE.Vector3(-1,0, 0),   0.82, CLR.dim,    0.008);
  addAxisLine(scene, new THREE.Vector3(0, 0, 1),  1.35, CLR.amber,  0.014);
  addAxisLine(scene, new THREE.Vector3(0, 0,-1),   0.82, CLR.dim,    0.008);
  addAxisLine(scene, new THREE.Vector3(0, 1, 0),  1.35, CLR.cyan,   0.018);
  addAxisLine(scene, new THREE.Vector3(0,-1, 0),   0.82, CLR.dim,    0.008);

  // State vector arrow
  const arrow = new THREE.ArrowHelper(
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(0, 0, 0),
    1.0, CLR.cyan, 0.18, 0.1
  );
  scene.add(arrow);

  // Tip sphere
  const tipGeo = new THREE.SphereGeometry(0.052, 12, 8);
  const tipMat = new THREE.MeshBasicMaterial({ color: CLR.cyan });
  const tip    = new THREE.Mesh(tipGeo, tipMat);
  tip.position.set(0, 1, 0);
  scene.add(tip);

  // Trail
  const trailMat = new THREE.LineBasicMaterial({ color: CLR.violet2, transparent: true, opacity: 0.4 });
  const trailGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 1, 0)]);
  const trail    = new THREE.Line(trailGeo, trailMat);
  trail.name     = 'trail';
  scene.add(trail);

  scene.add(new THREE.AmbientLight(0x0a1830, 2));

  const bi = {
    scene, camera, renderer,
    arrow, tip, trail,
    trailPoints: [],
    animFrom: {x:0,y:0,z:1},
    animTo:   {x:0,y:0,z:1},
    animT: 1, animDur: 0,
    quatFrom: new THREE.Quaternion(),
    quatTo:   new THREE.Quaternion(),
    qubitIdx,
    // Label overlay
    labelCanvas: null,
  };
  return bi;
}

function addAxisLine(scene, dir, len, color, lineW) {
  const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.82 });
  const pts = [new THREE.Vector3(0, 0, 0), dir.clone().multiplyScalar(len)];
  scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat));
}

function resizeAllBloch() {
  blochInstances.forEach((bi, k) => {
    const wrap = document.getElementById(`bloch-wrap-${k}`);
    if (!wrap) return;
    const W = wrap.clientWidth;
    const H = wrap.clientHeight;
    if (!W || !H) return;
    bi.renderer.setSize(W, H);
    bi.camera.aspect = W / H;
    bi.camera.updateProjectionMatrix();
  });
}

function updateTrailGeometry(bi) {
  const pts = bi.trailPoints.length > 0 ? bi.trailPoints : [new THREE.Vector3(0, 1, 0)];
  bi.trail.geometry.setFromPoints(pts);
}

// ── Feature 4: SLERP animation ─────────────────────────────
function animateBlochBI(bi, fromBV, toBV, duration) {
  bi.animFrom  = { ...fromBV };
  bi.animTo    = { ...toBV };
  bi.animT     = 0;
  bi.animDur   = duration;
  // Compute quaternions for slerp
  bi.quatFrom  = blochToQuat(fromBV);
  bi.quatTo    = blochToQuat(toBV);
  addTrailPointBI(bi, toBV);
}

function addTrailPointBI(bi, bv) {
  bi.trailPoints.push(new THREE.Vector3(bv.x, bv.z, bv.y));
  if (bi.trailPoints.length > 80) bi.trailPoints.shift();
  updateTrailGeometry(bi);
}

function updateBlochArrowBI(bi, bv) {
  // Apply noise wobble if noise level > 0
  let displayBV = bv;
  if (QuantumNoise.level > 0.05) {
    displayBV = QuantumNoise.wobble(bv, QuantumNoise.level);
  }

  const tx = displayBV.x, ty = displayBV.z, tz = displayBV.y;
  const len = Math.sqrt(tx*tx + ty*ty + tz*tz);
  if (len < 0.001) {
    // Mixed state: show very short arrow
    bi.arrow.setDirection(new THREE.Vector3(0, 1, 0));
    bi.arrow.setLength(0.05, 0.04, 0.02);
    bi.tip.position.set(0, 0.05, 0);
    return;
  }
  const dir = new THREE.Vector3(tx/len, ty/len, tz/len);
  bi.arrow.setDirection(dir);
  bi.arrow.setLength(len, 0.18 * len, 0.1 * len);
  bi.tip.position.set(tx, ty, tz);

  // Color gradient: |0⟩=cyan, |1⟩=violet
  const t = (bv.z + 1) / 2;
  const r = Math.round(0   * t + 186 * (1-t));
  const g = Math.round(229 * t + 104 * (1-t));
  const bC= Math.round(255 * t + 200 * (1-t));
  const col = (r << 16) | (g << 8) | bC;
  bi.arrow.setColor(new THREE.Color(col));
  bi.tip.material.color.set(col);

  // Noise: add red tint when noisy
  if (QuantumNoise.level > 0.3) {
    const noiseTint = new THREE.Color(
      0.5 + 0.5 * QuantumNoise.level,
      0.1,
      0.2
    );
    bi.tip.material.color.lerp(noiseTint, QuantumNoise.level * 0.4);
  }
}

function animateAllBlochTransition(prevStep, nextStep) {
  for (let k = 0; k < numQubits; k++) {
    const bi  = blochInstances[k];
    if (!bi) continue;
    const qsA = stateHistory[prevStep + 1] || stateHistory[0];
    const qsB = stateHistory[nextStep + 1] || stateHistory[0];
    let bA = qsA.bloch(k);
    let bB = qsB.bloch(k);
    // Apply T1/T2 relaxation to displayed bloch vector
    if (QuantumNoise.level > 0.01) {
      const t1f = QuantumNoise.level * 0.12;
      const t2f = QuantumNoise.level * 0.18;
      bB = QuantumNoise.applyRelaxationToBloch(bB, t1f, t2f);
    }
    animateBlochBI(bi, bA, bB, 650);
  }
}

// ── Project 3D world pos to 2D screen for a given bloch instance
function projectToScreenBI(bi, pos3) {
  const vec = new THREE.Vector3(pos3.x, pos3.y, pos3.z);
  vec.project(bi.camera);
  const wrap = document.getElementById(`bloch-wrap-${bi.qubitIdx}`);
  if (!wrap) return null;
  return {
    x: (vec.x + 1) / 2 * wrap.clientWidth,
    y: (-vec.y + 1) / 2 * wrap.clientHeight,
    z: vec.z,
  };
}

// ── Draw rotating axis labels for one bloch instance
function drawBlochAxisLabelsBI(bi) {
  const wrap = document.getElementById(`bloch-wrap-${bi.qubitIdx}`);
  if (!wrap) return;
  const W = wrap.clientWidth, H = wrap.clientHeight;
  if (!W || !H) return;

  let overlay = document.getElementById(`bloch-label-overlay-${bi.qubitIdx}`);
  if (!overlay) {
    overlay = document.createElement('canvas');
    overlay.id = `bloch-label-overlay-${bi.qubitIdx}`;
    overlay.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:3;';
    wrap.appendChild(overlay);
  }
  overlay.width = W; overlay.height = H;

  const ctx = overlay.getContext('2d');
  ctx.clearRect(0, 0, W, H);

  BLOCH_AXIS_LABELS.forEach(lb => {
    const sc = projectToScreenBI(bi, lb.pos);
    if (!sc) return;
    const alpha = Math.max(0.2, Math.min(1.0, (1 - sc.z) * 1.5));
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = '9px "Share Tech Mono"';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const tw = ctx.measureText(lb.text).width + 7;
    ctx.fillStyle = 'rgba(3,11,18,0.7)';
    roundRectCtx(ctx, sc.x - tw/2, sc.y - 7, tw, 14, 3);
    ctx.fill();
    ctx.shadowColor = lb.color; ctx.shadowBlur = 5;
    ctx.fillStyle = lb.color;
    ctx.fillText(lb.text, sc.x, sc.y);
    ctx.shadowBlur = 0;
    ctx.restore();
  });
}

// ═══════════════════════════════════════════════════════════
//  ENTANGLEMENT VISUALIZER — Feature 2
// ═══════════════════════════════════════════════════════════
function updateEntanglementVisual(qs) {
  const svg = document.getElementById('entanglement-svg');
  if (!svg) return;
  svg.innerHTML = '';

  if (qs.n < 2) return;

  const pairs = qs.entangledPairs();
  if (pairs.length === 0) {
    // Remove entangled class from all wraps
    blochInstances.forEach(bi => {
      const wrap = document.getElementById(`bloch-wrap-${bi.qubitIdx}`);
      if (wrap) wrap.classList.remove('entangled');
    });
    return;
  }

  const container = document.getElementById('multi-bloch-container');
  const cRect = container.getBoundingClientRect();

  pairs.forEach(pair => {
    const wrapA = document.getElementById(`bloch-wrap-${pair.a}`);
    const wrapB = document.getElementById(`bloch-wrap-${pair.b}`);
    if (!wrapA || !wrapB) return;

    wrapA.classList.add('entangled');
    wrapB.classList.add('entangled');

    const rA = wrapA.getBoundingClientRect();
    const rB = wrapB.getBoundingClientRect();

    // Center points of each bloch sphere relative to container
    const x1 = rA.left - cRect.left + rA.width / 2;
    const y1 = rA.top  - cRect.top  + rA.height / 2;
    const x2 = rB.left - cRect.left + rB.width / 2;
    const y2 = rB.top  - cRect.top  + rB.height / 2;

    // Strength-based alpha and width
    const strength = pair.strength;
    const alpha    = 0.3 + strength * 0.7;
    const beamW    = 1 + strength * 3;

    // Define unique gradient
    const gradId = `ent-grad-${pair.a}-${pair.b}`;
    const defs   = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
    const grad   = document.createElementNS('http://www.w3.org/2000/svg', 'linearGradient');
    grad.id = gradId;
    grad.setAttribute('x1', '0%'); grad.setAttribute('y1', '0%');
    grad.setAttribute('x2', '100%'); grad.setAttribute('y2', '0%');
    const s1 = document.createElementNS('http://www.w3.org/2000/svg', 'stop');
    s1.setAttribute('offset', '0%'); s1.setAttribute('stop-color', '#ba68c8'); s1.setAttribute('stop-opacity', alpha);
    const s2 = document.createElementNS('http://www.w3.org/2000/svg', 'stop');
    s2.setAttribute('offset', '50%'); s2.setAttribute('stop-color', '#e040fb'); s2.setAttribute('stop-opacity', 1);
    const s3 = document.createElementNS('http://www.w3.org/2000/svg', 'stop');
    s3.setAttribute('offset', '100%'); s3.setAttribute('stop-color', '#ba68c8'); s3.setAttribute('stop-opacity', alpha);
    grad.appendChild(s1); grad.appendChild(s2); grad.appendChild(s3);
    defs.appendChild(grad);
    svg.appendChild(defs);

    // Glow filter
    const filterId = `ent-blur-${pair.a}-${pair.b}`;
    const filt = document.createElementNS('http://www.w3.org/2000/svg', 'filter');
    filt.id = filterId;
    const blur = document.createElementNS('http://www.w3.org/2000/svg', 'feGaussianBlur');
    blur.setAttribute('stdDeviation', 3 * strength);
    filt.appendChild(blur);
    defs.appendChild(filt);

    // Glow beam (thick, blurred)
    const glow = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    glow.setAttribute('x1', x1); glow.setAttribute('y1', y1);
    glow.setAttribute('x2', x2); glow.setAttribute('y2', y2);
    glow.setAttribute('stroke', `url(#${gradId})`);
    glow.setAttribute('stroke-width', beamW * 3);
    glow.setAttribute('filter', `url(#${filterId})`);
    svg.appendChild(glow);

    // Core beam (crisp)
    const beam = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    beam.setAttribute('x1', x1); beam.setAttribute('y1', y1);
    beam.setAttribute('x2', x2); beam.setAttribute('y2', y2);
    beam.setAttribute('stroke', `url(#${gradId})`);
    beam.setAttribute('stroke-width', beamW);
    beam.setAttribute('stroke-dasharray', `${6 + strength * 4} ${4}`);
    svg.appendChild(beam);

    // Animated dash
    const anim = document.createElementNS('http://www.w3.org/2000/svg', 'animateTransform');
    anim.setAttribute('attributeName', 'stroke-dashoffset');
    anim.setAttribute('type', 'translate');
    beam.appendChild(anim);

    // Pulsing dots at each end
    [{ x: x1, y: y1 }, { x: x2, y: y2 }].forEach(pt => {
      const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      dot.setAttribute('cx', pt.x); dot.setAttribute('cy', pt.y);
      dot.setAttribute('r', 4 * strength);
      dot.setAttribute('fill', '#e040fb');
      dot.setAttribute('opacity', alpha);
      const animR = document.createElementNS('http://www.w3.org/2000/svg', 'animate');
      animR.setAttribute('attributeName', 'r');
      animR.setAttribute('values', `${3*strength};${6*strength};${3*strength}`);
      animR.setAttribute('dur', '1.5s'); animR.setAttribute('repeatCount', 'indefinite');
      dot.appendChild(animR);
      svg.appendChild(dot);
    });

    // Update bloch state name labels
    const sA = qs.namedState(pair.a);
    const sB = qs.namedState(pair.b);
    const elA = document.getElementById(`bloch-state-${pair.a}`);
    const elB = document.getElementById(`bloch-state-${pair.b}`);
    if (elA) elA.textContent = sA ? `· ${sA}` : '· entangled';
    if (elB) elB.textContent = sB ? `· ${sB}` : '· entangled';
  });

  // Update state names for non-entangled qubits too
  for (let k = 0; k < qs.n; k++) {
    const entangled = pairs.some(p => p.a === k || p.b === k);
    if (!entangled) {
      const wrap = document.getElementById(`bloch-wrap-${k}`);
      if (wrap) wrap.classList.remove('entangled');
      const el = document.getElementById(`bloch-state-${k}`);
      const sname = qs.namedState(k);
      if (el) el.textContent = sname ? `· ${sname}` : '';
    }
  }
}

// ═══════════════════════════════════════════════════════════
//  ORBIT CONTROLS (shared across all bloch spheres)
// ═══════════════════════════════════════════════════════════
function setupOrbitOnContainer(container) {
  container.addEventListener('mousedown', e => {
    orbitDragging = true;
    orbitPrev = { x: e.clientX, y: e.clientY };
  });
  window.addEventListener('mouseup', () => { orbitDragging = false; orbitPrev = null; });
  window.addEventListener('mousemove', e => {
    if (!orbitDragging || !orbitPrev) return;
    const dx = e.clientX - orbitPrev.x;
    const dy = e.clientY - orbitPrev.y;
    orbitEuler.theta -= dx * 0.012;
    orbitEuler.phi    = Math.max(0.05, Math.min(Math.PI - 0.05, orbitEuler.phi + dy * 0.012));
    orbitPrev = { x: e.clientX, y: e.clientY };
  });
  container.addEventListener('wheel', e => {
    blochInstances.forEach(bi => {
      const dist    = bi.camera.position.length();
      const newDist = Math.max(2, Math.min(7, dist + e.deltaY * 0.006));
      bi.camera.position.normalize().multiplyScalar(newDist);
    });
    e.preventDefault();
  }, { passive: false });

  // Touch
  container.addEventListener('touchstart', e => {
    orbitDragging = true;
    orbitPrev = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }, { passive: true });
  container.addEventListener('touchend', () => { orbitDragging = false; });
  container.addEventListener('touchmove', e => {
    if (!orbitDragging || !orbitPrev) return;
    const dx = e.touches[0].clientX - orbitPrev.x;
    const dy = e.touches[0].clientY - orbitPrev.y;
    orbitEuler.theta -= dx * 0.012;
    orbitEuler.phi    = Math.max(0.05, Math.min(Math.PI - 0.05, orbitEuler.phi + dy * 0.012));
    orbitPrev = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }, { passive: true });
}

// ═══════════════════════════════════════════════════════════
//  MAIN RENDER LOOP
// ═══════════════════════════════════════════════════════════
let lastTime = 0;

function renderLoop(ts) {
  requestAnimationFrame(renderLoop);
  const dt = Math.min((ts - lastTime) / 1000, 0.05);
  lastTime = ts;

  // Auto-rotate
  if (!orbitDragging) orbitEuler.theta += dt * 0.16;

  const dist = blochInstances.length > 0 ? blochInstances[0].camera.position.length() : 3.5;
  const camX = dist * Math.sin(orbitEuler.phi) * Math.sin(orbitEuler.theta);
  const camY = dist * Math.cos(orbitEuler.phi);
  const camZ = dist * Math.sin(orbitEuler.phi) * Math.cos(orbitEuler.theta);

  blochInstances.forEach(bi => {
    // Sync camera orbit across all spheres
    bi.camera.position.set(camX, camY, camZ);
    bi.camera.lookAt(0, 0, 0);

    // ── SLERP animation (Feature 4) ──────────────────────
    if (bi.animT < 1) {
      bi.animT = Math.min(1, bi.animT + dt * 1000 / Math.max(bi.animDur, 1));

      // Smooth ease-in-out
      const ease = t => t < 0.5 ? 2*t*t : -1 + (4 - 2*t)*t;
      const et   = ease(bi.animT);

      // SLERP via THREE.Quaternion for geodesic path
      const qCur = new THREE.Quaternion();
      qCur.slerpQuaternions(bi.quatFrom, bi.quatTo, et);

      // Extract direction from quaternion
      const up  = new THREE.Vector3(0, 1, 0);
      up.applyQuaternion(qCur);

      // Convert Three.js coords back to Bloch: three.x→bloch.x, three.y→bloch.z, three.z→bloch.y
      const toLen = Math.sqrt(bi.animTo.x**2 + bi.animTo.y**2 + bi.animTo.z**2);
      const fromLen = Math.sqrt(bi.animFrom.x**2 + bi.animFrom.y**2 + bi.animFrom.z**2);
      const curLen  = fromLen + (toLen - fromLen) * et;

      const curBV = {
        x: up.x * curLen,
        y: up.z * curLen,
        z: up.y * curLen,
      };
      updateBlochArrowBI(bi, curBV);
    }

    bi.renderer.render(bi.scene, bi.camera);
    drawBlochAxisLabelsBI(bi);
  });

  // Update entanglement SVG positions each frame (bloch wraps may shift)
  if (appMode === 'guided' && currentQS()) {
    // SVG is updated on step change, not every frame — performance.
    // But we do update noisy border classes
    blochInstances.forEach(bi => {
      const wrap = document.getElementById(`bloch-wrap-${bi.qubitIdx}`);
      if (wrap) {
        if (QuantumNoise.level > 0.2) wrap.classList.add('noisy');
        else wrap.classList.remove('noisy');
      }
    });
  }
}

// ═══════════════════════════════════════════════════════════
//  QUANTUM NOISE UI — Feature 5
// ═══════════════════════════════════════════════════════════
function bindNoiseSlider() {
  const slider = document.getElementById('noise-slider');
  slider.addEventListener('input', () => {
    const val = parseInt(slider.value);
    const pct = val / 100;
    QuantumNoise.level = pct;
    document.getElementById('noise-val').textContent = val + '%';

    const badge = document.getElementById('noise-level-badge');
    const desc  = document.getElementById('noise-desc');
    const ni_t1 = document.getElementById('ni-t1');
    const ni_t2 = document.getElementById('ni-t2');
    const ni_dp = document.getElementById('ni-dp');

    if (val === 0) {
      badge.className = 'noise-level-badge';
      badge.textContent = 'IDEAL';
      desc.textContent = 'Ideal quantum hardware — no decoherence.';
      ni_t1.classList.remove('active'); ni_t2.classList.remove('active'); ni_dp.classList.remove('active');
    } else if (val < 20) {
      badge.className = 'noise-level-badge';
      badge.textContent = 'LOW';
      desc.textContent = 'Low noise: slight Bloch vector shrinkage per gate. Resembles near-term NISQ devices.';
      ni_dp.classList.add('active'); ni_t1.classList.remove('active'); ni_t2.classList.remove('active');
    } else if (val < 50) {
      badge.className = 'noise-level-badge warn';
      badge.textContent = 'MODERATE';
      desc.textContent = 'Moderate noise: T₂ dephasing visible — Bloch vector shrinks toward equator. Phase info lost.';
      ni_dp.classList.add('active'); ni_t2.classList.add('active'); ni_t1.classList.remove('active');
    } else if (val < 80) {
      badge.className = 'noise-level-badge warn';
      badge.textContent = 'HIGH';
      desc.textContent = 'High noise: T₁ + T₂ active. State decoheres toward mixed (center). Entanglement degraded.';
      ni_dp.classList.add('active'); ni_t2.classList.add('active'); ni_t1.classList.add('active');
    } else {
      badge.className = 'noise-level-badge danger';
      badge.textContent = 'DECOHERENT';
      desc.textContent = 'Extreme decoherence: fully mixed state. Quantum advantage destroyed. Bloch vector at center.';
      ni_dp.classList.add('active'); ni_t2.classList.add('active'); ni_t1.classList.add('active');
    }

    // Rebuild state history with noise applied
    if (currentAlgo && appMode === 'guided') {
      buildStateHistory(currentAlgo);
      renderAll();
      // Re-animate bloch with noisy state
      const qs = currentQS();
      for (let k = 0; k < numQubits; k++) {
        const bi = blochInstances[k];
        if (!bi) continue;
        let bv = qs.bloch(k);
        if (pct > 0.01) {
          bv = QuantumNoise.applyRelaxationToBloch(bv, pct * 0.12, pct * 0.18);
        }
        animateBlochBI(bi, bi.animTo, bv, 400);
      }
    } else if (appMode === 'sandbox') {
      rebuildSandboxState();
    }
  });
}

// ── Feature 2: Bind two-qubit gate error multiplier slider ─
function bindTwoQSlider() {
  const sl  = document.getElementById('twoq-mul-slider');
  const lbl = document.getElementById('twoq-mul-val');
  if (!sl) return;
  sl.addEventListener('input', () => {
    const v = parseInt(sl.value);
    QuantumNoise.twoQubitMul = v;
    if (lbl) lbl.textContent = v + '×';
    // Rebuild circuit states so asymmetric noise is re-applied
    if (QuantumNoise.level > 0.001) {
      if (currentAlgo && appMode === 'guided') {
        buildStateHistory(currentAlgo);
        renderAll();
      } else if (appMode === 'sandbox') {
        rebuildSandboxState();
      }
    }
  });
}

// ═══════════════════════════════════════════════════════════
//  SANDBOX MODE — Feature 1 (Drag-and-Drop Circuit Builder)
// ═══════════════════════════════════════════════════════════

// Sandbox state
let sbQubits   = 1;
let sbSteps    = [];   // [ { type, gate, qubit, control, target, a, b } ]
let dragGate   = null; // currently dragging
let dragGhost  = null;
let sbDropCol  = -1;   // highlighted drop column

function initSandboxMode() {
  sbQubits = 1;
  sbSteps  = [];
  setSandboxQubits(1);
}

function setSandboxQubits(n) {
  sbQubits = n;
  document.querySelectorAll('.sb-qbit-btn').forEach(btn => {
    btn.classList.toggle('active', parseInt(btn.dataset.n) === n);
  });
  // Show/hide 2-qubit gates
  const vis = n >= 2;
  document.getElementById('palette-2q').style.display         = vis ? '' : 'none';
  document.getElementById('palette-gates-2q').style.display   = vis ? '' : 'none';
  // Rebuild multi-bloch for new qubit count
  initAllBloch(n);
  rebuildSandboxState();
  drawSandboxCircuit();
}

// ── Drag start from palette ────────────────────────────────
function bindSandbox() {
  const palette = document.getElementById('gate-palette');
  palette.addEventListener('dragstart', e => {
    const pg = e.target.closest('.pg');
    if (!pg) return;
    dragGate = { gate: pg.dataset.gate, type: pg.dataset.type, label: pg.textContent.trim() };
    pg.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'copy';
    e.dataTransfer.setData('text/plain', dragGate.gate);

    // Custom ghost
    dragGhost = document.createElement('div');
    dragGhost.className = 'drag-ghost';
    dragGhost.textContent = dragGate.label;
    document.body.appendChild(dragGhost);
    e.dataTransfer.setDragImage(dragGhost, 20, 17);
  });

  palette.addEventListener('dragend', e => {
    const pg = e.target.closest('.pg');
    if (pg) pg.classList.remove('dragging');
    if (dragGhost) { dragGhost.remove(); dragGhost = null; }
    document.getElementById('sb-drop-overlay').classList.remove('active');
    sbDropCol = -1;
    drawSandboxCircuit();
  });

  // ── Drag over circuit canvas ────────────────────────────
  const sbWrap = document.getElementById('sb-circuit-wrap');
  sbWrap.addEventListener('dragover', e => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    document.getElementById('sb-drop-overlay').classList.add('active');

    // Determine which column is hovered
    const rect = sbWrap.getBoundingClientRect();
    const x    = e.clientX - rect.left;
    const col  = getSandboxDropCol(x);
    if (col !== sbDropCol) {
      sbDropCol = col;
      drawSandboxCircuit();
    }
  });

  sbWrap.addEventListener('dragleave', () => {
    document.getElementById('sb-drop-overlay').classList.remove('active');
    sbDropCol = -1;
    drawSandboxCircuit();
  });

  // ── Drop ────────────────────────────────────────────────
  sbWrap.addEventListener('drop', e => {
    e.preventDefault();
    document.getElementById('sb-drop-overlay').classList.remove('active');
    if (!dragGate) return;

    const rect = sbWrap.getBoundingClientRect();
    const x    = e.clientX - rect.left;
    const y    = e.clientY - rect.top;
    const col  = getSandboxDropCol(x);
    const qubitRow = getSandboxDropQubit(y);

    addSandboxGate(dragGate, col, qubitRow);
    dragGate  = null;
    sbDropCol = -1;
  });

  // Clear button
  document.getElementById('sb-clear').addEventListener('click', () => {
    sbSteps = [];
    rebuildSandboxState();
    drawSandboxCircuit();
    renderSandboxStepList();
  });
}

const SB_MARG_L = 40, SB_GATE_W = 30, SB_GAP = 8, SB_COL_W = SB_GATE_W + SB_GAP;

function getSandboxDropCol(x) {
  // Returns column index (0-based)
  const maxCol = Math.max(sbSteps.length, 0);
  const col    = Math.floor((x - SB_MARG_L) / SB_COL_W);
  return Math.max(0, Math.min(col, maxCol));
}

function getSandboxDropQubit(y) {
  const ROW_H = 40, HEADER_H = 14;
  const row = Math.floor((y - HEADER_H) / ROW_H);
  return Math.max(0, Math.min(row, sbQubits - 1));
}

function addSandboxGate(gate, col, qubitRow) {
  let step = null;
  const type = gate.type;

  if (type === 'gate' || type === 'measure') {
    step = { type, gate: gate.gate, qubit: qubitRow, gateSymbol: gate.label };
  } else if (type === 'cnot') {
    const ctrl = qubitRow;
    const tgt  = qubitRow === sbQubits - 1 ? 0 : qubitRow + 1;
    step = { type: 'cnot', control: ctrl, target: tgt, gateSymbol: 'CNOT' };
  } else if (type === 'cz') {
    const ctrl = qubitRow;
    const tgt  = qubitRow === sbQubits - 1 ? 0 : qubitRow + 1;
    step = { type: 'cz', control: ctrl, target: tgt, gateSymbol: 'CZ' };
  } else if (type === 'swap') {
    const qa = qubitRow;
    const qb = qubitRow === sbQubits - 1 ? 0 : qubitRow + 1;
    step = { type: 'swap', a: qa, b: qb, gateSymbol: 'SWAP' };
  }

  if (!step) return;

  // Insert at column
  sbSteps.splice(col, 0, step);
  rebuildSandboxState();
  drawSandboxCircuit();
  renderSandboxStepList();

  // Flash effect on circuit
  const wrap = document.getElementById('sb-circuit-wrap');
  wrap.classList.add('gate-drop-flash');
  setTimeout(() => wrap.classList.remove('gate-drop-flash'), 700);
}

function rebuildSandboxState() {
  if (sbSteps.length === 0) {
    const qs = new QuantumState(sbQubits);
    stateHistory = [qs.clone()];
    renderAll_Sandbox(qs);
    return;
  }

  stateHistory = [];
  let qs = new QuantumState(sbQubits);
  stateHistory.push(qs.clone());

  for (const step of sbSteps) {
    qs = applyStep(qs, step);
    stateHistory.push(qs.clone());
  }

  const finalQS = stateHistory[stateHistory.length - 1];
  renderAll_Sandbox(finalQS);
}

function renderAll_Sandbox(qs) {
  renderStateVector(qs);
  renderProbCanvas(qs);
  renderPhasor(qs);
  updateEntanglementVisual(qs);

  // Animate bloch to final state
  for (let k = 0; k < sbQubits; k++) {
    const bi = blochInstances[k];
    if (!bi) continue;
    let bv = qs.bloch(k);
    if (QuantumNoise.level > 0.01) {
      bv = QuantumNoise.applyRelaxationToBloch(bv, QuantumNoise.level * 0.12, QuantumNoise.level * 0.18);
    }
    animateBlochBI(bi, bi.animTo, bv, 550);
  }
}

// ── Draw sandbox circuit ───────────────────────────────────
function drawSandboxCircuit() {
  const canvas = document.getElementById('sb-circuit-canvas');
  const wrap   = document.getElementById('sb-circuit-wrap');
  const n      = sbQubits;
  const steps  = sbSteps;

  const ROW_H = 40, HEADER_H = 14, PAD_B = 10;
  const GATE_H = 22, MARG_R = 12;

  const numCols = steps.length + 1; // +1 for drop zone
  const W = Math.max(wrap.clientWidth || 220, SB_MARG_L + numCols * SB_COL_W + MARG_R);
  const H = HEADER_H + n * ROW_H + PAD_B;

  canvas.width  = W;
  canvas.height = H;
  canvas.style.height = H + 'px';

  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#091525';
  ctx.fillRect(0, 0, W, H);

  const WIRE     = 'rgba(0,229,255,0.18)';
  const GATE_BG  = '#0c1d35';
  const GATE_BD  = 'rgba(0,229,255,0.3)';
  const GATE_HI  = 'rgba(0,229,255,0.1)';

  // Qubit labels + wires
  for (let k = 0; k < n; k++) {
    const y = HEADER_H + k * ROW_H + ROW_H / 2;
    ctx.font = '9px "Share Tech Mono"';
    ctx.fillStyle = 'rgba(186,104,200,0.8)';
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    ctx.fillText(`q${k}`, SB_MARG_L - 5, y);

    ctx.strokeStyle = WIRE; ctx.lineWidth = 1;
    ctx.setLineDash([4, 5]);
    ctx.beginPath(); ctx.moveTo(SB_MARG_L, y); ctx.lineTo(W - MARG_R, y); ctx.stroke();
    ctx.setLineDash([]);
  }

  // Draw drop-zone highlight
  if (sbDropCol >= 0) {
    const dx = SB_MARG_L + sbDropCol * SB_COL_W;
    const grd = ctx.createLinearGradient(dx - 4, 0, dx + SB_GATE_W + 4, 0);
    grd.addColorStop(0, 'transparent');
    grd.addColorStop(0.5, 'rgba(0,229,255,0.12)');
    grd.addColorStop(1, 'transparent');
    ctx.fillStyle = grd;
    ctx.fillRect(dx - 4, HEADER_H, SB_GATE_W + 8, n * ROW_H);
  }

  // Draw existing gates
  steps.forEach((step, i) => {
    const x = SB_MARG_L + i * SB_COL_W;

    if (step.type === 'cnot' || step.type === 'cz') {
      const cy = HEADER_H + step.control * ROW_H + ROW_H / 2;
      const ty = HEADER_H + step.target  * ROW_H + ROW_H / 2;
      ctx.strokeStyle = 'rgba(0,229,255,0.5)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(x + SB_GATE_W/2, cy); ctx.lineTo(x + SB_GATE_W/2, ty); ctx.stroke();
      ctx.fillStyle = '#00e5ff';
      ctx.beginPath(); ctx.arc(x + SB_GATE_W/2, cy, 4, 0, Math.PI*2); ctx.fill();
      if (step.type === 'cnot') {
        ctx.strokeStyle = '#00e5ff'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(x + SB_GATE_W/2, ty, 7, 0, Math.PI*2); ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x + SB_GATE_W/2 - 7, ty); ctx.lineTo(x + SB_GATE_W/2 + 7, ty);
        ctx.moveTo(x + SB_GATE_W/2, ty - 7); ctx.lineTo(x + SB_GATE_W/2, ty + 7);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#00e5ff';
        ctx.beginPath(); ctx.arc(x + SB_GATE_W/2, ty, 4, 0, Math.PI*2); ctx.fill();
      }
    } else if (step.type === 'swap') {
      const ay = HEADER_H + step.a * ROW_H + ROW_H / 2;
      const by2 = HEADER_H + step.b * ROW_H + ROW_H / 2;
      ctx.strokeStyle = 'rgba(0,229,255,0.5)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(x + SB_GATE_W/2, ay); ctx.lineTo(x + SB_GATE_W/2, by2); ctx.stroke();
      drawXMark(ctx, x + SB_GATE_W/2, ay, 6, '#00e5ff');
      drawXMark(ctx, x + SB_GATE_W/2, by2, 6, '#00e5ff');
    } else if (step.type === 'measure') {
      const qy = HEADER_H + step.qubit * ROW_H + ROW_H / 2;
      drawMeasureBox(ctx, x, qy - GATE_H/2, SB_GATE_W, GATE_H, false, '#ffd740', '#00e5ff');
    } else if (step.type === 'gate') {
      const qy = HEADER_H + step.qubit * ROW_H + ROW_H / 2;
      const lbl = step.gateSymbol || step.gate;
      // Color gates by type
      const isH = step.gate === 'H';
      const clr = isH ? '#00e5ff' : 'rgba(0,229,255,0.7)';
      ctx.fillStyle   = GATE_BG;
      ctx.strokeStyle = GATE_BD;
      ctx.lineWidth   = 1;
      roundRect(ctx, x, qy - GATE_H/2, SB_GATE_W, GATE_H, 3);
      ctx.fill(); ctx.stroke();
      ctx.font = lbl.length > 2 ? '7px "Share Tech Mono"' : '10px "Share Tech Mono"';
      ctx.fillStyle = clr;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(lbl, x + SB_GATE_W/2, qy);
    }
  });

  // Empty drop hint
  if (steps.length === 0) {
    ctx.font = '9px "Share Tech Mono"';
    ctx.fillStyle = 'rgba(0,229,255,0.2)';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('← drag gates here', W / 2, HEADER_H + n * ROW_H / 2);
  }
}

// ── Render sandbox step list ───────────────────────────────
function renderSandboxStepList() {
  const el = document.getElementById('sb-step-list');
  if (sbSteps.length === 0) {
    el.innerHTML = '<div class="sb-step-empty">Drag gates onto the circuit above to build your quantum program.</div>';
    return;
  }
  el.innerHTML = sbSteps.map((step, i) => {
    let qLabel = '';
    if (step.type === 'gate' || step.type === 'measure') qLabel = `q${step.qubit}`;
    else if (step.type === 'cnot' || step.type === 'cz') qLabel = `ctrl:q${step.control} tgt:q${step.target}`;
    else if (step.type === 'swap') qLabel = `q${step.a}↔q${step.b}`;
    const sym = step.gateSymbol || step.type.toUpperCase();
    return `<div class="sb-step-item" data-idx="${i}">
      <span class="sb-step-gate">${sym}</span>
      <span class="sb-step-qubits">${qLabel}</span>
      <span class="sb-step-del" data-idx="${i}" title="Remove">✕</span>
    </div>`;
  }).join('');

  el.querySelectorAll('.sb-step-del').forEach(btn => {
    btn.addEventListener('click', e => {
      const idx = parseInt(e.target.dataset.idx);
      sbSteps.splice(idx, 1);
      rebuildSandboxState();
      drawSandboxCircuit();
      renderSandboxStepList();
    });
  });
}

// ── Guided mode drawCircuit wires call ─────────────────────
function renderAll() {
  const qs = currentQS();
  if (appMode === 'guided') {
    drawCircuit();
    document.getElementById('step-cur').textContent = currentStep < 0 ? '0' : currentStep + 1;
  } else {
    drawSandboxCircuit();
  }
  renderStateVector(qs);
  renderProbCanvas(qs);
  renderPhasor(qs);
  updateEntanglementVisual(qs);
}
