# Simplified Evo Dish v0.2.0

A headless minimal evolutionary model with two genes (reproduction bias b and energy weight wE), energy-dependent reproduction, probabilistic growth and mixing, simultaneous surface-proportional feeding, mortality, and mass recycling. Node.js 22+; no dependencies.

## Sausage Function

The single inheritance law has four parameters in the top-level `sausage` object:

| Parameter | Meaning |
|---|---|
| height | Absolute probability of a copying error |
| width | Core relative-mutation half-width |
| shoulderHeight | Absolute probability of drawing a shoulder mutation; at most height |
| shoulderWidth | Shoulder relative-mutation half-width; at least width |

For each nonzero coefficient copy, independently draw U uniformly on [0,1). If U >= height, copy exactly. Otherwise draw V uniformly on [0,1), select W = shoulderWidth when U < shoulderHeight, else width, and return value * (1 + (2V - 1)W). Zero coefficients stay zero. At numerical overflow, resample V in the same component. Perfect inheritance uses height=shoulderHeight=0. A shoulder-only law uses shoulderHeight=height. All probabilities are absolute thresholds, not density heights or areas. Actual signed density away from zero is the sum of two uniform densities with masses height-shoulderHeight and shoulderHeight; remaining mass is at zero.

No regimes, clocks, sharpness, tail exponent, or separate mutation-rate field remain. Copies are independent, including optional independent parent copies controlled by the reproduction policy params.mutateParent. This is intentionally a breaking release. Legacy JSON and Petri Dish Evosets are rejected, not converted. New Evosets use format `simplified-evo-dish-preset`, version 1, name and settings (setup, params, sausage). The older browser Petri Dish is a separate historical simulator, not the new research engine.

The [reference JSON](examples/sausage-s06.json) and [new Evoset](examples/sausage-s06.evoset) use S06 ecology and the previously derived rectangular widths, total mutation probability and absolute shoulder probability. Defaults use this sausage with radius 5; the reference uses radius 4. The shoulder share conditional on a copying error is shoulderHeight/height = 22.41536%. Unlike the previous prototype, no common rectangle is chosen for a whole replication; joint mutation probabilities change. Extreme tails remain truncated.

## Run and test

```sh
node --test test/*.test.cjs
node run.cjs --config examples/sausage-s06.evoset --ticks 1000 --seed smoke
node evo-test.cjs --config examples/sausage-s06.json --id 1 --out run-01.json
```

The ordinary CLI outputs pooled 500-tick windows. The evolutionary runner uses the research score (final five average lifespans), tracks sustained hatches, and preserves every tick's births, attempts and population, along with window counts and effective settings. Run IDs yield deterministic independent fresh seeds; run each ID 1–70 on the designated compute laptop, without early termination at a hatch. For a preliminary 10-population screen use IDs 1–10. Do not mix the pilot or prior engine versions into the new sample. See the [results project](https://github.com/RusticCampfire/evo-dish-results) for the frozen reference and plan.

Counters distinguish coefficientCopies (including zero), eligibleCopies (nonzero), coreDraws/shoulderDraws (selected mutation events) and coreMutations/shoulderMutations (actual numerical changes). The latter sum to mutations. No random mutation draw occurs on failed divisions.
