"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {Simulation} = require("../model.cjs");
const {circumference, chooseActivity} = require("../numerics.cjs");
const {settingsFor, inheritanceAt} = require("../settings.cjs");
const {runReport} = require("../run.cjs");

function fixture(params = {}, setup = {}, seed = "fixture") {
  return new Simulation({seed, settings: {
    setup: {radius: 1, founders: 1, initialMass: 10, initialEnergy: 0,
      biasLow: -1000, biasHigh: -1000, weightRange: 0, ...setup},
    params: {foodMean: 0, foodSD: 0, suddenDeath: 0, persistence: 0, connectionCost: 0,
      growthProbability: 0, mixingProbability: 0, mutationRate: 0, ...params},
  }});
}

function close(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-10 * Math.max(1, Math.abs(expected)), actual + " vs " + expected);
}

test("default growth and mixing probabilities match the productivity baseline", () => {
  const {params} = settingsFor();
  assert.equal(params.growthProbability, 0.15);
  assert.equal(params.mixingProbability, 0.10);
});

test("founders occupy distinct hexes and carry exactly the two numeric genes", () => {
  const dish = fixture({energyCapacity: 1}, {founders: 7, initialEnergy: 100});
  assert.equal(new Set(dish.entities.map(e => e.cell)).size, 7);
  assert.deepEqual(dish.cells.map(c => c.neighbors.length).sort(), [3, 3, 3, 3, 3, 3, 6]);
  for (const entity of dish.entities) {
    assert.deepEqual(entity.genes, {b: -1000, wE: 0});
    assert.equal(entity.energy, 10);
    assert.equal(dish.minMass, 0.1);
    assert.ok(!("waste" in entity));
  }
});

test("mixing moves one valid hex for free and feeds at the destination", () => {
  const dish = fixture({mixingProbability: 1, intake: 10});
  const adult = dish.entities[0];
  const origin = adult.cell;
  for (const index of dish.cells[origin].neighbors) dish.cells[index].food = 2;
  const result = dish.step();
  assert.ok(dish.cells[origin].neighbors.includes(adult.cell));
  assert.equal(result.moves, 1);
  close(adult.energy, 2);
  close(result.foodConsumed, 2);
  const singleHex = fixture({mixingProbability: 1}, {radius: 0});
  assert.equal(singleHex.step().moves, 0);
});

test("simultaneous feeding shares by surface and reallocates food at a storage limit", () => {
  for (const reverse of [false, true]) {
    const dish = fixture({intake: 10, energyCapacity: 10}, {founders: 2});
    const [small, large] = dish.entities;
    small.cell = large.cell = 0;
    small.mass = 1; small.surface = circumference(1);
    large.mass = 4; large.surface = circumference(4);
    if (reverse) dish.entities.reverse();
    dish.cells[0].food = 6;
    const first = dish.step();
    close(small.energy, 2);
    close(large.energy, 4);
    close(dish.cells[0].food, 0);
    close(first.foodConsumed + dish.cells[0].food, 6);
    assert.ok(first.foodConsumed <= 6 + 1e-10);

    small.energy = 9;
    large.energy = 0;
    dish.cells[0].food = 10;
    const second = dish.step();
    close(small.energy, 10);
    close(large.energy, 9);
    close(dish.cells[0].food, 0);
    close(second.foodConsumed + dish.cells[0].food, 10);
    assert.ok(small.energy <= 10 + 1e-10 && large.energy <= 40 + 1e-10);
    assert.ok(second.foodConsumed <= 10 + 1e-10);
  }
});

test("direct scarce-food allocation excludes zero demand and preserves proportional sharing", () => {
  for (const reverse of [false, true]) {
    const dish = fixture({intake: 10, energyCapacity: 10}, {founders: 3});
    const [small, large, full] = dish.entities;
    small.mass = 1; large.mass = 4; full.mass = 9;
    for (const entity of dish.entities) {
      entity.surface = circumference(entity.mass);
      entity.cell = 0;
    }
    full.energy = 90;
    if (reverse) dish.entities.reverse();
    dish.cells[0].food = 5;
    const row = dish.step();
    close(small.energy, 5 / 3);
    close(large.energy, 10 / 3);
    close(full.energy, 90);
    close(row.foodConsumed, 5);
    close(dish.cells[0].food, 0);
  }
});

test("water-filling redistributes through successive storage saturations", () => {
  for (const reverse of [false, true]) {
    const dish = fixture({intake: 10, energyCapacity: 10}, {founders: 3});
    const [first, second, last] = dish.entities;
    for (const entity of dish.entities) {
      entity.mass = 1;
      entity.surface = circumference(1);
      entity.cell = 0;
    }
    first.energy = 9;
    second.energy = 7;
    last.energy = 0;
    if (reverse) dish.entities.reverse();
    dish.cells[0].food = 7.5;
    const row = dish.step();
    close(first.energy, 10);
    close(second.energy, 10);
    close(last.energy, 3.5);
    close(row.foodConsumed, 7.5);
    close(dish.cells[0].food, 0);
  }
});

