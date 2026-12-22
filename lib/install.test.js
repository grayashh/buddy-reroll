import { afterEach, beforeEach, expect, it } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { swapVerified, installWinter, winterBackup } from "./install.js";
import { digest, WINTER_SALT } from "./winter.js";

let dir, source, staged, previous, oldOverride;
const sha = path => digest(readFileSync(path));
const noop = () => {};
const swap = (verify, beforeSwap = noop) => swapVerified(source, staged, previous, sha(staged), verify, beforeSwap);

beforeEach(() => {
  dir = mkdtempSync(join(realpathSync(tmpdir()), "buddy-swap-"));
  const path = join(dir, "claude");
  staged = join(dir, "staged");
  previous = join(dir, "previous");
  writeFileSync(path, "last working roll", { mode: 0o755 });
  writeFileSync(staged, "new roll", { mode: 0o755 });
  oldOverride = process.env.CLAUDE_BINARY_PATH;
  process.env.CLAUDE_BINARY_PATH = path;
  source = { path, digest: sha(path), version: "2.1.353" };
});

afterEach(() => {
  if (oldOverride === undefined) delete process.env.CLAUDE_BINARY_PATH;
  else process.env.CLAUDE_BINARY_PATH = oldOverride;
  rmSync(dir, { recursive: true, force: true });
});

it("checks both the staged and installed versions", () => {
  const checks = [];
  swap(path => checks.push(path));
  expect(checks).toEqual([staged, source.path]);
  expect(readFileSync(source.path, "utf8")).toBe("new roll");
  expect(existsSync(previous)).toBe(false);
});

it("keeps the prior roll when staging fails or the account changes", () => {
  const fail = () => { throw new Error("stop"); };
  expect(() => swap(fail)).toThrow("stop");
  expect(() => swap(noop, fail)).toThrow("stop");
  expect(sha(source.path)).toBe(source.digest);
  expect(existsSync(previous)).toBe(false);
});

it("automatically rolls back a failed installed launch to the last working roll", () => {
  expect(() => swap(path => {
    if (path === source.path) throw new Error("launch failed");
  })).toThrow("Restored the previous executable");
  expect(sha(source.path)).toBe(source.digest);
  expect(existsSync(previous)).toBe(false);
});

it("never rolls back over a concurrent update", () => {
  expect(() => swap(path => {
    if (path === source.path) {
      const update = join(dir, "updated");
      writeFileSync(update, "new version");
      renameSync(update, path);
    }
  })).toThrow("Previous file retained");
  expect(readFileSync(source.path, "utf8")).toBe("new version");
  expect(sha(previous)).toBe(source.digest);
});

it("refuses swapped targets, updated files, changed stages and legacy patches", () => {
  expect(() => swap(path => writeFileSync(path, "other"))).toThrow("Staged executable changed");
  expect(() => installWinter({ ...source, legacyPatch: true }, null)).toThrow("Legacy changes");
  const launcher = join(dir, "launcher");
  symlinkSync(staged, launcher);
  process.env.CLAUDE_BINARY_PATH = launcher;
  expect(() => swap(noop)).toThrow("active claude command changed");
  process.env.CLAUDE_BINARY_PATH = source.path;
  expect(sha(source.path)).toBe(source.digest);
  writeFileSync(source.path, "updated");
  expect(() => swap(noop)).toThrow("Claude Code changed");
});

it("refuses missing, stale, linked and damaged original backups without running them", () => {
  const restore = () => installWinter(source, null, { restore: true });
  const { dir: folder, original, record } = winterBackup(source);
  expect(restore).toThrow("No matching original");
  mkdirSync(folder, { mode: 0o700 });
  expect(restore).toThrow("No trusted Winter backup");
  const meta = { path: source.path, version: source.version, original: "wrong", installed: source.digest };
  writeFileSync(record, JSON.stringify({ ...meta, version: "2.1.352" }));
  expect(restore).toThrow("different installation");
  writeFileSync(record, JSON.stringify(meta));
  expect(restore).toThrow("missing");
  symlinkSync(staged, original);
  expect(restore).toThrow("user-owned");
  rmSync(original);
  writeFileSync(original, Buffer.concat([Buffer.from([0x7f, 0x45, 0x4c, 0x46]),
    Buffer.from(`2.1.353 (Claude Code) cc-plugin-buddy buddies.json april-2026 winter-2026 friend-2026-401 ${WINTER_SALT}`)]));
  expect(restore).toThrow("did not pass verification");
  expect(sha(source.path)).toBe(source.digest);
});

it("rejects concurrent writers and keeps each version's backup separate", () => {
  const { dir: folder } = winterBackup(source);
  expect(winterBackup({ ...source, version: "2.1.354" }).dir).not.toBe(folder);
  mkdirSync(folder, { mode: 0o700 });
  writeFileSync(join(folder, "lock"), "held");
  expect(() => installWinter(source, null, { restore: true })).toThrow("already locked");
  expect(sha(source.path)).toBe(source.digest);
});
