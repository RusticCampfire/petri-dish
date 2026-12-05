"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {Simulation, counters} = require("../model.cjs");
const {settingsFor, inheritanceAt} = require("../settings.cjs");
const {runReport} = require("../run.cjs");
const example = require("../examples/stochastic-s06.json");
const mode = (p) => ({mode:"stochastic", searchProbability:p,
  search:{mutationRate:1, mutationWidth:2}, consolidation:{mutationRate:0}});
function dish(p, extra={}) {
  return new Simulation({seed:"stochastic-test", settings:{setup:{radius:1,founders:1},
    params:{mutateParent:true,...extra},scCycle:mode(p)}});
}
test("stochastic mode validates probability, has no clock, and round-trips",()=>{
  for (const p of [-.01,1.01,NaN,null,"0.1",undefined])
    assert.throws(()=>settingsFor({scCycle:mode(p)}), /probability/i);
  assert.throws(()=>settingsFor({scCycle:{...mode(.1),enabled:true}}), /clock/i);
  const a=settingsFor(example);
  assert.deepEqual(settingsFor(JSON.parse(JSON.stringify(a))),a);
  assert.equal(a.scCycle.enabled,false);
  assert.equal(a.scCycle.period,undefined);
  assert.deepEqual(inheritanceAt(a,1),inheritanceAt(a,100000));
  assert.equal(inheritanceAt(a,1).phase,"stochastic");
});
test("one regime per successful replication, including parent mutation; no draw on failed division",()=>{
  const d=dish(.5), e=d.entities[0];
  const original=d.random.unit.bind(d.random);
  let selections=0;
  d.random.unit=()=>{selections++; return .9;};
  e.energy=0;
  assert.equal(d.divide(e,null,counters()),null);
  assert.equal(selections,0);
  e.energy=40;
  const stats=counters(), child=d.divide(e,null,stats);
  assert.ok(child);
  assert.equal(selections,1);
  assert.equal(stats.consolidationReplications,1);
  assert.equal(stats.searchReplications,0);
  assert.deepEqual(e.genes,child.genes);
  d.random.unit=original;
});
test("probability endpoints use exactly one regime and match constant mutation trajectories",()=>{
  for (const p of [0,1]) {
    const settings={...example,scCycle:{...example.scCycle,searchProbability:p}};
    const endpoint=settings.scCycle[p?"search":"consolidation"];
    const a=new Simulation({settings,seed:"endpoint"});
    const b=new Simulation({settings:{...settings,params:{...settings.params,...endpoint},scCycle:{enabled:false}},seed:"endpoint"});
    for(let i=0;i<100;i++){
      const row=a.step(), control=b.step();
      assert.equal(row.births,control.births);
      assert.equal(row.mutations,control.mutations);
      assert.equal(row[p?"searchReplications":"consolidationReplications"],row.births);
      assert.equal(row[p?"consolidationReplications":"searchReplications"],0);
    }
    assert.deepEqual(a.entities,b.entities);
    assert.deepEqual(a.cells,b.cells);
  }
});
test("v2 stochastic Evoset and native settings import consistently; v1 cannot silently downgrade",()=>{
  const preset={format:"petri-dish-preset",version:2,settings:example};
  assert.deepEqual(settingsFor(preset),settingsFor(example));
  assert.throws(()=>settingsFor({...preset,version:1}),/v2/);
});
test("report replays and counts regimes and mutations at the replication level",()=>{
  const options={settings:example,seed:"stochastic-counts",ticks:1000};
  const r=runReport(options);
  assert.deepEqual(runReport({...options,settings:r.settings}),r);
  const t=r.totals;
  assert.equal(t.searchReplications+t.consolidationReplications,t.births);
  assert.equal(t.searchMutations+t.consolidationMutations,t.mutations);
  assert.ok(t.searchReplications/t.births>.02 && t.searchReplications/t.births<.07);
  for(const w of r.windows){
    assert.equal(w.searchReplications+w.consolidationReplications,w.births);
    assert.equal(w.searchMutations+w.consolidationMutations,w.mutations);
  }
});