test("sudden death precedes mixing and the environment continues after extinction", () => {
  const dish = fixture({suddenDeath: 1, mixingProbability: 1, foodMean: 3, foodPerMass: 2}, {radius: 0});
  const first = dish.step();
  assert.equal(first.suddenDeaths, 1);
  assert.equal(first.moves, 0);
  assert.equal(first.foodConsumed, 0);
  assert.equal(first.reproductionAttempts, 0);
  assert.equal(first.foodRecycled, 20);
  assert.equal(dish.cells[0].food, 23);
  assert.equal(dish.step().population, 0);
  assert.equal(dish.cells[0].food, 26);
});

test("persistence charges the mass bill plus one connection even at zero weight", () => {
  const dish = fixture({persistence: 0.1, connectionCost: 0.25, intake: 10}, {founders: 2});
  const [dying, survivor] = dish.entities;
  dying.cell = survivor.cell = 0;
  dying.energy = 1.24;
  survivor.energy = 1.25;
  const first = dish.step();
  assert.equal(first.persistenceDeaths, 1);
  assert.equal(first.foodConsumed, 0);
  assert.deepEqual(dish.entities, [survivor]);
  assert.equal(survivor.energy, 0);
  assert.equal(dish.cells[0].food, 10);
  const second = dish.step();
  assert.equal(second.persistenceDeaths, 0);
  close(second.foodConsumed, 10);
  close(survivor.energy, 8.75);
});

test("reproduction samples the rare sigmoid outcome with a 53-bit uniform draw", () => {
  for (const z of [-1000, -100, -10, -1, 0, 1, 10, 100, 1000]) {
    const odds = Math.exp(-Math.abs(z));
    const p = odds / (1 + odds);
    for (const u of [0, 2 ** -53, 0.001, 0.25, 0.5, 0.99]) {
      const random = {unit: () => u, logUniform: () => { throw Error("Unexpected logarithmic draw"); }};
      assert.equal(chooseActivity(z, random), z < 0 ? u < p : u >= p);
    }
  }
});

test("the reproduction sigmoid reads raw energy after persistence", () => {
  function attempts(energy) {
    const dish = fixture({persistence: 0.15}, {initialEnergy: energy});
    dish.entities[0].genes = {b: -1000, wE: 1000};
    return dish.step().reproductionAttempts;
  }
  assert.equal(attempts(2), 0);
  assert.equal(attempts(3), 1);
});

test("successful division splits the post-fee stores and excludes both products from growth", () => {
  const dish = fixture({growthProbability: 1, offspringShare: 0.25}, {initialEnergy: 10, biasLow: 1000, biasHigh: 1000});
  const first = dish.step();
  assert.equal(first.reproductionAttempts, 1);
  assert.equal(first.births, 1);
  assert.equal(first.growthAttempts, 0);
  assert.equal(first.foodConsumed, 0);
  assert.equal(first.foodRecycled, 1);
  const [parent, child] = dish.entities;
  assert.equal(child.parentId, parent.id);
  assert.equal(child.generation, 1);
  assert.equal(child.cell, parent.cell);
  assert.deepEqual([parent.mass, child.mass], [6.75, 2.25]);
  assert.deepEqual([parent.energy, child.energy], [6, 2]);
  assert.equal(dish.cells[parent.cell].food, 1);
  const second = dish.step();
  assert.equal(second.reproductionAttempts, 2);
  close(second.foodConsumed, 1);
});

test("a minimum-mass failure pays its fee, then the same adult can grow", () => {
  const dish = fixture({growthProbability: 1, reproductionCost: 0.4, failedAttemptFraction: 0.25},
    {initialEnergy: 1.3, biasLow: 1000, biasHigh: 1000});
  const adult = dish.entities[0];
  adult.mass = 0.2;
  adult.surface = circumference(adult.mass);
  const row = dish.step();
  assert.deepEqual([row.reproductionAttempts, row.births, row.growthAttempts, row.growths], [1, 0, 1, 1]);
  assert.equal(row.foodRecycled, 0);
  close(adult.mass, 0.22);
  close(adult.energy, 1.3 - 0.1 - 0.024);
});

test("unaffordable attempts debit at most the energy on hand", () => {
  const dish = fixture({growthProbability: 1, failedAttemptFraction: 1},
    {initialEnergy: 0.3, biasLow: 1000, biasHigh: 1000});
  const result = dish.step();
  assert.deepEqual([result.reproductionAttempts, result.births, result.growthAttempts, result.growths], [1, 0, 1, 0]);
  assert.equal(result.population, 1);
  assert.equal(dish.entities[0].energy, 0);
  assert.equal(dish.entities[0].mass, 10);
});

test("a failed growth pays its own reference fee and a capacity-blocked division releases no mass", () => {
  const growth = fixture({growthProbability: 1, failedAttemptFraction: 0.25}, {initialEnergy: 0.5});
  assert.equal(growth.step().growths, 0);
  close(growth.entities[0].energy, 0.5 - 1.2 * 0.25);
  const division = fixture({divisionLoss: 0.5}, {initialEnergy: 80, biasLow: 1000, biasHigh: 1000});
  const result = division.step();
  assert.equal(result.reproductionAttempts, 1);
  assert.equal(result.births, 0);
  assert.equal(result.foodRecycled, 0);
  assert.equal(division.entities[0].mass, 10);
  close(division.entities[0].energy, 80 - 0.02);
});

