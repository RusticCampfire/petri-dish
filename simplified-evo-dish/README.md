# Simplified Evo Dish

A standalone headless engine for studying how the decision to reproduce evolves. Each individual inherits two numbers, a reproduction bias `b` and an energy weight `wE`. Its probability of attempting division is `sigmoid(b + wE × E)`, using the energy available after feeding and persistence.

## Run a dish

Extract the archive, open a terminal in the folder containing `run.cjs`, and run this with Node.js 22 or later. It has no package dependencies.

```sh
node run.cjs --ticks 2000 --out run.json
```

Each run gets a fresh seed. Set the two environmental probabilities with `--growth` and `--mixing`. For example, this run mixes 25% of survivors per tick and gives eligible adults a 10% chance to attempt growth.

```sh
node run.cjs --ticks 2000 --growth 0.10 --mixing 0.25 --seed trial-1 --out trial-1.json
```

Copy and edit `defaults.json` for other settings, then pass the copy with `--config`. Partial settings files are also accepted. To carry over the common parameters from an existing v0.5 Evoset, pass it directly.

```sh
node run.cjs --config comparison.evoset --ticks 2000 --growth 0.10 --mixing 0.25 --out comparison.json
```

## Model choices

| Setting | Behavior |
|---|---|
| Growth and mixing | Growth defaults to 0.15 and mixing to 0.10 per tick. Both can be set independently from 0 to 1. |
| Feeding | Entities sharing a hex feed simultaneously in proportion to surface, within their individual intake and energy-storage limits. In scarce hexes, use direct surface-proportional allocation and repeatedly redistribute food left by saturated demands over the remaining surface (water-filling). The allocation solves the proportional-sharing equation to floating-point precision, without binary search or a fixed iteration limit. Any surplus food stays in the hex. |
| Persistence | Each entity pays `persistence × mass + connectionCost` every tick. Even a zero-valued energy weight incurs the single connection charge. |
| Division | After paying the fixed fee, the parent and offspring share the remaining energy and retained mass. Both must fit their new storage capacities and meet the minimum mass, 1% of founder mass. |
| Growth after division | Both successful products first act again next tick. An adult whose division failed pays the failure charge and remains eligible for growth that tick. |
| Inheritance | Each coefficient can mutate independently through the Sausage Function. Optional parent mutation makes a second independent copy. The optional Search–Consolidation Cycle varies the numerical mutation rate and shape. |

A tick processes sudden death, free mixing to a uniformly chosen valid neighbor, food income, simultaneous feeding, persistence, reproduction, growth and finalization, in that order. Mass from deaths and division becomes food for the following tick.

