"use strict";

const {createHash, randomBytes} = require("node:crypto");
const {Random, foodIncome, mutateValue, chooseActivity, circumference, fits, makeGrid} = require("./numerics.cjs");
const {settingsFor, inheritanceAt} = require("./settings.cjs");

const VERSION = "0.1.5";

function counters() {
  return {
    reproductionAttempts: 0, births: 0, growthAttempts: 0, growths: 0,
    suddenDeaths: 0, persistenceDeaths: 0, moves: 0, mutations: 0,
    foodProduced: 0, foodConsumed: 0, foodRecycled: 0,
    searchReplications: 0, consolidationReplications: 0, searchMutations: 0, consolidationMutations: 0,
  };
}

function draw(probability, random) {
  return probability === 1 || (probability > 0 && random.unit() < probability);
}

function logit(b, wE, energy) {
  const product = wE * energy;
  return Number.isFinite(product) ? b + product : (wE + b / energy) * energy;
}

function feed(cell, params) {
  if (!cell.feeders.length || cell.food === 0) return 0;
  let totalDemand = 0;
  let eligibleSurface = 0;
  let smallestRatio = Infinity;
  for (const entity of cell.feeders) {
    const space = Math.max(0, params.energyCapacity * entity.mass - entity.energy);
    entity.demand = Math.min(params.intake * entity.surface, space / params.energyPerFood);
    totalDemand += entity.demand;
    if (entity.demand > 0) {
      const ratio = entity.demand / entity.surface;
      smallestRatio = Math.min(smallestRatio, ratio);
      eligibleSurface += entity.surface;
    }
  }
  const target = Math.min(cell.food, totalDemand);
  if (target === 0) return 0;
  let lambda = Infinity;
  if (target < totalDemand) {
    // In a scarce hex solve sum(min(demand_i, lambda * surface_i)) = target.
    lambda = target / eligibleSurface;
    if (lambda > smallestRatio) {
      // Remove saturated demands and distribute the remaining food over the remaining surface.
      while (true) {
        let capped = 0;
        let remainingSurface = 0;
        for (const entity of cell.feeders) {
          if (entity.demand === 0) continue;
          if (entity.demand <= lambda * entity.surface) capped += entity.demand;
          else remainingSurface += entity.surface;
        }
        if (remainingSurface === 0) break;
        const next = (target - capped) / remainingSurface;
        if (next <= lambda) break;
        lambda = next;
      }
    }
  }
  let eaten = 0;
  for (const entity of cell.feeders) {
    const amount = Math.min(entity.demand, lambda * entity.surface);
    entity.energy += amount * params.energyPerFood;
    eaten += amount;
  }
  cell.food = Math.max(0, cell.food - eaten);
  return eaten;
}

function failedAttempt(entity, fullCost, fraction) {
  if (fraction > 0) entity.energy -= Math.min(entity.energy, fullCost * fraction);
}

function inherit(genes, mutation, random, stats) {
  function copy(value) {
    if (mutation.mutationWidth === 0 || !draw(mutation.mutationRate, random)) return value;
    const result = mutateValue(value, mutation, random);
    if (result !== value) stats.mutations++;
    return result;
  }
  return {b: copy(genes.b), wE: copy(genes.wE)};
}

function grow(entity, params) {
  const gain = entity.mass * params.growthFraction;
  const mass = entity.mass + gain;
  const cost = gain * params.foodPerMass * params.energyPerFood * (1 + params.growthSpread);
  if (mass === entity.mass || entity.energy < cost) {
    failedAttempt(entity, cost, params.failedAttemptFraction);
    return false;
  }
  if (!Number.isFinite(mass)) throw new RangeError("Body mass exceeds the numerical range.");
  entity.mass = mass;
  entity.surface = circumference(mass);
  entity.energy -= cost;
  return true;
}

class Simulation {
  constructor({settings = {}, seed = randomBytes(16).toString("hex")} = {}) {
    this.settings = settingsFor(settings);
    if (typeof seed !== "string" && !Number.isSafeInteger(seed)) throw new TypeError("Use a text or integer seed.");
    this.seed = String(seed);
    const digest = createHash("sha256").update(this.seed, "utf8").digest();
    const words = Array.from({length: 8}, (_, i) => digest.readUInt32LE(4 * i));
    this.globalSeed = words.slice(0, 4);
    this.tickSalt = new Uint32Array(4);
    this.random = new Random();
    this.random.reseed(this.globalSeed, this.tickSalt);
    this.saltStream = new Random();
    this.saltStream.reseed(words.slice(4), this.tickSalt);
    const setup = this.settings.setup;
    this.tick = 0;
    this.nextId = 1;
    this.minMass = setup.initialMass * 0.01;
    this.cells = makeGrid(setup.radius, setup.initialFood);
    this.entities = [];
    this.makeFounders();
  }

  entity(cell, mass, energy, genes, parent) {
    return {
      id: this.nextId++, parentId: parent?.id ?? null, generation: parent ? parent.generation + 1 : 0,
      cell, mass, surface: circumference(mass), energy, genes, demand: 0,
    };
  }

  makeFounders() {
    const {setup, params} = this.settings;
    const places = this.cells.map((_, i) => i);
    const energy = Math.min(setup.initialEnergy, setup.initialMass * params.energyCapacity);
    for (let i = 0; i < setup.founders; i++) {
      const other = i + Math.floor(this.random.unit() * (places.length - i));
      [places[i], places[other]] = [places[other], places[i]];
      const u = this.random.unit();
      const span = setup.biasHigh - setup.biasLow;
      const weightDraw = 2 * this.random.unit() - 1;
      const genes = {
        b: Number.isFinite(span) ? setup.biasLow + u * span : (1 - u) * setup.biasLow + u * setup.biasHigh,
        wE: setup.weightRange === 0 ? 0 : weightDraw * setup.weightRange,
      };
      this.entities.push(this.entity(places[i], setup.initialMass, energy, genes));
    }
  }

