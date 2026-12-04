"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {execFileSync, spawnSync} = require("node:child_process");
const {mkdtempSync, writeFileSync, readFileSync, rmSync} = require("node:fs");
const {tmpdir} = require("node:os");
const {join} = require("node:path");
const {settingsFor} = require("../settings.cjs");

const runner = join(__dirname, "..", "run.cjs");

test("the CLI reads an Evoset, applies the new probabilities and replays its JSON report", t => {
  const dir = mkdtempSync(join(tmpdir(), "simplified-evo-"));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const configPath = join(dir, "comparison.evoset");
  const reportPath = join(dir, "result.json");
  const preset = {
    format: "petri-dish-preset", version: 1, name: "Comparison",
    settings: {
      setup: {radius: 1, founders: 3, initialWaste: 2, weightRange: 0.6, startingGeneSwitches: {}},
      params: {foodMean: 4, connectionCost: 0.25, energyWasteRatio: 7, shrinkFraction: 0.75,
        growthEnabled: false, mutationRate: 0.8},
      scCycle: {period: 10, searchLength: 2, transitionLength: 4,
        search: {mutationRate: 0.75, switchMutationRate: 0.8},
        consolidation: {mutationRate: 0.03, switchMutationRate: 0.5}},
      playback: {speed: 10},
    },
  };
  writeFileSync(configPath, JSON.stringify(preset));
  const args = [runner, "--config", configPath, "--growth", "0.15", "--mixing", "1", "--seed", "42", "--ticks", "3"];
  execFileSync(process.execPath, [...args, "--out", reportPath]);
  const saved = readFileSync(reportPath, "utf8");
  assert.equal(execFileSync(process.execPath, args, {encoding: "utf8"}), saved);
  const result = JSON.parse(saved);
  assert.equal(result.seed, "42");
  assert.equal(result.settings.setup.weightRange, 0.6);
  assert.equal(result.settings.params.foodMean, 4);
  assert.equal(result.settings.params.connectionCost, 0.25);
  assert.equal(result.settings.params.mixingProbability, 1);
  assert.equal(result.settings.params.growthProbability, 0.15);
  assert.equal(result.settings.params.mutationRate, 0.03);
  assert.equal(result.settings.scCycle.search.mutationRate, 0.75);
  assert.equal(result.settings.scCycle.enabled, true);
  assert.ok(!("switchMutationRate" in result.settings.scCycle.search));
  assert.ok(!("initialWaste" in result.settings.setup));
  assert.ok(!("shrinkFraction" in result.settings.params));
  assert.ok(result.totals.moves > 0);

  const invalid = spawnSync(process.execPath, [...args, "--mixing", "1.5", "--out", reportPath], {encoding: "utf8"});
  assert.notEqual(invalid.status, 0);
  assert.equal(readFileSync(reportPath, "utf8"), saved);
});

test("an Evoset with zero search length retains its ordinary consolidation settings", () => {
  const settings = settingsFor({format: "petri-dish-preset", version: 1, settings: {
    setup: {}, params: {mutationRate: 0.8},
    scCycle: {period: 10, searchLength: 0, transitionLength: 4, consolidation: {mutationRate: 0.03}},
  }});
  assert.equal(settings.scCycle.enabled, false);
  assert.equal(settings.params.mutationRate, 0.03);
});
