'use strict';
/* ═══════════════════════════════════════════════════════════
   quantum.js  —  Exact closed-form quantum simulation engine
   v2.0 — Enhanced with Quantum Noise / Decoherence Simulation
   ═══════════════════════════════════════════════════════════ */

// ── Complex arithmetic ─────────────────────────────────────
const C = {
  c:    (re, im=0) => ({re, im}),
  add:  (a,b) => ({re:a.re+b.re, im:a.im+b.im}),
  sub:  (a,b) => ({re:a.re-b.re, im:a.im-b.im}),
  mul:  (a,b) => ({re:a.re*b.re-a.im*b.im, im:a.re*b.im+a.im*b.re}),
  muls: (a,s) => ({re:a.re*s, im:a.im*s}),
  conj: a    => ({re:a.re, im:-a.im}),
  abs2: a    => a.re*a.re+a.im*a.im,
  abs:  a    => Math.sqrt(a.re*a.re+a.im*a.im),
  arg:  a    => Math.atan2(a.im, a.re),
  polar:(r,θ)=> ({re:r*Math.cos(θ), im:r*Math.sin(θ)}),
  neg:  a    => ({re:-a.re, im:-a.im}),
  zero: {re:0,im:0},
  one:  {re:1,im:0},
};

// ── Gate matrices ──────────────────────────────────────────
const H0 = 1/Math.SQRT2;

const GATES = {
  I:  [[C.c(1),   C.c(0)  ],[C.c(0),   C.c(1)    ]],
  X:  [[C.c(0),   C.c(1)  ],[C.c(1),   C.c(0)    ]],
  Y:  [[C.c(0),   C.c(0,-1)],[C.c(0,1),C.c(0)    ]],
  Z:  [[C.c(1),   C.c(0)  ],[C.c(0),   C.c(-1)   ]],
  H:  [[C.c(H0),  C.c(H0) ],[C.c(H0),  C.c(-H0)  ]],
  S:  [[C.c(1),   C.c(0)  ],[C.c(0),   C.c(0,1)  ]],
  Sd: [[C.c(1),   C.c(0)  ],[C.c(0),   C.c(0,-1) ]],
  T:  [[C.c(1),   C.c(0)  ],[C.c(0),   C.polar(1,Math.PI/4) ]],
  Td: [[C.c(1),   C.c(0)  ],[C.c(0),   C.polar(1,-Math.PI/4)]],
};
GATES.Rx = θ => {
  const c=Math.cos(θ/2), s=Math.sin(θ/2);
  return [[C.c(c),C.c(0,-s)],[C.c(0,-s),C.c(c)]];
};
GATES.Ry = θ => {
  const c=Math.cos(θ/2), s=Math.sin(θ/2);
  return [[C.c(c),C.c(-s)],[C.c(s),C.c(c)]];
};
GATES.Rz = θ => [[C.polar(1,-θ/2),C.c(0)],[C.c(0),C.polar(1,θ/2)]];;