test("offspring and optional parent mutations use independent copies of the original two genes", () => {
  function divide(mutateParent, weight = 0.1) {
    const dish = fixture({mutationRate: 1, mutateParent}, {initialEnergy: 10});
    dish.entities[0].genes = {b: 1000, wE: weight};
    return {row: dish.step(), genes: dish.entities.map(e => e.genes)};
  }
  const childOnly = divide(false);
  const both = divide(true);
  assert.deepEqual(childOnly.genes[0], {b: 1000, wE: 0.1});
  assert.deepEqual(childOnly.genes[1], both.genes[1]);
  assert.notDeepEqual(both.genes[0], both.genes[1]);
  assert.notDeepEqual(both.genes[0], childOnly.genes[0]);
  assert.equal(childOnly.row.mutations, 2);
  assert.equal(both.row.mutations, 4);
  assert.equal(divide(true, 0).genes[1].wE, 0);
});

test("the SC Cycle interpolates only inheritance and begins in search on tick one", () => {
  const settings = settingsFor({scCycle: {period: 10, searchLength: 2, transitionLength: 4}});
  const first = inheritanceAt(settings, 1);
  assert.deepEqual(first.parameters, settings.scCycle.search);
  assert.equal(first.phase, "search");
  assert.equal(inheritanceAt(settings, 4).phase, "to-consolidation");
  close(inheritanceAt(settings, 4).parameters.mutationRate, (0.32 + 0.01) / 2);
  assert.deepEqual(inheritanceAt(settings, 5).parameters, settings.scCycle.consolidation);
  assert.equal(inheritanceAt(settings, 10).phase, "to-search");
  assert.deepEqual(inheritanceAt(settings, 11), first);
  assert.deepEqual(Object.keys(first.parameters).sort(), ["mutationRate", "mutationSharpness", "mutationTail", "mutationWidth"]);
  const off = settingsFor({params: {mutationRate: 0.68}});
  assert.equal(inheritanceAt(off, 55).parameters.mutationRate, 0.68);

  const live = fixture({mutationRate: 0}, {initialEnergy: 10, biasLow: 1000, biasHigh: 1000});
  const experiment = new Simulation({seed: live.seed, settings: {...live.settings, scCycle: {
    enabled: true, search: {mutationRate: 1}, consolidation: {mutationRate: 0},
  }}});
  assert.equal(experiment.step().mutations, 1);
  assert.equal(live.step().mutations, 0);
});

test("replaying a seed reproduces the complete report; generation without a seed records a replayable seed", () => {
  const options = {settings: {setup: {radius: 1, founders: 3}}, ticks: 8};
  const report = runReport(options);
  assert.match(report.seed, /^[0-9a-f]{32}$/);
  assert.deepEqual(runReport({...options, seed: report.seed}), report);
  const first = new Simulation({seed: "a"});
  const other = new Simulation({seed: "b"});
  assert.notDeepEqual(first.entities, other.entities);
});

test("efficiency uses pooled counts; zero attempts and zero successes stay distinct", () => {
  const dish = fixture({}, {initialEnergy: 0, biasLow: 1000, biasHigh: 1000});
  const failed = runReport({settings: dish.settings, seed: dish.seed, ticks: 2});
  assert.equal(failed.totals.reproductionAttempts, 2);
  assert.equal(failed.totals.reproductionEfficiency, 0);
  const empty = runReport({settings: {setup: {radius: 0, founders: 0}, params: {foodMean: 0}}, seed: 1, ticks: 501});
  assert.equal(empty.extinctionTick, 0);
  assert.deepEqual(empty.windows.map(x => [x.fromTick, x.toTick, x.reproductionEfficiency]),
    [[1, 500, null], [501, 501, null]]);
  assert.equal(empty.final.meanEnergyWeight, null);
  const generational = fixture({}, {initialEnergy: 10, biasLow: 1000, biasHigh: 1000});
  const counts = runReport({settings: generational.settings, seed: generational.seed, ticks: 5});
  assert.ok(counts.totals.births > 0 && counts.totals.births < counts.totals.reproductionAttempts);
  assert.equal(counts.windows[0].reproductionEfficiency, counts.totals.births / counts.totals.reproductionAttempts);
});

test("settings reject mistyped fields, impossible founding populations and invalid probabilities", () => {
  assert.throws(() => settingsFor({params: {mixingProbabilty: 1}}), /Unknown/);
  assert.throws(() => settingsFor({params: {mixingProbability: 1.001}}), /mixingProbability/);
  assert.throws(() => settingsFor({setup: {radius: 0, founders: 2}}), /founder/);
  assert.throws(() => settingsFor({scCycle: {search: {persistence: 1}}}), /Unknown/);
  assert.throws(() => settingsFor({scCycle: {search: {mutationTail: 1}}}), /Mutation/);
});
