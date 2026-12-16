import { Worker } from "node:worker_threads";
import { availableParallelism } from "node:os";
import { randomInt } from "node:crypto";
import { estimateAttempts } from "./estimator.js";
import { fnv1a, matches, rollFromSeed, validateTarget, winterSalt, WINTER_PREFIX } from "./companion.js";

const SPACE = 2 ** 32;

export async function parallelBruteForce(accountId, target, onProgress, signal, season) {
  validateTarget(target, season);
  const expected = estimateAttempts(target, season);
  const count = Math.min(availableParallelism(), 8, Math.ceil(expected / 50_000));
  const start = randomInt(SPACE);
  const started = Date.now();
  const prefixHash = fnv1a(accountId + WINTER_PREFIX);

  return new Promise((resolve, reject) => {
    const workers = [];
    const attempts = Array(count).fill(0);
    let finished = false;
    let exhausted = 0;
    const cancel = () => finish(reject, new Error("Cancelled"));
    const timer = setTimeout(() => finish(reject, new Error("Search timed out. Try fewer constraints.")), 600_000);

    function finish(callback, value) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
      for (const worker of workers) worker.terminate();
      callback(value);
    }

    if (signal?.aborted) return cancel();
    signal?.addEventListener("abort", cancel, { once: true });

    for (let i = 0; i < count; i++) {
      let worker;
      try {
        worker = new Worker(new URL("../scripts/worker.js", import.meta.url), {
          workerData: { season, target, start, index: i, count, prefixHash },
        });
      } catch (err) {
        return finish(reject, err);
      }
      workers.push(worker);
      let done = false;
      worker.on("message", (msg) => {
        if (finished) return;
        attempts[i] = msg.attempts;
        const checked = attempts.reduce((a, b) => a + b, 0);
        const elapsed = Date.now() - started;
        try {
          onProgress?.(checked, elapsed, expected, count);
          if (msg.exhausted) {
            done = true;
            if (++exhausted === count) finish(reject, new Error("No matching roll found."));
          } else if (msg.candidate !== undefined) {
            const salt = season === "winter" ? winterSalt(msg.candidate) : null;
            const seed = salt ? fnv1a(accountId + salt) : msg.candidate;
            const result = rollFromSeed(seed, season);
            if (!matches(result, target)) throw new Error("Worker returned a mismatched roll.");
            finish(resolve, { seed, salt, result, checked, elapsed, workers: count });
          }
        } catch (error) {
          finish(reject, error);
        }
      });
      worker.on("error", err => finish(reject, err));
      worker.on("exit", code => {
        if (!done && !finished) finish(reject, new Error(`Search worker exited unexpectedly (${code}).`));
      });
    }
  });
}
