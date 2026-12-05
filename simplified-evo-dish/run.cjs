"use strict";

const {parseArgs} = require("node:util");
const {readFile, writeFile, mkdtemp, rename, rm} = require("node:fs/promises");
const {dirname, join} = require("node:path");
const {Simulation, VERSION, counters} = require("./model.cjs");
const {settingsFor, settingsFromFile} = require("./settings.cjs");

const WINDOW = 500;
const usage = [
  "node run.cjs --ticks N [--config FILE] [--growth P] [--mixing P] [--seed TEXT] [--out FILE]",
  "",
  "  --ticks    Whole number of ticks to advance, including zero.",
  "  --config   Simplified Evo Dish schemaVersion 2 JSON or Evoset v2.",
  "  --growth   Probability of growth for an eligible adult, between 0 and 1.",
  "  --mixing   Probability of moving one hex before feeding, between 0 and 1.",
  "  --seed     Text seed for replay. A fresh seed is generated when omitted.",
  "  --out      Write the JSON report to this file. By default JSON goes to stdout.",
].join("\n");

function measured(counts) {
  const reproductionEfficiency = counts.reproductionAttempts ? counts.births / counts.reproductionAttempts : null;
  return {...counts, reproductionEfficiency};
}

function runReport({settings, seed, ticks}) {
  if (!Number.isSafeInteger(ticks) || ticks < 0) throw new RangeError("Ticks must be a nonnegative whole number.");
  const dish = new Simulation({settings, seed});
  const total = counters();
  const keys = Object.keys(total);
  let window = counters();
  let fromTick = 1;
  let extinctionTick = dish.entities.length ? null : 0;
  const windows = [];
  for (let i = 0; i < ticks; i++) {
    const result = dish.step();
    for (const key of keys) {
      total[key] += result[key];
      window[key] += result[key];
    }
    if (extinctionTick === null && result.population === 0) extinctionTick = result.tick;
    if (result.tick % WINDOW === 0 || result.tick === ticks) {
      windows.push({fromTick, toTick: result.tick, ...measured(window), ...dish.populationSummary()});
      window = counters();
      fromTick = result.tick + 1;
    }
  }
  return {
    model: "Simplified Evo Dish", version: VERSION, seed: dish.seed, settings: dish.settings,
    ticks, extinctionTick, windowTicks: WINDOW, totals: measured(total), final: dish.populationSummary(), windows,
  };
}

async function writeReport(path, text) {
  const staging = await mkdtemp(join(dirname(path), ".evo-dish-"));
  try {
    const temporary = join(staging, "report.json");
    await writeFile(temporary, text, "utf8");
    await rename(temporary, path);
  } finally {
    await rm(staging, {recursive: true, force: true});
  }
}

async function main() {
  const {values} = parseArgs({options: {
    ticks: {type: "string"}, config: {type: "string"}, seed: {type: "string"},
    growth: {type: "string"}, mixing: {type: "string"}, out: {type: "string"},
    help: {type: "boolean", short: "h"},
  }});
  if (values.help) return console.log(usage);
  if (!/^\d+$/.test(values.ticks ?? "")) throw new Error("Supply --ticks N. See --help for usage.");
  const settings = values.config ? settingsFromFile(JSON.parse(await readFile(values.config, "utf8"))) : settingsFor();
  for (const key of ["growth", "mixing"]) {
    if (values[key] === undefined) continue;
    if (!values[key].trim()) throw new Error("--" + key + " needs a probability.");
    settings.params[key + "Probability"] = Number(values[key]);
  }
  const report = runReport({settings, seed: values.seed, ticks: Number(values.ticks)});
  const json = JSON.stringify(report, null, 2) + "\n";
  if (values.out === undefined) {
    process.stdout.write(json);
    return;
  }
  await writeReport(values.out, json);
  console.log("Tick " + report.ticks + " | population " + report.final.population + " | " + values.out);
}

if (require.main === module) main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});

module.exports = {runReport};
