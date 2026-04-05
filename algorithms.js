'use strict';
/* ═══════════════════════════════════════════════════════════
   algorithms.js  —  Protocols & Algorithms definitions
   ═══════════════════════════════════════════════════════════ */

// ── PROTOCOLS ─────────────────────────────────────────────
const PROTOCOLS = [

  // 1. State Preparation
  {
    id: 'state-prep', name: 'State Preparation', qubits: 1, category: 'protocol',
    description:
      'Demonstrates preparation of all 6 cardinal Bloch sphere states from |0⟩. ' +
      'Each gate drives the qubit to a different axis: +Z (|0⟩), −Z (|1⟩), +X (|+⟩), −X (|−⟩), +Y (|+i⟩).',
    steps: [
      { type:'gate', qubit:0, gate:'H', gateSymbol:'H', label:'H₀',
        description:'Hadamard: rotates |0⟩ → |+⟩ = (|0⟩+|1⟩)/√2. Bloch vector moves from north pole to +X equator.' },
      { type:'gate', qubit:0, gate:'S', gateSymbol:'S', label:'S₀',
        description:'S gate (phase π/2): rotates Bloch vector 90° around Z-axis. |+⟩ → |+i⟩.' },
      { type:'gate', qubit:0, gate:'H', gateSymbol:'H', label:'H₀',
        description:'H again: encodes current state back from equator. Explores phase effect on final superposition.' },
      { type:'gate', qubit:0, gate:'Z', gateSymbol:'Z', label:'Z₀',
        description:'Pauli-Z: flips phase of |1⟩ amplitude. Rotates Bloch vector 180° around Z-axis.' },
      { type:'gate', qubit:0, gate:'X', gateSymbol:'X', label:'X₀',
        description:'Pauli-X (NOT): flips |0⟩↔|1⟩. Rotates Bloch vector 180° around X-axis.' },
      { type:'measure', qubit:0, gateSymbol:'M', label:'M₀',
        description:'Measurement: collapses superposition. Outcome |0⟩ or |1⟩ with computed probabilities.' },
    ],
  },

  // 2. Measurement
  {
    id: 'measurement', name: 'Measurement', qubits: 1, category: 'protocol',
    description:
      'Illustrates the measurement postulate. The H gate creates equal superposition, ' +
      'then measurement probabilistically collapses the state. Each run may yield a different result.',
    steps: [
      { type:'gate', qubit:0, gate:'H', gateSymbol:'H', label:'H₀',
        description:'H gate: creates |+⟩ = (|0⟩+|1⟩)/√2. Both outcomes equally probable (50%/50%).' },
      { type:'gate', qubit:0, gate:'T', gateSymbol:'T', label:'T₀',
        description:'T gate (π/8): adds phase e^{iπ/4} to |1⟩ without changing probabilities. The Bloch vector rotates on the equator.' },
      { type:'gate', qubit:0, gate:'H', gateSymbol:'H', label:'H₀',
        description:'Second H: interference now makes outcome |0⟩ more probable (cos²(π/8) ≈ 85%). Phase → probability!' },
      { type:'measure', qubit:0, gateSymbol:'M', label:'M₀',
        description:'Measurement: wavefunction collapses. Observe the Bloch vector snap to ±Z.' },
    ],
  },

  // 3. Bell State (Entanglement)
  {
    id: 'bell', name: 'Bell / Entanglement', qubits: 2, category: 'protocol',
    description:
      'Creates the maximally entangled Bell state |Φ+⟩ = (|00⟩+|11⟩)/√2. ' +
      'Measuring one qubit instantly determines the other — non-local correlation without FTL signaling.',
    steps: [
      { type:'gate', qubit:0, gate:'H', gateSymbol:'H', label:'H₀',
        description:'H on qubit 0: superposition on control. State: (|00⟩+|10⟩)/√2.' },
      { type:'cnot', control:0, target:1, gateSymbol:'⊕', label:'CNOT₀₁',
        description:'CNOT: entangles qubits. If control=|1⟩, flip target. Result: Bell state (|00⟩+|11⟩)/√2.' },
      { type:'barrier' },
      { type:'measure', qubit:0, gateSymbol:'M', label:'M₀',
        description:'Measure q0. Collapses both qubits simultaneously — entanglement at work.' },
      { type:'measure', qubit:1, gateSymbol:'M', label:'M₁',
        description:'Measure q1. Always matches q0 — perfect correlation.' },
    ],
  },

  // 4. Quantum Teleportation
  {
    id: 'teleportation', name: 'Teleportation', qubits: 3, category: 'protocol',
    description:
      'Teleports qubit 0\'s state to qubit 2 using an entangled pair (q1,q2) and 2 classical bits. ' +
      'No information travels faster than light — the classical channel is essential.',
    steps: [
      { type:'gate', qubit:0, gate:'H', gateSymbol:'H', label:'H₀',
        description:'Prepare message qubit q0 in |+⟩ state — this is the state to be teleported.' },
      { type:'gate', qubit:0, gate:'S', gateSymbol:'S', label:'S₀',
        description:'S gate on q0: set it to |+i⟩. We will confirm q2 arrives in this state.' },
      { type:'gate', qubit:1, gate:'H', gateSymbol:'H', label:'H₁',
        description:'Create Bell pair: H on q1. State of q1 becomes superposition.' },
      { type:'cnot', control:1, target:2, gateSymbol:'⊕', label:'CNOT₁₂',
        description:'CNOT₁₂: entangle q1 and q2. Bell pair (q1,q2) = (|00⟩+|11⟩)/√2 is now shared.' },
      { type:'barrier' },
      { type:'cnot', control:0, target:1, gateSymbol:'⊕', label:'CNOT₀₁',
        description:'Bell measurement step 1: CNOT with message q0 as control, q1 as target.' },
      { type:'gate', qubit:0, gate:'H', gateSymbol:'H', label:'H₀',
        description:'Bell measurement step 2: H on q0. Now measure q0 and q1 in Bell basis.' },
      { type:'barrier' },
      { type:'measure', qubit:0, gateSymbol:'M', label:'M₀',
        description:'Measure q0 → classical bit 0. This result will drive a correction on q2.' },
      { type:'measure', qubit:1, gateSymbol:'M', label:'M₁',
        description:'Measure q1 → classical bit 1. Together, these 2 bits encode corrections needed.' },
      { type:'barrier' },
      { type:'cnot', control:1, target:2, gateSymbol:'⊕', label:'Corr-X',
        description:'Correction: if M₁=1, apply X to q2 (classically controlled, simulated with CNOT).' },
      { type:'cz', control:0, target:2, gateSymbol:'CZ', label:'Corr-Z',
        description:'Correction: if M₀=1, apply Z to q2. After corrections, q2 holds the original state of q0!' },
    ],
  },

  // 5. Superdense Coding
  {
    id: 'superdense', name: 'Superdense Coding', qubits: 2, category: 'protocol',
    description:
      'Sends 2 classical bits using 1 qubit. Alice encodes 2 bits into her half of a Bell pair; ' +
      'Bob decodes by Bell measurement. Uses prior entanglement as a resource.',
    steps: [
      { type:'gate', qubit:0, gate:'H', gateSymbol:'H', label:'H₀',
        description:'Alice & Bob share entanglement: H on q0 to start Bell pair creation.' },
      { type:'cnot', control:0, target:1, gateSymbol:'⊕', label:'CNOT₀₁',
        description:'CNOT₀₁: complete Bell pair |Φ+⟩ = (|00⟩+|11⟩)/√2. Alice has q0, Bob has q1.' },
      { type:'barrier' },
      { type:'gate', qubit:0, gate:'Z', gateSymbol:'Z', label:'Z₀',
        description:'Alice encodes bit 1 (of "11"): Z gate shifts |Φ+⟩ → |Φ−⟩ = (|00⟩−|11⟩)/√2.' },
      { type:'gate', qubit:0, gate:'X', gateSymbol:'X', label:'X₀',
        description:'Alice encodes bit 2 (of "11"): X gate shifts |Φ−⟩ → |Ψ−⟩ = (|01⟩−|10⟩)/√2.' },
      { type:'barrier' },
      { type:'cnot', control:0, target:1, gateSymbol:'⊕', label:'Decode₁',
        description:'Bob decodes: CNOT undoes entanglement. First step of Bell measurement.' },
      { type:'gate', qubit:0, gate:'H', gateSymbol:'H', label:'Decode₂',
        description:'Bob decodes: H on q0. State separates into computational basis encoding the 2 sent bits.' },
      { type:'measure', qubit:0, gateSymbol:'M', label:'M₀',
        description:'Bob measures q0: recovers 1st classical bit.' },
      { type:'measure', qubit:1, gateSymbol:'M', label:'M₁',
        description:'Bob measures q1: recovers 2nd classical bit. Two bits sent via one qubit!' },
    ],
  },

  // 6. BB84 QKD
  {
    id: 'bb84', name: 'BB84 / QKD', qubits: 2, category: 'protocol',
    description:
      'BB84 Quantum Key Distribution: Alice sends qubits in random bases; Bob measures in random bases. ' +
      'Matching bases → shared secret key. Eavesdropping disturbs the state and is detectable.',
    steps: [
      { type:'gate', qubit:0, gate:'H', gateSymbol:'H', label:'Alice-H',
        description:'Alice: sends qubit in |+⟩ (X-basis, bit=0). She randomly chose the Hadamard basis.' },
      { type:'gate', qubit:1, gate:'X', gateSymbol:'X', label:'Alice-X',
        description:'Alice: encodes bit=1 on q1 (Z-basis). This represents a second channel qubit.' },
      { type:'barrier' },
      { type:'gate', qubit:0, gate:'H', gateSymbol:'H', label:'Bob-H',
        description:'Bob measures q0 in X-basis (applies H before measuring). Bases match → correct bit!' },
      { type:'measure', qubit:0, gateSymbol:'M', label:'M₀',
        description:'Bob measures q0. Since bases matched, he gets Alice\'s original bit reliably.' },
      { type:'measure', qubit:1, gateSymbol:'M', label:'M₁',
        description:'Bob measures q1 in Z-basis. Also matches → both bits form the shared key.' },
      { type:'barrier' },
      { type:'gate', qubit:0, gate:'H', gateSymbol:'H', label:'Eve?',
        description:'Simulated eavesdrop: Eve intercepts and re-measures in wrong basis. This disturbs the state and is detectable during sifting.' },
    ],
  },

  // 7. Quantum Error Correction (Bit-flip)
  {
    id: 'qec', name: 'Error Correction', qubits: 3, category: 'protocol',
    description:
      'Bit-flip (repetition) code: encodes logical |ψ⟩ as 3 physical qubits. ' +
      'An X error on any one qubit is detected by syndrome measurement and corrected without measuring the logical state.',
    steps: [
      { type:'gate', qubit:0, gate:'H', gateSymbol:'H', label:'Encode',
        description:'Prepare logical |ψ⟩ = |+⟩ on q0. This is the state we want to protect.' },
      { type:'cnot', control:0, target:1, gateSymbol:'⊕', label:'Copy₁',
        description:'Encode step 1: CNOT₀₁ spreads the logical state. |+⟩ starts to be duplicated.' },
      { type:'cnot', control:0, target:2, gateSymbol:'⊕', label:'Copy₂',
        description:'Encode step 2: CNOT₀₂ completes the encoding. All 3 qubits now redundantly hold the logical state.' },
      { type:'barrier' },
      { type:'gate', qubit:1, gate:'X', gateSymbol:'X', label:'Error!',
        description:'Simulated bit-flip error on q1. In real hardware this is an unintended X rotation.' },
      { type:'barrier' },
      { type:'cnot', control:0, target:1, gateSymbol:'⊕', label:'Syn₁',
        description:'Syndrome extraction 1: CNOT₀₁. Together with next CNOT, identifies which qubit flipped.' },
      { type:'cnot', control:0, target:2, gateSymbol:'⊕', label:'Syn₂',
        description:'Syndrome extraction 2: CNOT₀₂. The syndrome (parity checks) now locates the error.' },
      { type:'toffoli', c1:1, c2:2, target:0, gateSymbol:'Tof', label:'Correct',
        description:'Toffoli (CCNOT) correction: flips q0 only if q1 AND q2 agree the error was on q0. Corrects the identified error.' },
      { type:'measure', qubit:0, gateSymbol:'M', label:'M₀',
        description:'Measure logical qubit. Despite the error, the logical state is recovered!' },
    ],
  },
];