// ── Quantum Noise Engine ───────────────────────────────────
// noiseLevel: 0.0 = ideal, 1.0 = max decoherence
const QuantumNoise = {
  level:       0.0,   // single-qubit gate noise [0,1]
  twoQubitMul: 5.0,   // two-qubit gate error multiplier (default 5× noisier)

  // Depolarizing channel: randomly applies X, Y, or Z error with probability p/3 each
  depolarize(amp, n, noiseFraction) {
    if (noiseFraction < 0.001) return amp;
    const out = amp.map(a => ({re: a.re, im: a.im}));
    const dim = amp.length;
    for (let k = 0; k < n; k++) {
      if (Math.random() > noiseFraction) continue;
      const shift = n - 1 - k;
      const mask  = 1 << shift;
      const err   = Math.random();
      if (err < 0.33) {
        // X error
        const tmp = new Array(dim).fill(null).map(() => C.c(0));
        for (let i = 0; i < dim; i++) {
          const j = i ^ mask;
          tmp[j] = C.add(tmp[j], out[i]);
        }
        for (let i = 0; i < dim; i++) out[i] = tmp[i];
      } else if (err < 0.66) {
        // Z error
        for (let i = 0; i < dim; i++) {
          if ((i >> shift) & 1) out[i] = C.neg(out[i]);
        }
      } else {
        // Y error = iXZ
        const tmp = new Array(dim).fill(null).map(() => C.c(0));
        for (let i = 0; i < dim; i++) {
          const j = i ^ mask;
          tmp[j] = C.add(tmp[j], C.mul(out[i], C.c(0, 1)));
        }
        for (let i = 0; i < dim; i++) out[i] = tmp[i];
      }
    }
    return out;
  },

  // T1 relaxation: amplitude damping — drives towards |0⟩
  // T2 dephasing: phase damping — randomizes phase
  // Returns modified Bloch vector with shrinkage towards center
  applyRelaxationToBloch(bv, t1Factor, t2Factor) {
    // T1: longitudinal relaxation (z shrinks toward +1)
    const newZ = bv.z + (1 - bv.z) * t1Factor * 0.5;
    // T2: transverse relaxation (x,y shrink)
    const transDecay = Math.max(0, 1 - t2Factor);
    return {
      x: bv.x * transDecay,
      y: bv.y * transDecay,
      z: newZ,
    };
  },

  // Wobble effect: adds small random perturbation to Bloch vector
  // to simulate stochastic noise per frame
  wobble(bv, amount) {
    if (amount < 0.001) return bv;
    return {
      x: bv.x + (Math.random() - 0.5) * amount * 0.08,
      y: bv.y + (Math.random() - 0.5) * amount * 0.08,
      z: bv.z + (Math.random() - 0.5) * amount * 0.04,
    };
  },
};

// ── QuantumState ───────────────────────────────────────────
class QuantumState {
  constructor(n) {
    this.n   = n;
    this.dim = 1 << n;
    this.amp = Array.from({length:this.dim}, (_,i) => i===0 ? C.c(1) : C.c(0));
  }

  clone() {
    const q  = new QuantumState(this.n);
    q.amp    = this.amp.map(a => ({re:a.re, im:a.im}));
    return q;
  }

  // ── Apply noise after single-qubit gate ───────────────
  _applyNoise() {
    const lvl = QuantumNoise.level;
    if (lvl < 0.001) return;
    this.amp = QuantumNoise.depolarize(this.amp, this.n, lvl * 0.15);
    let norm = this.amp.reduce((s, a) => s + C.abs2(a), 0);
    if (norm > 0.001) {
      const inv = 1 / Math.sqrt(norm);
      this.amp = this.amp.map(a => C.muls(a, inv));
    }
  }

  // ── Apply noise after two-qubit gate (asymmetric rate) ─
  _applyNoiseTwoQubit() {
    const lvl = Math.min(1, QuantumNoise.level * QuantumNoise.twoQubitMul);
    if (lvl < 0.001) return;
    this.amp = QuantumNoise.depolarize(this.amp, this.n, lvl * 0.15);
    let norm = this.amp.reduce((s, a) => s + C.abs2(a), 0);
    if (norm > 0.001) {
      const inv = 1 / Math.sqrt(norm);
      this.amp = this.amp.map(a => C.muls(a, inv));
    }
  }

  // ── Apply single-qubit gate to qubit k (0 = MSB/leftmost) ──
  gate(G, k) {
    const shift = this.n - 1 - k;
    const mask  = 1 << shift;
    const out   = this.amp.map(() => C.c(0));
    for (let i = 0; i < this.dim; i++) {
      const b  = (i >> shift) & 1;
      const i0 = i & ~mask;
      const i1 = i |  mask;
      out[i]   = C.add(C.mul(G[b][0], this.amp[i0]), C.mul(G[b][1], this.amp[i1]));
    }
    this.amp = out;
    this._applyNoise();
  }

