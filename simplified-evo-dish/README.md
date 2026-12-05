# Simplified Evo Dish v0.3.0

A headless minimal evolutionary model with two genes (reproduction bias b and energy weight wE), energy-dependent reproduction, probabilistic growth and mixing, simultaneous surface-proportional feeding, mortality, and mass recycling. Node.js 22+; no dependencies.

## Sausage Function

The single inheritance law has four parameters in the top-level `sausage` object:

| Parameter | Meaning |
|---|---|
| height | Overall mutation probability |
| width | Normal mutation range (signed relative-change half-width) |
| shoulderHeight | Fraction of mutations devoted to exploration |
| shoulderWidth | Exploration mutation range (signed relative-change half-width) |

For each nonzero coefficient copy, independently draw U uniformly on [0,1). If U >= height, copy exactly. Otherwise draw V uniformly on [0,1), select W = shoulderWidth when U < height * shoulderHeight, else width, and return value * (1 + (2V - 1)W). Zero coefficients stay zero. At numerical overflow, resample V in the same component. Perfect inheritance uses height=0 regardless of shoulderHeight. A shoulder-only law uses shoulderHeight=1; normal-only uses shoulderHeight=0. Both probability parameters independently lie in [0,1]. Widths satisfy 0 < width <= shoulderWidth. The overall height is an absolute probability, shoulder height is a conditional fraction. Actual signed density away from zero is the sum of two uniform densities with masses height * (1 - shoulderHeight) and height * shoulderHeight; remaining mass is at zero. Scaling height therefore preserves the normal/exploration ratio. Sampling still uses at most two uniform draws in ordinary cases.

No regimes, clocks, sharpness, tail exponent, or separate mutation-rate field remain. Copies are independent, including optional independent parent copies controlled by the reproduction policy params.mutateParent. This is intentionally a breaking parameter-schema release. Native configuration files must include top-level `schemaVersion: 2`; Evosets use format `simplified-evo-dish-preset`, version 2, name and settings (setup, params, sausage). File loaders reject older or unversioned native JSON and older Evosets. In-memory partial options to settingsFor or Simulation always use current relative semantics. No compatibility conversion is performed. The older browser Petri Dish is a separate historical simulator, not the new research engine.

The [reference JSON](examples/sausage-s06.json) and [new Evoset](examples/sausage-s06.evoset) use S06 ecology and the previously derived rectangular widths, total mutation probability and relative shoulder share. Defaults use this sausage with radius 5; the reference uses radius 4. The shoulder share is shoulderHeight = 22.41536%; the effective absolute probability is height * shoulderHeight = 0.2431133%. The converted S06 reference preserves exactly the v0.2.0 numeric thresholds, and no ecological or RNG algorithm change is intended. Independent per-coefficient sampling is unchanged. For manually converting other known v0.2.0 settings, divide the former absolute shoulder height by height (choose zero if height is zero), and mark the new schema version. Extreme tails remain truncated.

## Run and test

```sh
node --test test/*.test.cjs
node run.cjs --config examples/sausage-s06.evoset --ticks 1000 --seed smoke
node evo-test.cjs --config examples/sausage-s06.json --id 1 --out run-01.json
```

The ordinary CLI outputs pooled 500-tick windows. The evolutionary runner uses the research score (final five average lifespans), tracks sustained hatches, and preserves every tick's births, attempts and population, along with window counts and effective settings. Run IDs yield deterministic independent fresh seeds; run each ID 1–70 on the designated compute laptop, without early termination at a hatch. For a preliminary 10-population screen use IDs 1–10. The runner reports protocol sausage-4d-v2 and retains the v020 seed labels to permit matched-seed comparisons with the original reference. Do not treat identical seeded replays as additional independent populations or overwrite historical reports. See the [results project](https://github.com/RusticCampfire/evo-dish-results) for the frozen reference and plan.

Counters distinguish coefficientCopies (including zero), eligibleCopies (nonzero), coreDraws/shoulderDraws (selected mutation events) and coreMutations/shoulderMutations (actual numerical changes). The latter sum to mutations. No random mutation draw occurs on failed divisions.

## Compensated S06 reference

[S06 compensated (Evoset v2)](examples/sausage-s06-compensated.evoset) · [Native JSON](examples/sausage-s06-compensated.json). The original S06 remains uncompensated. Let H be its overall mutation probability and a = H * shoulderHeight its absolute exploration probability. The rectangular shared-regime prototype gave probability a * H for two shoulder draws in one division (two nonzero coefficients; no parent mutation). Independent sampling gives a squared. The compensated reference uses b = sqrt(a * H), total height H - a + b, and relative shoulderHeight b / (H - a + b). Both widths and all ecological settings are unchanged. This matches the prototype's simultaneous shoulder-draw frequency and preserves the normal-mutation probability, but increases marginal exploration frequency; it is a hypothesis-driven test point, not an equivalent joint distribution or established optimum.
