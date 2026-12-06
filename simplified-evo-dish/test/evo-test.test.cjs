"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {runEvolution}=require("../evo-test.cjs");
const settings=JSON.parse(require("node:fs").readFileSync(require("node:path").join(__dirname,"../examples/s06.evoset"),"utf8"));
test("evolutionary score is reconstructed from the trace; seed is replayable",()=>{
  const opts={settings,id:1,ticks:1000};
  const r=runEvolution(opts);
  assert.deepEqual(runEvolution(opts),r);
  assert.equal(r.ticks,1000);assert.equal(r.trace.length,1000);assert.equal(r.windows.length,2);
  assert.equal(r.seed,"two-regime-01");
  assert.equal(r.protocol,"two-regime-v1");
  assert.equal(r.settings.schemaVersion,3);
  const last=r.trace.slice(-r.measurementWindow);
  assert.equal(last.reduce((a,b)=>a+b[0],0),r.births);
  assert.equal(last.reduce((a,b)=>a+b[1],0),r.attempts);
  assert.equal(r.efficiency,r.births/r.attempts);
  assert.equal(r.totals.coefficientCopies,2*r.totals.births);
  assert.equal(r.totals.mutations,r.totals.normalMutations+r.totals.explorationMutations);
  assert.equal(r.totals.births,r.totals.normalReplications+r.totals.explorationReplications);
  assert.notEqual(runEvolution({...opts,id:2,ticks:1}).seed,r.seed);
});
test("extinction or absence of attempts scores zero",()=>{
  const r=runEvolution({settings:{setup:{radius:0,founders:1},params:{suddenDeath:1}},id:1,ticks:1000});
  assert.equal(r.extinct,true);assert.equal(r.ticks,1);assert.equal(r.efficiency,0);assert.equal(r.hatch,false);
  const empty=runEvolution({settings:{setup:{radius:0,founders:0}},id:1,ticks:1000});
  assert.equal(empty.ticks,0);assert.equal(empty.efficiency,0);
});