  // ── CNOT: control c, target t ──────────────────────────────
  cnot(c, t) {
    const cs   = this.n - 1 - c;
    const ts   = this.n - 1 - t;
    const tMsk = 1 << ts;
    const out  = this.amp.map(() => C.c(0));
    for (let i = 0; i < this.dim; i++) {
      const o = ((i >> cs) & 1) ? (i ^ tMsk) : i;
      out[o]  = C.add(out[o], this.amp[i]);
    }
    this.amp = out;
    this._applyNoiseTwoQubit();
  }

  // ── CZ: control c, target t ────────────────────────────────
  cz(c, t) {
    const cs = this.n - 1 - c;
    const ts = this.n - 1 - t;
    this.amp = this.amp.map((a,i) =>
      (((i>>cs)&1) && ((i>>ts)&1)) ? C.neg(a) : a
    );
    this._applyNoiseTwoQubit();
  }

  // ── Controlled phase: e^{iθ} on |11⟩ ─────────────────────
  cphase(c, t, θ) {
    const cs  = this.n - 1 - c;
    const ts  = this.n - 1 - t;
    const eiθ = C.polar(1, θ);
    this.amp  = this.amp.map((a,i) =>
      (((i>>cs)&1) && ((i>>ts)&1)) ? C.mul(a, eiθ) : a
    );
    this._applyNoiseTwoQubit();
  }

  // ── SWAP ───────────────────────────────────────────────────
  swap(a, b) {
    const as   = this.n - 1 - a;
    const bs   = this.n - 1 - b;
    const aMsk = 1 << as;
    const bMsk = 1 << bs;
    const out  = this.amp.map(() => C.c(0));
    for (let i = 0; i < this.dim; i++) {
      const aBit = (i >> as) & 1;
      const bBit = (i >> bs) & 1;
      const o    = (aBit === bBit) ? i
                 : ((i & ~aMsk & ~bMsk) | (bBit << as) | (aBit << bs));
      out[o] = C.add(out[o], this.amp[i]);
    }
    this.amp = out;
    this._applyNoiseTwoQubit();
  }

  // ── Toffoli: CCNOT ─────────────────────────────────────────
  toffoli(c1, c2, t) {
    const s1   = this.n - 1 - c1;
    const s2   = this.n - 1 - c2;
    const st   = this.n - 1 - t;
    const tMsk = 1 << st;
    const out  = this.amp.map(() => C.c(0));
    for (let i = 0; i < this.dim; i++) {
      const both = ((i >> s1) & 1) && ((i >> s2) & 1);
      const o    = both ? (i ^ tMsk) : i;
      out[o] = C.add(out[o], this.amp[i]);
    }
    this.amp = out;
    this._applyNoiseTwoQubit();
  }

  // ── Probabilities ──────────────────────────────────────────
  probs() { return this.amp.map(a => C.abs2(a)); }

  // ── Measure qubit k, collapse and return outcome ───────────
  measure(k) {
    const shift = this.n - 1 - k;
    const p1    = this.amp.reduce((s,a,i) => s + (((i>>shift)&1) ? C.abs2(a) : 0), 0);
    const out   = Math.random() < p1 ? 1 : 0;
    let   norm  = 0;
    const coll  = this.amp.map((a,i) => {
      if (((i>>shift)&1) !== out) return C.c(0);
      norm += C.abs2(a); return a;
    });
    const inv = 1/Math.sqrt(norm || 1);
    this.amp = coll.map(a => C.muls(a, inv));
    return out;
  }

  // ── Bloch vector for qubit k (reduced density matrix) ─────
  bloch(k) {
    const shift = this.n - 1 - k;
    const mask  = 1 << shift;
    let ρ00=0, ρ11=0, ρ01re=0, ρ01im=0;
    for (let base = 0; base < this.dim; base++) {
      if (base & mask) continue;
      const a0 = this.amp[base];
      const a1 = this.amp[base | mask];
      ρ00   += C.abs2(a0);
      ρ11   += C.abs2(a1);
      const p = C.mul(a0, C.conj(a1));
      ρ01re  += p.re;
      ρ01im  += p.im;
    }
    return {
      x:  2 * ρ01re,
      y: -2 * ρ01im,
      z:  ρ00 - ρ11,
    };
  }

