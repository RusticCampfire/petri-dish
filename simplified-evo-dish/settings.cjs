"use strict";

const defaults = require("./defaults.json");
const {scCyclePulse} = require("./numerics.cjs");
const geneticKeys = Object.keys(defaults.scCycle.search);

function record(value, label) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError(label + " must be an object.");
  }
  return value;
}

function allowKeys(values, keys, label) {
  for (const key of Object.keys(record(values, label))) {
    if (!keys.includes(key)) throw new TypeError("Unknown " + label + " setting: " + key);
  }
}

function overlay(base, changes, label) {
  allowKeys(changes, Object.keys(base), label);
  for (const [key, value] of Object.entries(changes)) {
    if (typeof value !== typeof base[key] || (typeof value === "number" && !Number.isFinite(value))) {
      throw new TypeError(label + "." + key + " has an invalid value.");
    }
  }
  return {...base, ...changes};
}

function fraction(value) {
  return value >= 0 && value <= 1;
}

function count(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function checkGenetics(values) {
  if (!fraction(values.mutationRate) || values.mutationWidth < 0 ||
      values.mutationSharpness <= 0 || values.mutationTail <= 1) {
    throw new RangeError("Mutation requires a probability, width ≥ 0, sharpness > 0 and tail exponent > 1.");
  }
  const firstShape = 1 / values.mutationSharpness;
  const secondShape = (values.mutationTail - 1) / values.mutationSharpness;
  if (!Number.isFinite(firstShape) || !Number.isFinite(secondShape) || secondShape <= 0) {
    throw new RangeError("The mutation shape exceeds the numerical range.");
  }
}

function cycleSettings(changes) {
  const {search = {}, consolidation = {}, ...timing} = record(changes, "scCycle");
  const {search: baseSearch, consolidation: baseConsolidation, ...baseTiming} = defaults.scCycle;
  let schedule;
  if (Object.hasOwn(timing, "searchLength") || Object.hasOwn(timing, "transitionLength")) {
    schedule = overlay({enabled: true, period: baseTiming.period, searchLength: 0, transitionLength: 0}, timing, "scCycle");
    if (!count(schedule.searchLength) || !count(schedule.transitionLength) ||
        schedule.searchLength > schedule.period - schedule.transitionLength) {
      throw new RangeError("SC Cycle lengths must be whole ticks that fit within the period.");
    }
    if (schedule.searchLength === 0) schedule.enabled = false;
  } else {
    schedule = overlay(baseTiming, timing, "scCycle");
    if (!fraction(schedule.searchProportion) || !fraction(schedule.transitionProportion)) {
      throw new RangeError("SC Cycle proportions must lie between 0 and 1.");
    }
  }
  if (!count(schedule.period) || schedule.period === 0) throw new RangeError("SC Cycle period must be a positive whole number.");
  schedule.search = overlay(baseSearch, search, "scCycle.search");
  schedule.consolidation = overlay(baseConsolidation, consolidation, "scCycle.consolidation");
  checkGenetics(schedule.search);
  checkGenetics(schedule.consolidation);
  return schedule;
}

function pick(source, keys) {
  return Object.fromEntries(keys.filter(key => Object.hasOwn(source, key)).map(key => [key, source[key]]));
}

// A v0.5 Evoset stores some settings for activities absent from this engine.
function projectEvoset(preset) {
  if (preset.version !== 1) throw new Error("Unsupported Evoset version.");
  const {setup, params, scCycle} = record(preset.settings, "Evoset settings");
  const projected = {
    setup: pick(record(setup, "Evoset setup"), Object.keys(defaults.setup)),
    params: pick(record(params, "Evoset parameters"), Object.keys(defaults.params)),
  };
  if (scCycle !== undefined) {
    const cycle = record(scCycle, "Evoset SC Cycle");
    projected.scCycle = pick(cycle, ["enabled", "period", "searchLength", "transitionLength", "searchProportion", "transitionProportion"]);
    for (const phase of ["search", "consolidation"]) {
      if (Object.hasOwn(cycle, phase)) projected.scCycle[phase] = pick(record(cycle[phase], phase), geneticKeys);
    }
    // Tick-length Evosets also use their consolidation endpoint as the ordinary mutation settings.
    if (Object.hasOwn(cycle, "searchLength")) Object.assign(projected.params, projected.scCycle.consolidation);
  }
  return projected;
}

function settingsFor(input = {}) {
  const source = record(input, "settings").format === "petri-dish-preset" ? projectEvoset(input) : input;
  allowKeys(source, ["setup", "params", "scCycle"], "model");
  const setup = overlay(defaults.setup, source.setup === undefined ? {} : source.setup, "setup");
  const params = overlay(defaults.params, source.params === undefined ? {} : source.params, "params");
  const scCycle = cycleSettings(source.scCycle === undefined ? {} : source.scCycle);
  if (!count(setup.radius) || setup.radius > 30 || !count(setup.founders) ||
      setup.founders > 1 + 3 * setup.radius * (setup.radius + 1)) {
    throw new RangeError("Use a whole radius from 0 to 30 and at most one founder per starting hex.");
  }
  if (setup.initialMass * 0.01 <= 0 || setup.initialEnergy < 0 || setup.initialFood < 0 ||
      setup.weightRange < 0 || setup.biasLow > setup.biasHigh) {
    throw new RangeError("Invalid founder mass, resources or gene ranges.");
  }
  if (Object.values(params).some(value => typeof value === "number" && value < 0) || params.energyPerFood <= 0) {
    throw new RangeError("Physical parameters must be nonnegative and energyPerFood must be positive.");
  }
  for (const key of ["failedAttemptFraction", "growthProbability", "mixingProbability", "growthFraction", "divisionLoss", "suddenDeath"]) {
    if (!fraction(params[key])) throw new RangeError(key + " must lie between 0 and 1.");
  }
  if (params.offspringShare <= 0 || params.offspringShare >= 1) throw new RangeError("offspringShare must lie strictly between 0 and 1.");
  if (params.foodMean > 0 && params.foodSD > 0 && (params.foodMean / params.foodSD) ** 2 === 0) {
    throw new RangeError("The food income shape is too small to represent.");
  }
  checkGenetics(params);
  return {setup, params, scCycle};
}

function inheritanceAt(settings, tick) {
  const cycle = settings.scCycle;
  if (!cycle.enabled) return {phase: "constant", parameters: settings.params};
  const {phase, consolidationWeight} = scCyclePulse(cycle, tick - 1);
  if (consolidationWeight === 0) return {phase, parameters: cycle.search};
  if (consolidationWeight === 1) return {phase, parameters: cycle.consolidation};
  const parameters = {};
  for (const key of geneticKeys) {
    parameters[key] = cycle.search[key] + (cycle.consolidation[key] - cycle.search[key]) * consolidationWeight;
  }
  return {phase, parameters};
}

module.exports = {settingsFor, inheritanceAt};
