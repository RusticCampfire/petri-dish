"use strict";
const fs = require("node:fs");
const path = require("node:path");
const {parseArgs} = require("node:util");
const {Simulation,VERSION,counters} = require("./model.cjs");
const {settingsFromFile}=require("./settings.cjs");
function runEvolution({settings, id, ticks=50000, seed=`sausage-v020-${String(id).padStart(2,"0")}`}) {
  if (!Number.isSafeInteger(id) || id<1 || !Number.isSafeInteger(ticks) || ticks<1) throw new RangeError("ID and ticks must be positive whole numbers.");
  const sim=new Simulation({settings,seed});
  const life=new Map(sim.entities.map(e=>[e.id,0])),deaths=[],trace=[],windows=[],totals=counters();
  let window=counters(), consecutive=0, hatchTick=null;
  for(let t=1;t<=ticks && sim.entities.length;t++) {
    const row=sim.step(),alive=new Set();
    for(const e of sim.entities) {alive.add(e.id);if(!life.has(e.id))life.set(e.id,t);}
    for(const [key,born] of life) if(!alive.has(key)) {deaths.push(t-born);life.delete(key);}
    trace.push([row.births,row.reproductionAttempts,row.population]);
    for(const key of Object.keys(totals)){totals[key]+=row[key];window[key]+=row[key];}
    if(t%500===0 || t===ticks || !row.population) {
      const efficiency=window.reproductionAttempts?window.births/window.reproductionAttempts:0;
      windows.push({tick:t,windowTicks:((t-1)%500)+1,efficiency,population:row.population,...window});
      if(t%500===0){consecutive=t>=5000 && efficiency>=.7?consecutive+1:0;if(consecutive>=2 && hatchTick===null)hatchTick=t;}
      window=counters();
    }
  }
  const population=sim.entities.length,sample=deaths.slice(-Math.max(1,Math.round(population*.1)));
  const meanLifespan=sample.length?sample.reduce((a,b)=>a+b,0)/sample.length:0;
  const measurementWindow=Math.min(trace.length,Math.max(1,Math.round(5*meanLifespan)));
  let births=0,attempts=0;
  for(const [b,a] of trace.slice(trace.length-measurementWindow)){births+=b;attempts+=a;}
  return {model:"Simplified Evo Dish",version:VERSION,protocol:"sausage-4d-v2",id,seed:sim.seed,settings:sim.settings,tickLimit:ticks,ticks:sim.tick,extinct:!population,finalPopulation:population,meanLifespan,measurementWindow,births,attempts,efficiency:population&&attempts?births/attempts:0,hatch:hatchTick!==null,hatchTick,finalHatch:!!(population&&attempts&&births/attempts>=.7),totals,windows,trace};
}
function main(){
  const {values}=parseArgs({options:{config:{type:"string"},id:{type:"string"},ticks:{type:"string",default:"50000"},out:{type:"string"},seed:{type:"string"},help:{type:"boolean",short:"h"}}});
  if(values.help){console.log("node evo-test.cjs --config FILE --id N --out FILE [--ticks 50000] [--seed TEXT]");return;}
  if(!values.config||!values.out||!/^\d+$/.test(values.id??"")||!/^\d+$/.test(values.ticks))throw new Error("Supply --config FILE --id N --out FILE [--ticks 50000].");
  const out=path.resolve(values.out);
  if(fs.existsSync(out))throw new Error("Output already exists: "+out);
  const r=runEvolution({settings:settingsFromFile(JSON.parse(fs.readFileSync(values.config,"utf8"))),id:Number(values.id),ticks:Number(values.ticks),seed:values.seed});
  const tmp=fs.mkdtempSync(path.join(path.dirname(out),".evo-test-"));
  try {const file=path.join(tmp,"result.json");fs.writeFileSync(file,JSON.stringify(r)+"\n");fs.linkSync(file,out);}finally{fs.rmSync(tmp,{recursive:true,force:true});}
  console.log(JSON.stringify({id:r.id,ticks:r.ticks,efficiency:r.efficiency,hatchTick:r.hatchTick,finalPopulation:r.finalPopulation,out}));
}
if(require.main===module){try{main();}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={runEvolution};
