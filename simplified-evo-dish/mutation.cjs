"use strict";

function draw(probability, random) {
  return probability === 1 || (probability > 0 && random.unit() < probability);
}

function displace(value, width, random) {
  const updated = value * (1 + (2 * random.unit() - 1) * width);
  if (Number.isFinite(updated)) return updated;

  // Sample the representable part of the same interval on numerical overflow.
  const bound = Number.MAX_VALUE / Math.abs(value);
  const low = Math.max(1 - width, -bound);
  const high = Math.min(1 + width, bound);
  const u = random.unit();
  const finite = value * ((1 - u) * low + u * high);
  return Number.isFinite(finite) ? finite : Math.sign(finite) * Number.MAX_VALUE;
}

function copyGenome(genes, height, width, random, counts) {
  const copy = {...genes};
  const names = Object.keys(copy);
  counts.copies += names.length;
  for (const name of names) {
    const value = copy[name];
    if (value === 0) continue;
    counts.eligible++;
    if (draw(height, random)) {
      const updated = displace(value, width, random);
      counts.draws++;
      counts.changes += Number(updated !== value);
      copy[name] = updated;
    }
  }
  return copy;
}

function replicate(genes, mutation, mutateParent, random, stats) {
  // The draw belongs to the division. Copies made by that division share
  // the conditions, and every eligible coefficient draws its own error.
  const exploration = draw(mutation.explorationProbability, random);
  const height = exploration ? mutation.explorationHeight : mutation.normalHeight;
  const width = exploration ? mutation.explorationWidth : mutation.normalWidth;
  const counts = {copies:0, eligible:0, draws:0, changes:0};
  const child = copyGenome(genes, height, width, random, counts);
  const parent = mutateParent ? copyGenome(genes, height, width, random, counts) : genes;
  stats.coefficientCopies += counts.copies;
  stats.eligibleCopies += counts.eligible;
  stats.mutations += counts.changes;
  if (exploration) {
    stats.explorationReplications++;
    stats.explorationEligibleCopies += counts.eligible;
    stats.explorationDraws += counts.draws;
    stats.explorationMutations += counts.changes;
    stats.multiErrorExplorationReplications += Number(counts.draws >= 2);
  } else {
    stats.normalReplications++;
    stats.normalEligibleCopies += counts.eligible;
    stats.normalDraws += counts.draws;
    stats.normalMutations += counts.changes;
  }
  return {child, parent};
}

module.exports = {replicate};