  divide(entity, mutation, stats) {
    const params = this.settings.params;
    const lost = entity.mass * params.divisionLoss;
    const remainingMass = entity.mass - lost;
    const remainingEnergy = entity.energy - params.reproductionCost;
    const childMass = remainingMass * params.offspringShare;
    const parentMass = remainingMass - childMass;
    const childEnergy = remainingEnergy * params.offspringShare;
    const parentEnergy = remainingEnergy - childEnergy;
    if (remainingEnergy < 0 || childMass < this.minMass || parentMass < this.minMass ||
        !fits(childEnergy, childMass * params.energyCapacity) || !fits(parentEnergy, parentMass * params.energyCapacity)) {
      failedAttempt(entity, params.reproductionCost, params.failedAttemptFraction);
      return null;
    }

    let regime;
    if (this.settings.scCycle.mode === "stochastic") {
      const cycle = this.settings.scCycle;
      regime = draw(cycle.searchProbability, this.random) ? "search" : "consolidation";
      mutation = cycle[regime];
      stats[regime + "Replications"]++;
    }
    const before = stats.mutations;
    const original = entity.genes;
    const childGenes = inherit(original, mutation, this.random, stats);
    if (params.mutateParent) entity.genes = inherit(original, mutation, this.random, stats);
    if (regime) stats[regime + "Mutations"] += stats.mutations - before;
    entity.mass = parentMass;
    entity.surface = circumference(parentMass);
    entity.energy = parentEnergy;
    this.cells[entity.cell].released += lost;
    return this.entity(entity.cell, childMass, childEnergy, childGenes, entity);
  }

  step() {
    this.tick++;
    // The salt stream advances once per tick independently of the number of draws within a tick.
    for (let i = 0; i < this.tickSalt.length; i++) this.tickSalt[i] = this.saltStream.word();
    this.random.reseed(this.globalSeed, this.tickSalt);
    const {params} = this.settings;
    const {phase, parameters: mutation} = inheritanceAt(this.settings, this.tick);
    const stats = counters();

    // 1. Sudden death.
    const survivors = [];
    for (const entity of this.entities) {
      if (draw(params.suddenDeath, this.random)) {
        stats.suddenDeaths++;
        this.cells[entity.cell].released += entity.mass;
      } else {
        survivors.push(entity);
      }
    }

    // 2. Mixing. A surviving entity can move once before any food arrives.
    for (const entity of survivors) {
      const neighbors = this.cells[entity.cell].neighbors;
      if (neighbors.length && draw(params.mixingProbability, this.random)) {
        entity.cell = neighbors[Math.floor(this.random.unit() * neighbors.length)];
        stats.moves++;
      }
      this.cells[entity.cell].feeders.push(entity);
    }

    // 3. Food income. 4. Simultaneous feeding.
    for (const cell of this.cells) {
      const income = foodIncome(params.foodMean, params.foodSD, this.random);
      cell.food += income;
      stats.foodProduced += income;
      if (!Number.isFinite(cell.food)) throw new RangeError("Food stock exceeds the numerical range.");
    }
    for (const cell of this.cells) {
      stats.foodConsumed += feed(cell, params);
      cell.feeders.length = 0;
    }

    // 5. Persistence. Every adult maintains exactly one energy connection.
    const adults = [];
    for (const entity of survivors) {
      const cost = params.persistence * entity.mass + params.connectionCost;
      if (entity.energy < cost) {
        this.cells[entity.cell].released += entity.mass;
        stats.persistenceDeaths++;
      } else {
        entity.energy -= cost;
        adults.push(entity);
      }
    }

    // 6. Reproduction from current raw energy.
    const newborns = [];
    const growthCandidates = [];
    for (const entity of adults) {
      const z = logit(entity.genes.b, entity.genes.wE, entity.energy);
      if (chooseActivity(z, this.random)) {
        stats.reproductionAttempts++;
        const child = this.divide(entity, mutation, stats);
        if (child) {
          newborns.push(child);
          stats.births++;
          continue;
        }
      }
      growthCandidates.push(entity);
    }

    // 7. A failed or unselected reproduction leaves the adult eligible for growth.
    for (const entity of growthCandidates) {
      if (draw(params.growthProbability, this.random)) {
        stats.growthAttempts++;
        if (grow(entity, params)) stats.growths++;
      }
    }

    // 8. Newborns and recycled mass enter after all actions.
    for (const child of newborns) adults.push(child);
    this.entities = adults;
    for (const cell of this.cells) {
      const food = cell.released * params.foodPerMass;
      cell.food += food;
      if (!Number.isFinite(cell.food)) throw new RangeError("Recycled food exceeds the numerical range.");
      stats.foodRecycled += food;
      cell.released = 0;
    }
    return {tick: this.tick, population: adults.length, phase, ...stats};
  }

  populationSummary() {
    const population = this.entities.length;
    if (population === 0) return {population, meanMass: null, meanEnergy: null, meanBias: null, meanEnergyWeight: null};
    let meanMass = 0, meanEnergy = 0, meanBias = 0, meanEnergyWeight = 0;
    for (const entity of this.entities) {
      meanMass += entity.mass / population;
      meanEnergy += entity.energy / population;
      meanBias += entity.genes.b / population;
      meanEnergyWeight += entity.genes.wE / population;
    }
    return {population, meanMass, meanEnergy, meanBias, meanEnergyWeight};
  }
}

module.exports = {Simulation, VERSION, counters};
