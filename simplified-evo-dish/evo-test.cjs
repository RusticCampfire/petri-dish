"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { parseArgs } = require("node:util");
const { Simulation, VERSION, counters } = require("./model.cjs");
const { settingsFromFile } = require("./settings.cjs");

// The engine keeps surviving adults in their previous order, then appends all
// newborns. This is also the insertion order of the official runner's life Map.
function recordLifespans(previous, current, births, tick, bornAt, deaths) {
  const survivingAdults = current.length - births;
  let deathsLeft = previous.length - survivingAdults;
  let oldIndex = 0;
  let survivorIndex = 0;

  while (deathsLeft > 0) {
    // Equal endpoints at the same offset imply the entire block survived.
    // Skipping blocks saves work on typical ticks, when most adults survive.
    if (survivorIndex + 31 < survivingAdults && previous[oldIndex + 31] === current[survivorIndex + 31]) {
      oldIndex += 32;
      survivorIndex += 32;
      continue;
    }
    const entity = previous[oldIndex++];
    if (survivorIndex < survivingAdults && entity === current[survivorIndex]) {
      survivorIndex++;
    } else {
      deaths.push(tick - bornAt.get(entity));
      deathsLeft--;
    }
  }

  for (let i = survivingAdults; i < current.length; i++) bornAt.set(current[i], tick);
}

function runEvolution({ settings, id, ticks = 50_000, seed = `two-regime-${String(id).padStart(2, "0")}`, onHatch, afterHatch = null }) {
  if (!Number.isSafeInteger(id) || id < 1 || !Number.isSafeInteger(ticks) || ticks < 1) {
    throw new RangeError("ID and ticks must be positive whole numbers.");
  }
  if (afterHatch !== null && (!Number.isSafeInteger(afterHatch) || afterHatch < 0))
    throw new RangeError("Ticks after hatch must be a nonnegative whole number.");
  const sim = new Simulation({ settings, seed });
  const bornAt = new WeakMap(sim.entities.map(entity => [entity, 0]));
  const deaths = [];
  const trace = [];
  const windows = [];
  const totals = counters();
  const keys = Object.keys(totals);
  let window = counters();
  let consecutive = 0;
  let hatchTick = null;
  let endTick = ticks;

  for (let t = 1; t <= endTick && sim.entities.length; t++) {
    const previous = sim.entities;
    const row = sim.step();
    recordLifespans(previous, sim.entities, row.births, t, bornAt, deaths);
    trace.push([row.births, row.reproductionAttempts, row.population]);
    for (const key of keys) {
      totals[key] += row[key];
      window[key] += row[key];
    }
    if (t % 500 === 0 || t === endTick || !row.population) {
      const efficiency = window.reproductionAttempts ? window.births / window.reproductionAttempts : 0;
      windows.push({ tick: t, windowTicks: ((t - 1) % 500) + 1, efficiency, population: row.population, ...window });
      if (t % 500 === 0) {
        consecutive = t >= 5000 && efficiency >= 0.7 ? consecutive + 1 : 0;
        if (consecutive >= 2 && hatchTick === null) {
          hatchTick = t;
          if (afterHatch !== null) endTick = t + Math.min(ticks - t, afterHatch);
          if (onHatch) onHatch(t);
        }
      }
      window = counters();
    }
  }

  const population = sim.entities.length;
  const sampleSize = Math.min(deaths.length, Math.max(1, Math.round(population * 0.1)));
  let lifespanSum = 0;
  for (let i = deaths.length - sampleSize; i < deaths.length; i++) lifespanSum += deaths[i];
  const meanLifespan = sampleSize ? lifespanSum / sampleSize : 0;
  const measurementWindow = Math.min(trace.length, Math.max(1, Math.round(5 * meanLifespan)));
  let births = 0;
  let attempts = 0;
  for (let i = trace.length - measurementWindow; i < trace.length; i++) {
    births += trace[i][0];
    attempts += trace[i][1];
  }
  const efficiency = population && attempts ? births / attempts : 0;
  return {
    model: "Simplified Evo Dish", version: VERSION,
    protocol: "two-regime-v1", id, seed: sim.seed, afterHatch,
    settings: sim.settings, tickLimit: ticks, ticks: sim.tick, extinct: !population, finalPopulation: population,
    meanLifespan, measurementWindow, births, attempts, efficiency, hatch: hatchTick !== null, hatchTick,
    finalHatch: efficiency >= 0.7, totals, windows, trace,
  };
}

function main() {
  const { values } = parseArgs({ options: {
    config: { type: "string" }, id: { type: "string" }, ticks: { type: "string", default: "50000" },
    out: { type: "string" }, seed: { type: "string" }, "after-hatch": { type: "string" },
    help: { type: "boolean", short: "h" },
  } });
  if (values.help) {
    console.log("node evo-test.cjs --config FILE --id N --out FILE [--ticks 50000] [--seed TEXT] [--after-hatch N]");
    return;
  }
  if (!values.config || !values.out || !/^\d+$/.test(values.id ?? "") || !/^\d+$/.test(values.ticks)) {
    throw new Error("Supply --config FILE --id N --out FILE [--ticks 50000].");
  }
  const out = path.resolve(values.out);
  if (fs.existsSync(out)) throw new Error("Output already exists: " + out);
  if (values["after-hatch"] !== undefined && !/^\d+$/.test(values["after-hatch"])) {
    throw new Error("--after-hatch N needs a nonnegative whole number.");
  }
  const settings = settingsFromFile(JSON.parse(fs.readFileSync(values.config, "utf8").replace(/^\uFEFF/, "")));
  const report = runEvolution({ settings, id: Number(values.id), ticks: Number(values.ticks), seed: values.seed,
    afterHatch: values["after-hatch"] === undefined ? null : Number(values["after-hatch"]) });
  const tempDir = fs.mkdtempSync(path.join(path.dirname(out), ".fast-measure-"));
  const tempFile = path.join(tempDir, "result.json");
  try {
    fs.writeFileSync(tempFile, JSON.stringify(report) + "\n");
    fs.linkSync(tempFile, out);
  } finally {
    fs.rmSync(tempFile, { force: true });
    fs.rmdirSync(tempDir);
  }
  console.log(JSON.stringify({ id: report.id, ticks: report.ticks, efficiency: report.efficiency,
    hatchTick: report.hatchTick, finalPopulation: report.finalPopulation, out }));
}

if (require.main === module) {
  try { main(); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
module.exports = { runEvolution };
