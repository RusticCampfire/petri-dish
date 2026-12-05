"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {copyCoefficient} = require("../sausage.cjs");
const {Simulation,counters} = require("../model.cjs");
const {settingsFor, settingsFromFile} = require("../settings.cjs");
const {Random} = require("../numerics.cjs");
const reference = require("../examples/sausage-s06.json");
function scripted(values) {
  let index=0;
  return {unit(){assert.ok(index<values.length,"Unexpected random draw");return values[index++];},done(){assert.equal(index,values.length);}};
}
test("thresholds, signed uniform displacement and independent coefficient sampling",()=>{
  const s={height:.5,width:.2,shoulderHeight:.2,shoulderWidth:5};
  const r=scripted([.5,.1,.75,.099,.25]);
  const c=counters();
  assert.equal(copyCoefficient(10,s,r,c),10);
  assert.equal(copyCoefficient(10,s,r,c),11);
  assert.equal(copyCoefficient(10,s,r,c),-15);
  r.done();
  assert.deepEqual([c.coefficientCopies,c.eligibleCopies,c.coreDraws,c.shoulderDraws,c.mutations],[3,3,1,1,2]);
});
test("perfect copying, zero-valued coefficients, and shoulder-only endpoint",()=>{
  const c=counters(),r=scripted([]);
  assert.equal(copyCoefficient(2,{height:0},r,c),2);
  assert.equal(copyCoefficient(0,reference.sausage,r,c),0);
  r.done();
  const r2=scripted([.9,.75]);
  assert.equal(copyCoefficient(2,{height:1,shoulderHeight:1,width:1,shoulderWidth:4},r2,c),6);
  r2.done();
});
test("overflow resamples magnitude in the original component",()=>{
  const c=counters(),r=scripted([0,.99,.5]);
  assert.equal(copyCoefficient(Number.MAX_VALUE,{height:1,shoulderHeight:1,width:1,shoulderWidth:5},r,c),Number.MAX_VALUE);
  assert.equal(c.shoulderDraws,1);
  assert.equal(c.mutations,0);
  r.done();
});
test("strict four-parameter validation and no legacy settings",()=>{
  const s=reference.sausage;
  for(const a of [{height:-1},{height:1.1},{shoulderHeight:1.1},{shoulderHeight:-1},{width:0},{shoulderWidth:s.width/2},{width:Infinity},{height:"0.2"},{tail:5}])
    assert.throws(()=>settingsFor({sausage:{...s,...a}}));
  assert.throws(()=>settingsFor({scCycle:{enabled:false}}),/Unknown/);
  assert.throws(()=>settingsFor({params:{mutationRate:.1}}),/Unknown/);
  assert.deepEqual(settingsFor(JSON.parse(require("node:fs").readFileSync(require("node:path").join(__dirname,"../examples/sausage-s06.evoset"),"utf8"))),settingsFor(reference));
});
test("empirical reference frequencies and uniform support",()=>{
  const s=reference.sausage, r=new Random(), c=counters(), N=1000000;
  r.reseed([1,2,3,4],[5,6,7,8]);
  let sumCore=0,sumWide=0;
  for(let i=0;i<N;i++){
    const core=c.coreDraws,wide=c.shoulderDraws;
    const delta=copyCoefficient(1,s,r,c)-1;
    if(c.coreDraws>core){assert.ok(Math.abs(delta)<=s.width+1e-12);sumCore+=delta/s.width;}
    if(c.shoulderDraws>wide){assert.ok(Math.abs(delta)<=s.shoulderWidth+1e-12);sumWide+=delta/s.shoulderWidth;}
  }
  const check=(n,p)=>assert.ok(Math.abs(n-N*p)<6*Math.sqrt(N*p*(1-p)));
  check(c.coreDraws,s.height*(1-s.shoulderHeight));check(c.shoulderDraws,s.height*s.shoulderHeight);
  assert.ok(Math.abs(sumCore/c.coreDraws)<.04);
  assert.ok(Math.abs(sumWide/c.shoulderDraws)<.07);
});
test("failed division makes no copies; successful division draws independently",()=>{
  const d=new Simulation({seed:"test",settings:{setup:{radius:1,founders:1},sausage:{height:1,shoulderHeight:.5,width:.1,shoulderWidth:10}}});
  const e=d.entities[0];e.genes={b:1,wE:1};const c=counters();
  const r=scripted([.1,.75,.9,.75]);d.random=r;
  e.energy=0;assert.equal(d.divide(e,c),null);assert.equal(c.coefficientCopies,0);
  e.energy=10;const child=d.divide(e,c);
  assert.equal(child.genes.b,6);assert.equal(child.genes.wE,1.05);assert.equal(c.shoulderDraws,1);assert.equal(c.coreDraws,1);r.done();
});
test("seeded evolution replays and accounts for copies and mutations",()=>{
  const a=new Simulation({settings:reference,seed:"replay"}),b=new Simulation({settings:reference,seed:"replay"});
  for(let i=0;i<1000;i++){
    const x=a.step(),y=b.step();assert.deepEqual(x,y);
    assert.equal(x.coefficientCopies,x.births*2);
    assert.equal(x.mutations,x.coreMutations+x.shoulderMutations);
    assert.ok(x.coreDraws+x.shoulderDraws<=x.eligibleCopies);
  }
  assert.deepEqual(a.entities,b.entities);
});

test("relative shoulder height stays constant when total height changes",()=>{
  for (const height of [0,.01,.1,.5,1]) {
    const s=settingsFor({sausage:{height,shoulderHeight:.75}}).sausage;
    assert.equal(s.shoulderHeight,.75);
    if(height===0) continue;
    const c=counters();
    const r=scripted([height*.749,.75,height*.75,.75]);
    copyCoefficient(1,s,r,c);copyCoefficient(1,s,r,c);
    assert.equal(c.shoulderDraws,1);assert.equal(c.coreDraws,1);r.done();
  }
});
test("zero and full shoulder fractions, even with small total height",()=>{
  for (const shoulderHeight of [0,1]) {
    const s=settingsFor({sausage:{height:.01,shoulderHeight}}).sausage;
    const r=scripted([0,.75,.01]);const c=counters();
    copyCoefficient(1,s,r,c);copyCoefficient(1,s,r,c);
    assert.equal(c.shoulderDraws,shoulderHeight);
    assert.equal(c.coreDraws,1-shoulderHeight);r.done();
  }
});
test("converted S06 preserves exact old numerical thresholds",()=>{
  const s=reference.sausage;
  assert.equal(s.height,.010845837448943893);
  assert.equal(s.height*s.shoulderHeight,.002431133372550732);
});
test("file inputs cannot silently reinterpret old absolute-height presets or JSON",()=>{
  const {schemaVersion,...old}=reference;
  assert.throws(()=>settingsFromFile(old),/schemaVersion/);
  assert.throws(()=>settingsFromFile({...reference,schemaVersion:1}),/schemaVersion/);
  assert.throws(()=>settingsFromFile({format:"simplified-evo-dish-preset",version:1,name:"old",settings:old}),/Unsupported/);
  assert.deepEqual(settingsFromFile(reference),settingsFor(reference));
});