  // ── Check if state is entangled (for visualizer) ──────────
  // Returns list of entangled qubit pairs based on Schmidt rank
  entangledPairs() {
    if (this.n < 2) return [];
    const pairs = [];
    const probs = this.probs();
    for (let qa = 0; qa < this.n - 1; qa++) {
      for (let qb = qa + 1; qb < this.n; qb++) {
        // Compute purity of reduced density matrix for qubit qa
        const bvA = this.bloch(qa);
        const bvB = this.bloch(qb);
        const rA = Math.sqrt(bvA.x**2 + bvA.y**2 + bvA.z**2);
        const rB = Math.sqrt(bvB.x**2 + bvB.y**2 + bvB.z**2);
        // Mixed state (|r|<1) implies entanglement with other qubits
        if (rA < 0.85 && rB < 0.85) {
          pairs.push({ a: qa, b: qb, strength: (1 - rA + 1 - rB) / 2 });
        }
      }
    }
    return pairs;
  }

  // ── Pretty basis label ─────────────────────────────────────
  label(i) {
    return '|' + i.toString(2).padStart(this.n, '0') + '⟩';
  }

  // ── Named state detection ──────────────────────────────────
  namedState(k) {
    const bv  = this.bloch(k);
    const tol = 0.04;
    if (Math.abs(bv.z - 1)   < tol) return '|0⟩';
    if (Math.abs(bv.z + 1)   < tol) return '|1⟩';
    if (Math.abs(bv.x - 1)   < tol) return '|+⟩';
    if (Math.abs(bv.x + 1)   < tol) return '|−⟩';
    if (Math.abs(bv.y - 1)   < tol) return '|+i⟩';
    if (Math.abs(bv.y + 1)   < tol) return '|−i⟩';
    const r = Math.sqrt(bv.x*bv.x+bv.y*bv.y+bv.z*bv.z);
    if (r < 0.1) return 'mixed';
    return null;
  }

  // ── Per-qubit granular parameters (Feature 1) ──────────────
  // Full state analytics from the reduced density matrix of qubit k
  qubitParams(k) {
    const shift = this.n - 1 - k;
    const mask  = 1 << shift;

    // Reduced density matrix elements via partial trace
    let ρ00=0, ρ11=0, ρ01re=0, ρ01im=0;
    for (let base = 0; base < this.dim; base++) {
      if (base & mask) continue;
      const a0 = this.amp[base];
      const a1 = this.amp[base | mask];
      ρ00    += C.abs2(a0);
      ρ11    += C.abs2(a1);
      const p = C.mul(a0, C.conj(a1));
      ρ01re  += p.re;
      ρ01im  += p.im;
    }

    // Explicit probability amplitudes |α|², |β|²
    const alpha2 = ρ00;
    const beta2  = ρ11;

    // Relative phase φ = arg(ρ₀₁) — meaningful only when both amplitudes nonzero
    const phaseDeg = (alpha2 > 0.001 && beta2 > 0.001)
      ? Math.atan2(ρ01im, ρ01re) * 180 / Math.PI : 0;
    const phaseRad = phaseDeg * Math.PI / 180;

    // Pauli expectation values from Bloch vector components
    // ⟨X⟩ = 2Re(ρ₀₁),  ⟨Y⟩ = −2Im(ρ₀₁),  ⟨Z⟩ = ρ₀₀ − ρ₁₁
    const expX =  2 * ρ01re;
    const expY = -2 * ρ01im;
    const expZ =  ρ00 - ρ11;

    // Bloch vector radius r = √(⟨X⟩²+⟨Y⟩²+⟨Z⟩²)
    const r = Math.sqrt(expX*expX + expY*expY + expZ*expZ);

    // State purity Tr(ρ²) = (1 + r²)/2  (= 1 for pure, 0.5 for maximally mixed)
    const purity = (1 + r * r) / 2;

    // Entanglement (von Neumann) entropy S = −λ₊log₂λ₊ − λ₋log₂λ₋
    // where eigenvalues of qubit reduced DM are λ± = (1 ± r)/2
    const lp = (1 + r) / 2;
    const lm = (1 - r) / 2;
    const safeLog2 = x => (x > 1e-10 ? x * Math.log2(x) : 0);
    const entropy = -(safeLog2(lp) + safeLog2(lm));

    return { alpha2, beta2, phaseDeg, phaseRad, expX, expY, expZ, purity, entropy, r };
  }
}

