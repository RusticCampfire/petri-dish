"use strict";
const defaults = require("./defaults.json");
function record(value, label) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new TypeError(label + " must be an object.");
  return value;
}
function keys(value, allowed, label) {
  for (const key of Object.keys(record(value, label))) if (!allowed.includes(key)) throw new TypeError("Unknown " + label + " setting: " + key);
}
function overlay(base, changes, label) {
  keys(changes, Object.keys(base), label);
  for (const [key, value] of Object.entries(changes)) {
    if (typeof value !== typeof base[key] || (typeof value === "number" && !Number.isFinite(value))) throw new TypeError(label + "." + key + " has an invalid value.");
  }
  return {...base, ...changes};
}
function fraction(x) { return x >= 0 && x <= 1; }
function count(x) { return Number.isSafeInteger(x) && x >= 0; }
function settingsFor(input = {}) {
  record(input, "settings");
  let source = input;
  if (Object.hasOwn(input, "format")) {
    keys(input, ["format", "version", "name", "settings"], "preset");
    if (input.format !== "simplified-evo-dish-preset" || input.version !== 3 || typeof input.name !== "string" || !input.name.trim()) {
      throw new Error("This engine requires a Simplified Evo Dish Evoset v3.");
    }
    source = record(input.settings, "preset settings");
    if (!["setup", "params", "mutation"].every(key => Object.hasOwn(source, key))) throw new Error("Preset requires setup, params and mutation.");
  }
  if (Object.hasOwn(source, "schemaVersion") && source.schemaVersion !== 3) throw new Error("Unsupported settings schema version.");
  keys(source, ["schemaVersion", "setup", "params", "mutation"], "model");
  const setup = overlay(defaults.setup, source.setup === undefined ? {} : source.setup, "setup");
  const params = overlay(defaults.params, source.params === undefined ? {} : source.params, "params");
  const mutation = overlay(defaults.mutation, source.mutation === undefined ? {} : source.mutation, "mutation");
  if (!count(setup.radius) || setup.radius > 30 || !count(setup.founders) || setup.founders > 1 + 3 * setup.radius * (setup.radius + 1)) throw new RangeError("Use a whole radius from 0 to 30 and at most one founder per starting hex.");
  if (setup.initialMass * 0.01 <= 0 || setup.initialEnergy < 0 || setup.initialFood < 0 || setup.weightRange < 0 || setup.biasLow > setup.biasHigh) throw new RangeError("Invalid founder mass, resources or gene ranges.");
  if (Object.values(params).some(value => typeof value === "number" && value < 0) || params.energyPerFood <= 0) throw new RangeError("Physical parameters must be nonnegative and energyPerFood must be positive.");
  for (const key of ["failedAttemptFraction", "growthProbability", "mixingProbability", "growthFraction", "divisionLoss", "suddenDeath"]) if (!fraction(params[key])) throw new RangeError(key + " must lie between 0 and 1.");
  if (params.offspringShare <= 0 || params.offspringShare >= 1) throw new RangeError("offspringShare must lie strictly between 0 and 1.");
  if (params.foodMean > 0 && params.foodSD > 0 && (params.foodMean / params.foodSD) ** 2 === 0) throw new RangeError("The food income shape is too small to represent.");
  const {explorationProbability, normalHeight, explorationHeight, normalWidth, explorationWidth} = mutation;
  if (![explorationProbability, normalHeight, explorationHeight].every(fraction) || normalWidth <= 0 || explorationWidth <= 0) {
    throw new RangeError("Exploration probability and both heights must be in [0,1]. Both widths must be positive.");
  }
  return {schemaVersion: 3, setup, params, mutation};
}
// File inputs must identify their semantics explicitly. In-memory partial options
// use the current schema. Never reinterpret an unversioned historical file.
function settingsFromFile(input) {
  record(input, "settings file");
  if (!Object.hasOwn(input, "format") && input.schemaVersion !== 3)
    throw new Error("Native settings files require schemaVersion: 3 (two-regime mutation).");
  return settingsFor(input);
}
module.exports = {settingsFor, settingsFromFile};
