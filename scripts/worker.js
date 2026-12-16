import { parentPort, workerData } from "node:worker_threads";
import { fnv1a, rollFromSeed } from "../lib/companion.js";

// Every worker visits a disjoint part of the 32-bit space, starting at a
// random offset. Pass only the hashed prefix to the worker, never the UUID.
const { season, target, start, index, count, prefixHash } = workerData;
let attempts = 0;
for (let i = index; i < 2 ** 32; i += count) {
  const candidate = (start + i) >>> 0;
  const seed = season === "winter" ? fnv1a(candidate.toString(16).padStart(8, "0"), prefixHash) : candidate;
  attempts++;
  if (rollFromSeed(seed, season, target)) {
    parentPort.postMessage({ candidate, attempts });
    break;
  }
  if (attempts % 500_000 === 0) parentPort.postMessage({ attempts });
  if (i + count >= 2 ** 32) parentPort.postMessage({ attempts, exhausted: true });
}