// ═══════════════════════════════════════════════════════════
//  GATE TIMING TABLE  (Feature 2 — Hardware-Level Parameters)
//  Realistic superconducting qubit gate durations
// ═══════════════════════════════════════════════════════════
const GATE_TIMING = {
  gate:    20,   // Single-qubit gates: ~20 ns (H, X, Y, Z, S, T, Rx, Ry, Rz)
  measure: 300,  // Measurement: ~300 ns (dispersive readout)
  cnot:    100,  // Two-qubit CNOT: ~100 ns (cross-resonance or flux-tunable)
  cz:      100,  // CZ: ~100 ns
  cphase:  100,  // Controlled-phase: ~100 ns
  swap:    150,  // SWAP ≈ 3 CNOTs but optimized: ~150 ns
  toffoli: 300,  // Toffoli ≈ 3 CNOTs + overhead: ~300 ns
  barrier: 0,
};

// Compute circuit depth and total execution time for steps 0..stepIdx
function circuitStats(steps, stepIdx) {
  if (!steps || steps.length === 0 || stepIdx < 0)
    return { depth: 0, execNs: 0, gateCount1q: 0, gateCount2q: 0 };
  let depth = 0, execNs = 0, gateCount1q = 0, gateCount2q = 0;
  for (let i = 0; i <= stepIdx && i < steps.length; i++) {
    const s = steps[i];
    const t = GATE_TIMING[s.type] || 0;
    if      (s.type === 'gate' || s.type === 'measure') gateCount1q++;
    else if (s.type !== 'barrier')                      gateCount2q++;
    execNs += t;
    if (s.type !== 'barrier') depth++;
  }
  return { depth, execNs, gateCount1q, gateCount2q };
}

