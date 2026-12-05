"use strict";
// One threshold draw per eligible copy, then one signed uniform displacement.
function copyCoefficient(value, sausage, random, stats) {
  stats.coefficientCopies++;
  if (value === 0) return value;
  stats.eligibleCopies++;
  if (sausage.height === 0) return value;
  const u = random.unit();
  if (u >= sausage.height) return value;
  // shoulderHeight is conditional on mutation; reuse U to avoid an extra draw.
  const shoulder = u < sausage.height * sausage.shoulderHeight;
  const width = shoulder ? sausage.shoulderWidth : sausage.width;
  if (shoulder) stats.shoulderDraws++; else stats.coreDraws++;
  let result;
  // Only retry magnitude on numerical overflow; do not redraw the component.
  do { result = value * (1 + (2 * random.unit() - 1) * width); } while (!Number.isFinite(result));
  if (result !== value) {
    stats.mutations++;
    if (shoulder) stats.shoulderMutations++; else stats.coreMutations++;
  }
  return result;
}
module.exports = {copyCoefficient};
