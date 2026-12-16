import { RARITY_WEIGHTS, SEASONS, STAT_NAMES } from "./companion.js";

export function estimateAttempts(target, season = "april") {
  const { species, eyes, hats } = SEASONS[season];
  let probability = 1;
  if (target.species) probability /= species.length;
  if (target.rarity) probability *= RARITY_WEIGHTS[target.rarity] / 100;
  if (target.eye) probability /= eyes.length;
  if (target.hat) {
    const common = target.rarity ? Number(target.rarity === "common") : RARITY_WEIGHTS.common / 100;
    probability *= (target.hat === "none" ? common : 0) + (1 - common) / hats.length;
  }
  if (target.shiny !== undefined) probability *= target.shiny ? 0.01 : 0.99;
  if (target.peak) probability /= STAT_NAMES.length;
  if (target.dump) probability /= STAT_NAMES.length - (target.peak ? 1 : 0);
  return Math.round(1 / probability);
}

function formatTime(seconds) {
  if (seconds < 60) return Math.round(seconds) + "s";
  const minutes = Math.floor(seconds / 60);
  const secs = Math.round(seconds % 60);
  return minutes + "m " + secs + "s";
}

function formatRate(rate) {
  if (rate >= 1_000_000) return (rate / 1_000_000).toFixed(1) + "M/s";
  if (rate >= 1_000) return (rate / 1_000).toFixed(1) + "k/s";
  return rate.toFixed(1) + "/s";
}

export function formatProgress(attempts, elapsed, expected, workers) {
  const elapsedSec = Math.max(1, elapsed) / 1000;
  const rate = attempts / elapsedSec;

  if (attempts >= expected) {
    return `Still searching... ${formatTime(elapsedSec)} | ${formatRate(rate)} | taking longer than usual`;
  }

  const remaining = (expected - attempts) / rate;
  return `Searching... ${formatTime(elapsedSec)} | ${formatRate(rate)} | ~${formatTime(remaining)} left`;
}
