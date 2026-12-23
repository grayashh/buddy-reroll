import { afterEach, beforeEach, expect, it } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readlinkSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { retireManaged } from "./install.js";
import { digest } from "./winter.js";
import { bundleExecutable, managedRoll, rollPrefix, switchLauncher } from "./launcher.js";

const version = "2.1.355";
let dir, command, original, copy, priorOverride;
beforeEach(() => {
  dir = mkdtempSync(join(realpathSync(tmpdir()), "buddy-launcher-"));
  const versions = join(dir, "versions");
  const bundle = join(versions, "bundles", version + "@build", "claude.app", "Contents", "MacOS");
  mkdirSync(bundle, { recursive: true });
  const path = join(bundle, "claude");
  writeFileSync(path, "stock");
  symlinkSync(path, join(versions, version));
  mkdirSync(join(dir, "bin"));
  command = join(dir, "bin", "claude");
  original = { target: "../versions/" + version, path };
  symlinkSync(original.target, command);
  const managed = join(mkdtempSync(join(dir, "bin", rollPrefix(version))), "claude");
  writeFileSync(managed, "new");
  copy = { target: managed, path: managed };
  priorOverride = process.env.CLAUDE_BINARY_PATH;
  process.env.CLAUDE_BINARY_PATH = command;
});
afterEach(() => {
  if (priorOverride === undefined) delete process.env.CLAUDE_BINARY_PATH;
  else process.env.CLAUDE_BINARY_PATH = priorOverride;
  rmSync(dir, { recursive: true, force: true });
});

function swap(current, next, verify = () => {}, beforeSwap = () => {}) {
  switchLauncher({ command, current, next, verify, beforeSwap, work: mkdtempSync(join(dir, "stage-")) });
}
function update() {
  const other = join(dir, "newer");
  writeFileSync(other, "updated");
  symlinkSync(other, join(dir, "replacement"));
  renameSync(join(dir, "replacement"), command);
  return other;
}

it("identifies the native layout and restores the exact relative link", () => {
  expect(bundleExecutable(command, original.target, version)).toBe(original.path);
  expect(managedRoll({ ...copy, version })).toBe(true);
  expect(managedRoll({ ...copy, version: "2.1.354" })).toBe(false);
  swap(original, copy, path => expect(realpathSync(path)).toBe(copy.path));
  expect(realpathSync(join(dir, "versions", version))).toBe(original.path);
  swap(copy, original);
  expect(readlinkSync(command)).toBe(original.target);
  expect(realpathSync(command)).toBe(original.path);
});

it("rejects mismatched versions, non-native paths and direct links into the app", () => {
  expect(() => bundleExecutable(command, original.target, "2.1.354")).toThrow();
  expect(() => bundleExecutable(command, original.path, version)).toThrow();
  expect(() => bundleExecutable(join(dir, "wrapper"), original.target, version)).toThrow();
  const entry = join(dir, "versions", version);
  rmSync(entry);
  symlinkSync(copy.path, entry);
  expect(() => bundleExecutable(command, original.target, version)).toThrow();
});

it("restores the prior link when the replacement fails to launch", () => {
  expect(() => swap(original, copy, () => { throw new Error("bad launch"); })).toThrow("Restored");
  expect(readlinkSync(command)).toBe(original.target);
});

it("leaves an updater's replacement intact before and after the switch", () => {
  let newer;
  expect(() => swap(original, copy, undefined, () => { newer = update(); })).toThrow("changed before");
  expect(readlinkSync(command)).toBe(newer);
  expect(() => swap({ target: newer, path: newer }, copy, () => { newer = update(); })).toThrow("changed during");
  expect(readlinkSync(command)).toBe(newer);
});

it("retires only the recorded, unchanged private copy after leaving it", () => {
  const source = { path: copy.path, version, digest: digest(Buffer.from("new")) };
  const record = join(dirname(copy.path), "launcher.json");
  writeFileSync(record, JSON.stringify({ command, version, installed: source.digest }));
  swap(original, copy);
  retireManaged(command, source);
  expect(existsSync(copy.path)).toBe(true);
  swap(copy, original);
  writeFileSync(copy.path, "other");
  retireManaged(command, source);
  expect(existsSync(copy.path)).toBe(true);
  writeFileSync(copy.path, "new");
  retireManaged(command, source);
  expect(existsSync(dirname(copy.path))).toBe(false);
  expect(realpathSync(command)).toBe(original.path);
});