// ── ALGORITHMS ────────────────────────────────────────────
const ALGORITHMS = [

  // 1. Deutsch Algorithm
  {
    id: 'deutsch', name: "Deutsch's", qubits: 2, category: 'algorithm',
    description:
      "Deutsch's algorithm: determines if f:{0,1}→{0,1} is constant or balanced using ONE quantum query vs TWO classical. " +
      "Oracle = CNOT (balanced function f(x)=x). Result |1⟩ → balanced; |0⟩ → constant.",
    steps: [
      { type:'gate', qubit:1, gate:'X', gateSymbol:'X', label:'X₁',
        description:'Prepare ancilla q1 in |1⟩. Enables phase-kickback trick.' },
      { type:'gate', qubit:0, gate:'H', gateSymbol:'H', label:'H₀',
        description:'H on query qubit q0: superposition (|0⟩+|1⟩)/√2 ⊗ |1⟩.' },
      { type:'gate', qubit:1, gate:'H', gateSymbol:'H', label:'H₁',
        description:'H on ancilla q1: creates phase oracle state |−⟩ = (|0⟩−|1⟩)/√2.' },
      { type:'cnot', control:0, target:1, gateSymbol:'Uf', label:'Oracle',
        description:'Oracle U_f (CNOT): phase kickback encodes f(x). Balanced f flips phase of q0.' },
      { type:'gate', qubit:0, gate:'H', gateSymbol:'H', label:'H₀',
        description:'Final H: interference. Balanced → q0=|1⟩; Constant → q0=|0⟩.' },
      { type:'barrier' },
      { type:'measure', qubit:0, gateSymbol:'M', label:'M₀',
        description:'Measure q0. |1⟩ → balanced function. One query, certain answer!' },
    ],
  },

  // 2. Deutsch–Jozsa
  {
    id: 'deutsch-jozsa', name: 'Deutsch–Jozsa', qubits: 3, category: 'algorithm',
    description:
      'Generalization of Deutsch\'s algorithm to n-bit functions. Determines constant vs balanced with ONE query. ' +
      'Oracle here is balanced: f(x0,x1)=x0 XOR x1 (implemented with two CNOTs).',
    steps: [
      { type:'gate', qubit:2, gate:'X', gateSymbol:'X', label:'X₂',
        description:'Prepare ancilla q2 = |1⟩ for phase kickback.' },
      { type:'gate', qubit:0, gate:'H', gateSymbol:'H', label:'H₀',
        description:'H on q0: start Hadamard layer creating uniform superposition.' },
      { type:'gate', qubit:1, gate:'H', gateSymbol:'H', label:'H₁',
        description:'H on q1: all input strings equally weighted. State: (1/√4)Σ|xy⟩ ⊗ |1⟩.' },
      { type:'gate', qubit:2, gate:'H', gateSymbol:'H', label:'H₂',
        description:'H on ancilla q2: creates |−⟩. State now ready for phase oracle evaluation.' },
      { type:'barrier' },
      { type:'cnot', control:0, target:2, gateSymbol:'Uf₁', label:'Uf₁',
        description:'Oracle part 1: CNOT with q0 as control. Encodes contribution of x0 to f.' },
      { type:'cnot', control:1, target:2, gateSymbol:'Uf₂', label:'Uf₂',
        description:'Oracle part 2: CNOT with q1 as control. Encodes x1. Together: f(x)=x0 XOR x1 (balanced).' },
      { type:'barrier' },
      { type:'gate', qubit:0, gate:'H', gateSymbol:'H', label:'H₀',
        description:'Inverse Hadamard layer on q0: interference step.' },
      { type:'gate', qubit:1, gate:'H', gateSymbol:'H', label:'H₁',
        description:'Inverse H on q1. For balanced f, all amplitude goes to non-zero states.' },
      { type:'barrier' },
      { type:'measure', qubit:0, gateSymbol:'M', label:'M₀',
        description:'Measure q0. Non-zero → balanced function confirmed.' },
      { type:'measure', qubit:1, gateSymbol:'M', label:'M₁',
        description:'Measure q1. All qubits non-zero together → definitely balanced, in one query.' },
    ],
  },

  // 3. Grover's Search
  {
    id: 'grover', name: "Grover's Search", qubits: 2, category: 'algorithm',
    description:
      "Grover's algorithm: finds marked state |11⟩ in O(√N) queries. " +
      'For N=4 (2 qubits), one Grover iteration gives 100% success — quadratic speedup over classical O(N/2).',
    steps: [
      { type:'gate', qubit:0, gate:'H', gateSymbol:'H', label:'H₀',
        description:'Initialize: H on q0. Uniform superposition begins.' },
      { type:'gate', qubit:1, gate:'H', gateSymbol:'H', label:'H₁',
        description:'H on q1. State: (|00⟩+|01⟩+|10⟩+|11⟩)/2 — all 4 states equally likely.' },
      { type:'barrier' },
      { type:'cz', control:0, target:1, gateSymbol:'CZ', label:'Oracle',
        description:'Oracle: CZ marks target |11⟩ with phase −1. |11⟩ → −|11⟩.' },
      { type:'barrier' },
      { type:'gate', qubit:0, gate:'H', gateSymbol:'H', label:'H₀',
        description:'Diffusion: H both qubits (step 1).' },
      { type:'gate', qubit:1, gate:'H', gateSymbol:'H', label:'H₁',
        description:'Diffusion: H on q1 (step 1 cont.).' },
      { type:'gate', qubit:0, gate:'X', gateSymbol:'X', label:'X₀',
        description:'Diffusion: X on q0 to align for reflection.' },
      { type:'gate', qubit:1, gate:'X', gateSymbol:'X', label:'X₁',
        description:'Diffusion: X on q1.' },
      { type:'cz', control:0, target:1, gateSymbol:'CZ', label:'D-flip',
        description:'Diffusion phase flip: reflects amplitude about the mean.' },
      { type:'gate', qubit:0, gate:'X', gateSymbol:'X', label:'X₀',
        description:'Undo X on q0.' },
      { type:'gate', qubit:1, gate:'X', gateSymbol:'X', label:'X₁',
        description:'Undo X on q1.' },
      { type:'gate', qubit:0, gate:'H', gateSymbol:'H', label:'H₀',
        description:'Final H on q0: amplitude amplification complete.' },
      { type:'gate', qubit:1, gate:'H', gateSymbol:'H', label:'H₁',
        description:'Final H on q1. P(|11⟩) = 100%!' },
      { type:'barrier' },
      { type:'measure', qubit:0, gateSymbol:'M', label:'M₀',
        description:'Measure q0 → |1⟩ with certainty.' },
      { type:'measure', qubit:1, gateSymbol:'M', label:'M₁',
        description:'Measure q1 → |1⟩. Target state |11⟩ found!' },
    ],
  },

  // 4. Bernstein–Vazirani
  {
    id: 'bv', name: 'Bernstein–Vazirani', qubits: 3, category: 'algorithm',
    description:
      'Finds hidden bit string s in one query. For s="11", the oracle flips ancilla when f(x)=s·x. ' +
      'Classically requires n queries; quantum requires exactly 1.',
    steps: [
      { type:'gate', qubit:2, gate:'X', gateSymbol:'X', label:'X₂',
        description:'Prepare ancilla q2=|1⟩ for phase oracle.' },
      { type:'gate', qubit:0, gate:'H', gateSymbol:'H', label:'H₀',
        description:'H on q0: start uniform superposition.' },
      { type:'gate', qubit:1, gate:'H', gateSymbol:'H', label:'H₁',
        description:'H on q1: all input strings equally weighted.' },
      { type:'gate', qubit:2, gate:'H', gateSymbol:'H', label:'H₂',
        description:'H on ancilla: creates |−⟩ for phase kickback.' },
      { type:'barrier' },
      { type:'cnot', control:0, target:2, gateSymbol:'Uf₁', label:'Uf₁',
        description:'Oracle: CNOT₀₂. Encodes s₀=1 (first bit of secret s="11").' },
      { type:'cnot', control:1, target:2, gateSymbol:'Uf₂', label:'Uf₂',
        description:'Oracle: CNOT₁₂. Encodes s₁=1 (second bit). Full inner product f(x)=s·x applied.' },
      { type:'barrier' },
      { type:'gate', qubit:0, gate:'H', gateSymbol:'H', label:'H₀',
        description:'Inverse H on q0: extracts bit 0 of secret string.' },
      { type:'gate', qubit:1, gate:'H', gateSymbol:'H', label:'H₁',
        description:'Inverse H on q1: extracts bit 1 of secret string.' },
      { type:'barrier' },
      { type:'measure', qubit:0, gateSymbol:'M', label:'M₀',
        description:'Measure q0 → s₀=1. Secret string bit recovered!' },
      { type:'measure', qubit:1, gateSymbol:'M', label:'M₁',
        description:'Measure q1 → s₁=1. Full secret s="11" found in ONE query.' },
    ],
  },

  // 5. QFT
  {
    id: 'qft', name: 'QFT (2-qubit)', qubits: 2, category: 'algorithm',
    description:
      '2-qubit Quantum Fourier Transform. Transforms computational basis → Fourier basis. ' +
      'Exponentially faster than classical FFT for quantum encodings. Core of Shor\'s algorithm.',
    steps: [
      { type:'gate', qubit:0, gate:'H', gateSymbol:'H', label:'H₀',
        description:'H on MSB (q0): creates Fourier superposition for the high-frequency register.' },
      { type:'cphase', control:1, target:0, theta:Math.PI/2, gateSymbol:'R₂', label:'R₂',
        description:'Controlled-R₂ (phase π/2): if q1=|1⟩, apply phase e^{iπ/2}=i to q0. Encodes fractional binary phase 0.q₁q₀.' },
      { type:'gate', qubit:1, gate:'H', gateSymbol:'H', label:'H₁',
        description:'H on q1: applies QFT on lower qubit. Both qubits now carry Fourier components.' },
      { type:'swap', a:0, b:1, gateSymbol:'✕', label:'SWAP',
        description:'SWAP: corrects bit-reversed output ordering of natural QFT circuit.' },
      { type:'barrier' },
      { type:'measure', qubit:0, gateSymbol:'M', label:'M₀',
        description:'Measure in Fourier basis. Result encodes DFT frequency component.' },
      { type:'measure', qubit:1, gateSymbol:'M', label:'M₁',
        description:'Measure q1. Joint result gives the frequency-domain representation.' },
    ],
  },

  // 6. Phase Estimation
  {
    id: 'phase-est', name: 'Phase Estimation', qubits: 3, category: 'algorithm',
    description:
      'Quantum Phase Estimation (QPE): estimates eigenphase φ of unitary U such that U|u⟩=e^{2πiφ}|u⟩. ' +
      'Here we estimate φ=1/4 (T-gate eigenvalue). The register qubits accumulate phase; inverse QFT decodes it.',
    steps: [
      { type:'gate', qubit:2, gate:'X', gateSymbol:'X', label:'|u⟩',
        description:'Prepare eigenstate |u⟩=|1⟩ of T gate in q2. T|1⟩ = e^{iπ/4}|1⟩.' },
      { type:'gate', qubit:0, gate:'H', gateSymbol:'H', label:'H₀',
        description:'H on phase register q0: creates superposition for phase accumulation.' },
      { type:'gate', qubit:1, gate:'H', gateSymbol:'H', label:'H₁',
        description:'H on phase register q1: second register qubit in superposition.' },
      { type:'barrier' },
      { type:'cphase', control:0, target:2, theta:Math.PI/4, gateSymbol:'cT', label:'c-T¹',
        description:'Controlled-T on q2 with q0 as control: accumulates 1 unit of phase φ=π/4.' },
      { type:'cphase', control:1, target:2, theta:Math.PI/2, gateSymbol:'cT²', label:'c-T²',
        description:'Controlled-T² on q2 with q1 as control: accumulates 2 units of phase (2φ).' },
      { type:'barrier' },
      { type:'gate', qubit:0, gate:'H', gateSymbol:'H', label:'QFT†₀',
        description:'Inverse QFT step: H on q0 begins decoding accumulated phases.' },
      { type:'cphase', control:0, target:1, theta:-Math.PI/2, gateSymbol:'R₂†', label:'R₂†',
        description:'Inverse controlled rotation: part of QFT† that disentangles phase register.' },
      { type:'gate', qubit:1, gate:'H', gateSymbol:'H', label:'QFT†₁',
        description:'H on q1: completes inverse QFT. Phase register now encodes binary estimate of φ.' },
      { type:'barrier' },
      { type:'measure', qubit:0, gateSymbol:'M', label:'M₀',
        description:'Measure q0: gives most significant bit of φ estimate.' },
      { type:'measure', qubit:1, gateSymbol:'M', label:'M₁',
        description:'Measure q1: least significant bit. Together they encode φ = 0.01 (binary) = 1/4.' },
    ],
  },

  // 7. Shor's (Period Finding core)
  {
    id: 'shor', name: "Shor's (Period)", qubits: 3, category: 'algorithm',
    description:
      'Core of Shor\'s algorithm: quantum period finding. Uses QFT to find the period of f(x)=a^x mod N. ' +
      'Here we simulate the 2-qubit register with the period-encoding unitary. Factor N=15 with a=7.',
    steps: [
      { type:'gate', qubit:0, gate:'H', gateSymbol:'H', label:'H₀',
        description:'H on q0: create superposition in period-finding register.' },
      { type:'gate', qubit:1, gate:'H', gateSymbol:'H', label:'H₁',
        description:'H on q1: full equal superposition over all x values.' },
      { type:'gate', qubit:2, gate:'X', gateSymbol:'X', label:'|1⟩',
        description:'Initialize work register to |1⟩ = a^0 mod N = 1 for the modular exponentiation.' },
      { type:'barrier' },
      { type:'cnot', control:0, target:2, gateSymbol:'U_f', label:'Mod-exp₁',
        description:'Modular exponentiation: controlled-U₁ applies 7^(2^0) mod 15. Entangles register with period structure.' },
      { type:'cz', control:1, target:2, gateSymbol:'U_f²', label:'Mod-exp₂',
        description:'Controlled-U₂ applies 7^(2^1) mod 15. Period r=4 structure now encoded in superposition.' },
      { type:'barrier' },
      { type:'gate', qubit:0, gate:'H', gateSymbol:'H', label:'QFT₀',
        description:'QFT step 1: H on q0. Begins Fourier transform of period-encoded superposition.' },
      { type:'cphase', control:1, target:0, theta:Math.PI/2, gateSymbol:'R₂', label:'R₂',
        description:'QFT step 2: controlled phase rotation encodes Fourier frequency components.' },
      { type:'gate', qubit:1, gate:'H', gateSymbol:'H', label:'QFT₁',
        description:'QFT step 3: H on q1. QFT complete — peaks appear at multiples of N/r.' },
      { type:'swap', a:0, b:1, gateSymbol:'✕', label:'Reverse',
        description:'Bit-reversal SWAP: corrects QFT output ordering.' },
      { type:'barrier' },
      { type:'measure', qubit:0, gateSymbol:'M', label:'M₀',
        description:'Measure q0: yields frequency k where k/N ≈ j/r. From this, compute r by continued fractions.' },
      { type:'measure', qubit:1, gateSymbol:'M', label:'M₁',
        description:'Measure q1: second frequency bit. Period r extracted → GCD(a^{r/2}±1, N) reveals prime factors!' },
    ],
  },
];
