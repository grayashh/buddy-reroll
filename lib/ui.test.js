import { expect, it } from "bun:test";
import { createTestApp } from "tui";
import { createPicker } from "../ui.js";
import { rollFromSeed, validateTarget } from "./companion.js";

function picker({ dryRun = false, search, broken = false } = {}) {
  const writes = [], exits = [], targets = [];
  const options = createPicker({
    seasons: ["april", "winter"], initial: "winter", dryRun,
    getSeason(season) {
      if (broken && season === "winter") throw new Error("Unsupported build");
      const currentRoll = rollFromSeed(42, season);
      return {
        currentRoll, direct: true, notice: "Confirm /bin/claude", restoreLabel: "Restore original",
        apply(found) { writes.push(found); return "Saved"; },
        restore() { writes.push("restore"); return "Restored"; },
        async search(target, report, signal) {
          validateTarget(target, season);
          targets.push(target);
          if (search) return search(target, report, signal);
          return { result: { ...currentRoll, ...target }, seed: targets.length };
        },
      };
    },
  }, action => exits.push(action?.()));
  const app = createTestApp({ ...options, columns: 90, rows: 24 });
  const press = (...keys) => keys.forEach(key => app.press(key));
  const screen = () => app.screen().join("\n");
  return { app, press, screen, writes, targets, exits };
}

it("renders live eyes, hat, species, rarity and per-season drafts at narrow and wide widths", () => {
  const { app, press, screen } = picker();
  expect(screen()).toMatch(/Current.*Preview/);
  press("right", "down", "right", "down", "left", "down", "right", "down", "right");
  expect(screen()).toContain("Husky");
  expect(screen()).toContain("Yak");
  expect(screen()).toContain("✻ w ✻");
  expect(screen()).toContain("[_]o");
  expect(screen()).toContain("Rare ✦ Shiny");
  press("tab");
  expect(screen()).toContain("[April 2026]");
  expect(screen()).toContain("Turtle");
  press("tab");
  app.resize(48, 18);
  expect(screen()).toContain("Yak");
  expect(screen()).toContain("✻ w ✻");
  press("c");
  expect(screen()).toContain("Husky");
  press("escape");
  expect(screen()).toContain("Yak");
});

it("enforces common hats and distinct stats and supports clearing a constraint", () => {
  const { press, screen, targets } = picker();
  press("down", "left", "down", "down", "right");
  expect(screen()).toContain("Common has no hats");
  press("down", "down", "right", "down", "right", "up", "left", "enter");
  expect(targets[0]).toMatchObject({ rarity: "common", hat: "none", dump: "PATIENCE" });
  expect(Object.hasOwn(targets[0], "peak")).toBe(false);
});

it("supports rerolling the same appearance, retrying and explicitly saving only the final roll", async () => {
  const { press, screen, writes, exits, app } = picker();
  press("enter");
  expect(screen()).toContain("Already matches");
  press("r");
  await Promise.resolve();
  expect(screen()).toContain("Result");
  press("r");
  await Promise.resolve();
  press("enter", "enter");
  expect(screen()).toContain("Confirm /bin/claude");
  app.resize(37, 12);
  press("y");
  expect(writes).toEqual([]);
  app.resize(100, 24);
  press("n", "s", "y");
  expect(writes.map(w => w.seed)).toEqual([2]);
  expect(exits).toEqual(["Saved"]);
});

it("cancels workers and ignores a result arriving after Escape", async () => {
  let signal, resolve;
  const { press, screen, writes } = picker({ search(target, report, s) {
    signal = s;
    report(50, 100, 1000);
    return new Promise(done => { resolve = done; });
  } });
  press("right", "enter");
  expect(screen()).toContain("Searching");
  press("escape");
  expect(signal.aborted).toBe(true);
  resolve({ result: rollFromSeed(42, "winter") });
  await Bun.sleep(0);
  expect(screen()).toContain("Preview");
  expect(writes).toEqual([]);
});

it("does not allow either save or restore during a dry run", async () => {
  const { press, screen, writes } = picker({ dryRun: true });
  press("u", "y", "r");
  await Promise.resolve();
  press("enter", "y", "s", "y");
  expect(screen()).toContain("Nothing saved");
  expect(writes).toEqual([]);
});

it("keeps April available when Winter fails and requires confirmation for restore", () => {
  const { press, screen, writes } = picker({ broken: true });
  expect(screen()).toContain("Unsupported build");
  press("tab", "u", "escape", "y");
  expect(writes).toEqual([]);
  press("u", "y");
  expect(writes).toEqual(["restore"]);
});
