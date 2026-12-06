# Evo Dish

A minimal evolutionary research model. Entities share a hexagonal environment, acquire food, maintain themselves, grow and reproduce. The current model studies the evolution of reproduction under two stochastic copying regimes.

**Current engine: v0.4.0 (headless, Node.js 22+).**

- [Engine and usage](simplified-evo-dish/README.md)
- [Model specification](SPECIFICATION.md)
- [Reference S06 Evoset](simplified-evo-dish/examples/s06.evoset)
- [GitHub Pages](https://rusticcampfire.github.io/petri-dish/) — placeholder only; the browser interface is not currently maintained.

Run locally:

```sh
cd simplified-evo-dish
node --test test/*.test.cjs
node run.cjs --config examples/s06.evoset --ticks 2000 --seed first-population
node evo-test.cjs --config examples/s06.evoset --id 1 --ticks 50000 --seed first-population --out run-01.json
```

The repository contains source code, specifications, presets and tests, not experimental result datasets. Previous engine and browser versions remain in Git history.
