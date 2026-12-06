"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const {replicate} = require("../mutation.cjs");
const {Simulation, counters} = require("../model.cjs");
const {Random} = require("../numerics.cjs");
const {settingsFor} = require("../settings.cjs");

const policy = {
  explorationProbability:.2, normalHeight:.1, normalWidth:.25,
  explorationHeight:.4, explorationWidth:2,
};

function draws(...values) {
  return {
    unit() {
      assert.ok(values.length,"Unexpected extra random draw");
      return values.shift();
    },
    done() { assert.equal(values.length,0); },
  };
}

test("one exploration regime permits a mix of unchanged and changed coefficients", () => {
  const genes = {b:-2,wE:4,zero:0,other:1};
  const random = draws(.1, .8, .2, .75, .9);
  const stats = counters();
  const {child,parent} = replicate(genes,policy,false,random,stats);
  random.done();
  assert.deepEqual(child,{b:-2,wE:8,zero:0,other:1});
  assert.equal(parent,genes);
  assert.equal(stats.explorationReplications,1);
  assert.equal(stats.coefficientCopies,4);
  assert.equal(stats.explorationEligibleCopies,3);
  assert.equal(stats.explorationDraws,1);
  assert.equal(stats.multiErrorExplorationReplications,0);
});

test("the optional parent copy uses the same conditions with independent error draws", () => {
  const random = draws(.1, .2, .75, .7, .8, .2, .25);
  const stats = counters();
  const {child,parent} = replicate({b:-2,wE:4},policy,true,random,stats);
  random.done();
  assert.deepEqual(child,{b:-4,wE:4});
  assert.deepEqual(parent,{b:-2,wE:0});
  assert.equal(stats.explorationReplications,1);
  assert.equal(stats.explorationDraws,2);
  assert.equal(stats.multiErrorExplorationReplications,1);
});

test("the normal branch uses its own height and range", () => {
  const random=draws(.5,.05,.75,.3);
  const stats=counters();
  const {child}=replicate({b:-2,wE:4},policy,false,random,stats);
  random.done();
  assert.deepEqual(child,{b:-2.25,wE:4});
  assert.equal(stats.normalReplications,1);
  assert.equal(stats.normalDraws,1);
  assert.equal(stats.explorationDraws,0);
});

test("regime, marginal and joint draw frequencies follow the configured probabilities", () => {
  const random=new Random();
  random.reseed([19,2,86,845],new Uint32Array(4));
  const stats=counters(), n=120_000;
  for(let i=0;i<n;i++) replicate({b:-2,wE:4},policy,false,random,stats);
  function near(observed,expected,tolerance) {
    assert.ok(Math.abs(observed-expected)<tolerance,observed+" vs "+expected);
  }
  near(stats.explorationReplications/n,.2,.004);
  near(stats.explorationDraws/stats.explorationEligibleCopies,.4,.008);
  near(stats.normalDraws/stats.normalEligibleCopies,.1,.004);
  near(stats.multiErrorExplorationReplications/n,.2*.4**2,.003);
});

test("a failed division draws no copying conditions, and validated extremes remain usable", () => {
  const dish = new Simulation({settings:{mutation:{explorationProbability:1}},seed:"nonviable"});
  const stats=counters(), entity=dish.entities[0];
  entity.energy=0;
  assert.equal(dish.divide(entity,stats),null);
  assert.equal(stats.normalReplications+stats.explorationReplications,0);
  assert.deepEqual(replicate({b:2,wE:0},{...policy,explorationProbability:1,explorationHeight:0},
    false,draws(),counters()).child,{b:2,wE:0});
  assert.throws(()=>settingsFor({mutation:{explorationProbability:1.1}}),/heights/);
  assert.throws(()=>settingsFor({mutation:{normalWidth:0}}),/widths/);
  const random=draws(.75,.75);
  const {child}=replicate({b:Number.MAX_VALUE}, {...policy,explorationProbability:1,explorationHeight:1,
    explorationWidth:Number.MAX_VALUE},false,random,counters());
  random.done();
  assert.ok(Number.isFinite(child.b));
});