The shared numerical defaults come from the runnable Evo Dish v0.5 release at commit `a9b648b`, including mean food income 2, sudden death probability 0.008 and founder energy weights drawn uniformly from −5 to 5. Evoset import keeps the common setup, economic and inheritance settings. The simplified engine supplies its own two-gene structure and growth and mixing probabilities. [Reference implementation](https://github.com/RusticCampfire/petri-dish/tree/a9b648b0a468ba77079e1bfe5f68006a62f7be01)

## Productivity baseline (v0.1.1)

REF-01, 20,000 ticks, growth 0.15, mixing 0.10, seed `REF01-profile-20261204`, Linux / Node.js 22.16.0. The feeding-precision benchmark measured 2,458 TPS at 60 iterations and 3,395 TPS at 15 (+38.1%). The 15-iteration allocation left a mean 0.0177% and maximum 0.166% of distributable food uneaten across 11,791 sampled scarce-food events. These are measured reference values for this workload, not universal bounds or guaranteed throughput. A shorter search can change trajectories; use the same engine version for replay.

## Direct feeding fast path (v0.1.2)

Three paired 20,000-tick REF-01 runs (growth 0.15, mixing 0.10; Linux AMD EPYC 9V74, Node.js 22.16.0, single process, separate 1,000-tick warm-up). Seeds: `REF01-profile-20261204`, `REF01-direct-bench-2`, `REF01-direct-bench-3`. TPS for v0.1.1 → v0.1.2: 3358.7 → 3577.7, 3393.8 → 3478.9, 3187.0 → 3463.0. Median paired speedup: 6.5%; median TPS: 3358.7 → 3478.9. Direct allocation is mathematically exact up to floating-point rounding; the capped search is unchanged when redistribution is needed. The increased allocation precision can change evolutionary trajectories.

## Water-filling (v0.1.3)

Replaces the remaining binary-search fallback with iterative redistribution. Three paired 20,000-tick REF-01 runs (growth 0.15, mixing 0.10, same three seeds as v0.1.2) on Linux / Node.js 22.16.0 yielded TPS of 3411.9 → 3826.9, 3707.8 → 3891.2, and 3433.1 → 3941.6. Median paired improvement: 12.2%. Median TPS: 3433.1 → 3891.2. Across 573,622 redistribution events in one run, the mean pass count was 2.08. A comparison with an independent sorted allocation solution on 50,000 randomized scenarios found maximum total allocation error of 1.28e-13 food units.

Density smoke tests used a replicated 1,299-entity REF-01 snapshot at tick 5,000, a fixed 61-hex dish, and proportionally scaled food income and food standard deviation. Two measurements at each density, 150 ticks each (40 at 100×). Median TPS:

| Density | Initial population | Mean food income/hex/tick | v0.1.2 | Water-filling | Gain |
|---|---:|---:|---:|---:|---:|
| 1× | 1,299 | 2 | 3901.7 | 4036.5 | +3.5% |
| 2× | 2,598 | 4 | 1976.1 | 2141.6 | +8.4% |
| 10× | 12,990 | 20 | 357.4 | 420.1 | +17.5% |
| 100× | 129,900 | 200 | 13.77 | 14.44 | +4.9% |

These short tests measure computational scaling, not equilibrium or evolutionary equivalence. Benchmarks were performed with the water-filling prototype before the version bump; its model code is otherwise identical to v0.1.3. More precise allocations may change seeded evolutionary trajectories; replay with the recorded engine version.

## Uniform reproduction sampling (v0.1.4)

Reproduction samples the rare outcome using the existing 53-bit uniform generator: `random.unit() < rareOdds / (1 + rareOdds)`, with `rareOdds = exp(-abs(logit))`. The sigmoid formula is unchanged. The discrete uniform sampler has resolution 2^-53 (approximately 1.11e-16); a positive probability below that resolution is sampled with probability 2^-53 under ideal uniform bits, whereas an underflowed zero is never sampled. Logarithmic sampling remains unchanged for Gamma variates and the Sausage Function. Replay requires the recorded engine version.

Three paired 20,000-tick REF-01 runs (growth 0.15, mixing 0.10, same seeds as v0.1.2, separate 1,000-tick warm-up, Linux / Node.js 22.16.0) measured TPS of 3965.2 → 4662.9, 3831.0 → 4191.1, and 3650.0 → 3902.3. Median paired gain: 9.4%. Median TPS: 3831.0 → 4191.1. Separate phase instrumentation of the first seed measured reproduction time falling from 2074 ms to 1350 ms (-34.9%). Final entity and cell state hashes matched within all three pairs; this is not a guarantee of identical trajectories for other seeds. Benchmarks used the prototype before the version bump.

## Read a result

`run.json` contains the exact settings, seed, engine version, extinction tick, run totals and final population. Each 500-tick window records its own counts and the population's mean mass, energy, bias and energy weight at the end of the window. A shorter last window retains its actual tick bounds. Reproductive efficiency is births divided by attempted divisions pooled across the window. A value of 0 means every attempt failed. A value of `null` means there were zero attempts.

The seed controls founder placement, founder genes and a separate stream of tick salts. To replay a run, pass its recorded seed and settings to the same engine version. The original and simplified engines have different random draw sequences.

For a single tick in your own CommonJS script, use the model directly.

```js
const {Simulation} = require("./model.cjs");
const dish = new Simulation({seed: "trial-1", settings: {params: {mixingProbability: 0.25}}});
const firstTick = dish.step();
console.log(firstTick.births, dish.populationSummary());
```

Run the included model and command-line checks with `node --test`.
