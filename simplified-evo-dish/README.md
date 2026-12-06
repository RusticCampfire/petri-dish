# Evo Dish v0.4.0 — headless research engine

Node.js 22 or newer; no dependencies. The current model is the tested two-regime engine adopted from the standalone test kit. No browser UI is provided.

## Inheritance

Each successful division selects Normal or Exploration once. Each nonzero coefficient independently draws a copying error at the selected height, and, on error, independently samples a signed uniform relative displacement at the selected width. Zero stays zero. Failed divisions do not select a regime. The default reference retains the parent's genotype; optional parent recopying shares the division's regime and uses independent draws from the original coefficients.

| Parameter | Meaning |
|---|---|
| explorationProbability | Probability of Exploration per successful division |
| normalHeight | Copying error probability per coefficient under Normal |
| normalWidth | Signed relative displacement half-width under Normal |
| explorationHeight | Copying error probability per coefficient under Exploration |
| explorationWidth | Signed relative displacement half-width under Exploration |

On a copying error, x becomes x * (1 + (2U - 1) * width), with U uniform on [0,1). The three probability controls lie in [0,1]; both widths must be positive. Overflow is handled by sampling the representable portion of the displacement interval.

For exploration probability p, Normal height hN and Exploration height hX, the marginal normal and exploration error probabilities are (1-p)hN and phX; two eligible coefficients both receive exploration errors with probability phX².

## Configuration

Only Evoset v3 or native JSON with schemaVersion 3 and a mutation object is accepted by the file loader. Earlier schemas are not compatible.

[examples/s06.evoset](examples/s06.evoset) is the tested S06 reference, radius 4, Exploration height 0.75 and Exploration probability 0.0068465955693014805. The standalone kit's generic defaults retain radius 5 and Exploration height 0.5; use the explicit S06 preset for reference experiments.

## Running

```sh
node --test test/*.test.cjs
node run.cjs --config examples/s06.evoset --ticks 2000 --seed first-population
node evo-test.cjs --config examples/s06.evoset --id 1 --seed first-population --ticks 50000 --out first-population.json
```

run.cjs reports pooled 500-tick counts and population summaries. Its historical --mixing flag and mixingProbability setting represent free environmental stirring, not an inherited movement action. The evolutionary runner saves every tick's births, attempts and population, the first sustained hatch, and final efficiency over five estimated mean lifespans. A sustained hatch requires two consecutive full 500-tick windows at or above 70%, both ending at tick 5000 or later.

Use --after-hatch 10000 to stop 10,000 ticks after hatch, **bounded by the total --ticks limit**. For fresh independent populations supply distinct explicit seeds; the evolutionary runner's omitted seed is deterministic from the run ID. The runner does not overwrite existing output. No checkpoint/resume CLI is included.

Results are written locally, not committed to this repository. Historical study files and datasets are intentionally excluded.