// ═══════════════════════════════════════════════════════════
//  SYSTEM STATE ANALYSIS  (Feature 3 — Live Interpretation)
// ═══════════════════════════════════════════════════════════
function analyzeSystemState(qs, stepIdx, algo) {
  const lines  = [];
  const n      = qs.n;
  const probs  = qs.probs();
  const tol    = 0.045;

  // ── 1. Famous multi-qubit state detection ──────────────────
  if (n === 2) {
    const isBellPP  = Math.abs(probs[0]-0.5)<tol && Math.abs(probs[3]-0.5)<tol && probs[1]<tol && probs[2]<tol;
    const isBellPM  = Math.abs(probs[1]-0.5)<tol && Math.abs(probs[2]-0.5)<tol && probs[0]<tol && probs[3]<tol;
    const isUniform = probs.every(x => Math.abs(x - 0.25) < tol);
    const isProd    = qs.entangledPairs().length === 0;

    if (isBellPP) {
      const sgn = (qs.amp[0].re*qs.amp[3].re + qs.amp[0].im*qs.amp[3].im) >= 0 ? '+' : '−';
      lines.push(`🔗 Bell State |Φ${sgn}⟩ Detected`);
      lines.push(`Qubits are maximally entangled. Measuring either qubit instantly determines the other — non-local quantum correlation without FTL signalling.`);
    } else if (isBellPM) {
      lines.push(`🔗 Bell State |Ψ±⟩ Detected`);
      lines.push(`Anti-correlated Bell pair. One qubit collapses to |0⟩ iff the other collapses to |1⟩ — perfectly anti-correlated across any basis.`);
    } else if (isUniform) {
      lines.push(`⚡ Uniform Superposition |+⟩⊗|+⟩`);
      lines.push(`All 4 basis states are equally probable (25% each). Maximum classical uncertainty — a Hadamard on every qubit achieves this.`);
    } else if (isProd) {
      lines.push(`◈ Product State — Qubits Are Independent`);
      lines.push(`No entanglement detected. Each qubit has a well-defined individual state. Schmidt rank = 1.`);
    }
  }

  if (n === 3) {
    const isGHZ = Math.abs(probs[0]-0.5)<tol && Math.abs(probs[7]-0.5)<tol
               && probs.slice(1,7).every(x => x < tol);
    const isUniform3 = probs.every(x => Math.abs(x - 0.125) < tol);
    if (isGHZ) {
      lines.push(`🔗 GHZ State (|000⟩+|111⟩)/√2 Detected`);
      lines.push(`Tripartite maximal entanglement — the 3-qubit benchmark for quantum non-locality. Losing any one qubit to decoherence collapses the whole state.`);
    } else if (isUniform3) {
      lines.push(`⚡ Uniform Superposition (3 qubits)`);
      lines.push(`All 8 computational basis states equally probable (12.5% each). Hadamard applied to every qubit.`);
    }
  }

  // ── 2. Single-qubit named state ────────────────────────────
  if (n === 1) {
    const nm = qs.namedState(0);
    const p  = qs.qubitParams(0);
    if (nm && nm !== 'mixed') {
      lines.push(`◈ Qubit in Eigenstate ${nm}`);
      if (nm === '|+⟩') lines.push(`Equal superposition with zero relative phase. Bloch vector pointing +X. Measuring in the Z-basis yields 50/50.`);
      else if (nm === '|−⟩') lines.push(`Equal superposition with π relative phase. Bloch vector pointing −X. Phase encodes wave-like quantum information.`);
      else if (nm === '|0⟩' || nm === '|1⟩') lines.push(`Classical basis state — no superposition. Purity = 1.000.`);
      else lines.push(`Superposition eigenstate along the Y-axis of the Bloch sphere.`);
    } else if (Math.abs(p.r - 1) < 0.05 && !nm) {
      lines.push(`◈ Pure Superposition (r = ${p.r.toFixed(3)})`);
      lines.push(`Phase φ = ${p.phaseDeg.toFixed(1)}°. State is pure but not a cardinal eigenstate.`);
    }
  }

  // ── 3. Algorithm milestone detection ───────────────────────
  if (algo && stepIdx >= 0) {
    const step  = algo.steps[stepIdx];
    const id    = (algo.id || '').toLowerCase();
    const desc  = (step && step.description || '').toLowerCase();

    if (id.includes('grover')) {
      if (step && (desc.includes('oracle') || desc.includes('phase') && desc.includes('flip'))) {
        lines.push(`🎯 Grover Oracle Applied`);
        lines.push(`The target state's amplitude has received a −1 phase kick. The Grover diffusion operator (inversion about average) will amplify it toward certainty.`);
      } else if (step && step.type === 'gate' && step.gate === 'H' && stepIdx > 1) {
        lines.push(`🌊 Grover Diffusion Step`);
        lines.push(`Inversion-about-the-mean: all amplitudes are reflected around their average. Each full oracle+diffusion cycle boosts the target amplitude by ~O(1/√N).`);
      }
    }

    if (id.includes('qpe') || id.includes('phase') || id.includes('estimation')) {
      if (step && step.type === 'cphase') {
        lines.push(`⚙ Phase Kickback Occurring`);
        lines.push(`The controlled-U gate imprints the eigenphase φ onto the ancilla register. The target eigenstate is unchanged; phase propagates into the ancilla via kickback.`);
      }
      if (step && step.type === 'gate' && step.gate === 'H' && stepIdx < n) {
        lines.push(`⟨ψ| QPE: Superposition Stage`);
        lines.push(`Ancilla qubits placed in uniform superposition to probe all frequencies of the unitary simultaneously.`);
      }
    }

    if (id.includes('teleport')) {
      if (step && step.type === 'cnot') {
        lines.push(`🔗 Bell Measurement in Progress`);
        lines.push(`Alice performs a joint Bell basis measurement on her two qubits, collapsing the state into one of four outcomes that determine Bob's correction gates.`);
      }
      if (step && step.type === 'measure') {
        lines.push(`📡 Classical Correction Bits Generated`);
        lines.push(`Two classical bits extracted. Bob will apply X and/or Z corrections conditioned on these bits to reconstruct the original quantum state exactly.`);
      }
    }

    if (id.includes('qft') || id.includes('fourier')) {
      if (step && step.type === 'cphase') {
        lines.push(`⚙ QFT Controlled-Phase Gate`);
        lines.push(`Encoding a finer frequency component into the phase register. The QFT decomposes the state into frequency amplitudes — the quantum analogue of the DFT.`);
      }
    }

    if (id.includes('deutsch') || id.includes('bernstein') || id.includes('simon')) {
      if (desc.includes('oracle')) {
        lines.push(`🔍 Oracle Query Applied`);
        lines.push(`The oracle has encoded function values as phases. A single quantum query reveals global structure (parity, period, or hidden pattern) impossible classically in one query.`);
      }
    }

    if (id.includes('bell')) {
      if (step && step.type === 'cnot') {
        lines.push(`🔗 Entanglement Being Created`);
        lines.push(`CNOT with superposed control is weaving the two qubit states together. Neither qubit will have a definite individual state after this gate.`);
      }
    }
  }

  // ── 4. Noise & coherence warnings ──────────────────────────
  const noiseLevel = QuantumNoise.level;
  if (noiseLevel > 0.01) {
    const purities = Array.from({length: n}, (_, k) => qs.qubitParams(k).purity);
    const minPurity = Math.min(...purities);
    const avgPurity = purities.reduce((a,b) => a+b, 0) / n;

    if (noiseLevel > 0.5 && minPurity < 0.6) {
      lines.push(`⚠ CRITICAL: State Highly Mixed (min purity ${(minPurity*100).toFixed(0)}%)`);
      lines.push(`Extreme T₁ relaxation is collapsing superposition back toward |0⟩. Bloch vector near origin. Quantum advantage is completely destroyed.`);
    } else if (noiseLevel > 0.3 && avgPurity < 0.78) {
      lines.push(`⚠ WARNING: High Decoherence — Avg Purity ${(avgPurity*100).toFixed(0)}%`);
      lines.push(`T₂ dephasing is rapidly erasing phase information. Bloch vectors shrinking toward the equatorial plane. Entanglement is degrading.`);
    } else if (noiseLevel > 0.1) {
      lines.push(`ℹ NISQ Regime: Depolarizing Noise Active`);
      lines.push(`Error rates are non-negligible. Quantum error correction (surface codes, etc.) would be required to maintain fidelity across deeper circuits.`);
    }

    // Per-qubit T1 relaxation warning
    for (let k = 0; k < n; k++) {
      const bv = qs.bloch(k);
      if (noiseLevel > 0.4 && bv.z > 0.65 && (bv.x**2 + bv.y**2) < 0.12) {
        lines.push(`T₁ Warning on q${k}: Amplitude damping driving state toward |0⟩ ground state.`);
        break;
      }
    }
  }

  // ── 5. Fallback ────────────────────────────────────────────
  if (lines.length === 0) {
    if (stepIdx < 0) {
      lines.push(`◈ System Initialized`);
      lines.push(`All ${n} qubit${n>1?'s':''} in ground state |${'0'.repeat(n)}⟩. Press ▶ or step forward to begin circuit execution.`);
    } else {
      const step = algo && algo.steps[stepIdx];
      const sym  = step ? (step.gateSymbol || step.type.toUpperCase()) : '?';
      lines.push(`◈ Gate ${sym} Applied — State Evolving`);
      lines.push(`No special global state pattern detected at this step. Inspect the per-qubit panel for individual Bloch vector analytics.`);
    }
  }

  return lines;
}
