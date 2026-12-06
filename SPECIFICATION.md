# Evo Dish — model specification

The current research model isolates the evolution of reproduction. The living project specification is maintained in [Evo dish](https://docs.google.com/document/d/12hA4m_78peEYwzJ9oAWqE6TUcwmCMj9ELT81kWjnMMc/edit). This file describes the executable v0.4.0 engine.

## Space and entities

A finite hexagonal grid of radius R contains 1 + 3R(R + 1) hexes. Multiple entities may occupy one hex; body mass occupies no grid space. Mass M determines surface S = 2 sqrt(pi M). Stored energy capacity is proportional to mass; the minimum viable mass is 1% of the initial founder mass.

Food income is independent across hexes and ticks, gamma-distributed by configured mean and standard deviation (zero mean yields zero; zero deviation yields constant food). Food accumulates. Entities sharing a hex feed simultaneously: their intake demand is limited by surface and energy headroom, with scarce food allocated proportionally to surface subject to individual demand caps. Food yields stored energy. Dead bodies and mass lost in division return to the local food stock at finalization.

## Tick sequence

1. Sudden death.
2. Free environmental stirring: each survivor independently has a fixed probability of displacement to one uniformly selected valid neighbor.
3. Food income.
4. Simultaneous feeding.
5. Mandatory persistence: mass-dependent energy cost plus one connection charge; inability to pay is fatal.
6. Reproduction: attempt with probability sigmoid(b + wE E), using raw energy after persistence. Division requires sufficient energy, both products at or above minimum mass and both energy stores within capacity. The reproduction fee is paid, division mass loss is recycled, and remaining mass and energy split by offspring share.
7. Growth: adults that did not reproduce successfully independently attempt growth with fixed probability. Gain gM costs gM × foodPerMass × energyPerFood × (1 + growthSpread).
8. Finalization: newborns and recycled food become available next tick.

Failed growth or reproduction spends the lesser of available energy and failedAttemptFraction times the reference full action cost. There are no waste, excretion, shrinking, heritable movement or genetic switch mechanisms.

## Inheritance

The two inherited coefficients b and wE determine one reproduction decision. Each successful division independently chooses one copying regime; Normal and Exploration have separate error probabilities and relative uniform widths. All coefficients share the regime, not the individual error draw or step. See [engine documentation](simplified-evo-dish/README.md) for all five parameters. No global cycle or designer-defined functional mutation groups.

## Reference and research

The exact S06 configuration is [the schema-3 Evoset](simplified-evo-dish/examples/s06.evoset). The generic defaults are not the S06 preset. Record engine commit, settings, seeds, outcomes and stopping criteria. Use fixed horizons and matched seeds for controlled comparisons; do not treat repeated identical runs as independent populations. Report sustained hatches, time to hatch, final lifespan-window efficiency, survival and reproductive output separately.

The code's mixingProbability and moves names are legacy implementation identifiers for stirring.
