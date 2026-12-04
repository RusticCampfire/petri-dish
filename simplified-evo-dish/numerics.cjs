"use strict";

// Numerical kernels and hex geometry from RusticCampfire/petri-dish v0.5 (a9b648b).
const DIRECTIONS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
const UINT32 = 4294967296;

function avalanche(value) {
  value = Math.imul(value ^ (value >>> 16), 0x7feb352d);
  value = Math.imul(value ^ (value >>> 15), 0x846ca68b);
  return (value ^ (value >>> 16)) >>> 0;
}

class Random {
  constructor() {
    this.state = new Uint32Array(4);
  }

  reseed(globalSeed, salt) {
    for (let i = 0; i < 4; i++) {
      this.state[i] = avalanche((globalSeed[i] + salt[i] + Math.imul(i + 1, 0x9e3779b9)) >>> 0);
    }
    if (this.state.every(value => value === 0)) this.state[0] = 1;
  }

  word() {
    const s = this.state;
    const rotated = Math.imul(s[1], 5);
    const result = Math.imul((rotated << 7) | (rotated >>> 25), 9);
    const shift = s[1] << 9;
    s[2] ^= s[0];
    s[3] ^= s[1];
    s[1] ^= s[2];
    s[0] ^= s[3];
    s[2] ^= shift;
    s[3] = (s[3] << 11) | (s[3] >>> 21);
    return result >>> 0;
  }

  unit() {
    return ((this.word() >>> 5) * 67108864 + (this.word() >>> 6)) / 9007199254740992;
  }

  logUniform() {
    // Leading zero words let very small probabilities remain sampleable.
    let zeroWords = 0;
    let high = this.word();
    while (high === 0) {
      zeroWords++;
      high = this.word();
    }
    return Math.log((high + this.word() / UINT32) / UINT32) - zeroWords * 32 * Math.LN2;
  }
}

function logGamma(shape, random) {
  if (shape < 1) return logGamma(shape + 1, random) + random.logUniform() / shape;
  const d = shape - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  while (true) {
    const z = Math.sqrt(-2 * random.logUniform()) * Math.cos(2 * Math.PI * random.unit());
    const next = 1 + c * z;
    if (next <= 0) continue;
    const logV = 3 * Math.log(next);
    const u = random.unit();
    if (u < 1 - 0.0331 * z ** 4 || Math.log(u) < 0.5 * z * z + d * (logV - Math.expm1(logV))) {
      return Math.log(d) + logV;
    }
  }
}

function foodIncome(mean, deviation, random) {
  if (mean === 0 || deviation === 0) return mean;
  const shape = (mean / deviation) ** 2;
  if (shape === Infinity) return mean;
  const scale = mean / shape;
  const logScale = scale > 0 && Number.isFinite(scale) ? Math.log(scale) : Math.log(mean) - Math.log(shape);
  return Math.exp(logGamma(shape, random) + logScale);
}

function mutateValue(value, params, random) {
  if (value === 0) return 0;
  const k = params.mutationSharpness;
  const a = 1 / k;
  const b = (params.mutationTail - 1) / k;
  while (true) {
    // A ratio of independent gamma variates gives the specified beta-prime transform.
    const logMagnitude = Math.log(params.mutationWidth) + (logGamma(a, random) - logGamma(b, random)) / k;
    const sign = random.unit() < 0.5 ? -1 : 1;
    const candidate = logMagnitude < 700
      ? value * (1 + sign * Math.exp(logMagnitude))
      : sign * Math.sign(value) * Math.exp(Math.log(Math.abs(value)) + logMagnitude);
    if (Number.isFinite(candidate)) return candidate;
  }
}

function chooseActivity(logit, random, rareOdds = Math.exp(-Math.abs(logit))) {
  const logRare = -Math.abs(logit) - Math.log1p(rareOdds);
  const rare = random.logUniform() < logRare;
  return logit < 0 ? rare : !rare;
}

function circumference(mass) {
  return 2 * Math.sqrt(Math.PI) * Math.sqrt(mass);
}

function fits(amount, capacity) {
  return Number.isFinite(amount) && (amount <= capacity || amount - capacity <= 4 * Number.EPSILON * amount);
}

function makeGrid(radius, food) {
  const cells = [];
  const lookup = new Map();
  for (let r = -radius; r <= radius; r++) {
    for (let q = Math.max(-radius, -r - radius); q <= Math.min(radius, -r + radius); q++) {
      lookup.set(q + "," + r, cells.length);
      cells.push({q, r, food, released: 0, feeders: [], neighbors: []});
    }
  }
  for (const cell of cells) {
    for (const [dq, dr] of DIRECTIONS) {
      const neighbor = lookup.get((cell.q + dq) + "," + (cell.r + dr));
      if (neighbor !== undefined) cell.neighbors.push(neighbor);
    }
  }
  return cells;
}

function scCycleTiming({period, searchLength, transitionLength, searchProportion, transitionProportion}) {
  if (searchLength !== undefined) {
    const transition = searchLength > 0 ? transitionLength / 2 : 0;
    return {search: searchLength, transition, consolidation: period - searchLength - 2 * transition};
  }
  const transition = period * transitionProportion / 2;
  const stable = period - 2 * transition;
  const search = stable * searchProportion;
  return {search, transition, consolidation: stable - search};
}

function smoothstep(progress) {
  return progress * progress * (3 - 2 * progress);
}

function scCyclePulse(settings, elapsed) {
  const {search, transition} = scCycleTiming(settings);
  const offset = elapsed % settings.period;
  const consolidationStart = search + transition;
  const returnStart = settings.period - transition;
  if (offset < search) return {phase: "search", consolidationWeight: 0};
  if (offset < consolidationStart) {
    return {phase: "to-consolidation", consolidationWeight: smoothstep((offset - search) / transition)};
  }
  if (offset < returnStart) return {phase: "consolidation", consolidationWeight: 1};
  return {phase: "to-search", consolidationWeight: 1 - smoothstep((offset - returnStart) / transition)};
}

module.exports = {Random, foodIncome, mutateValue, chooseActivity, circumference, fits, makeGrid, scCyclePulse};
