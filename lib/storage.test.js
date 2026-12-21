import { it, expect, beforeEach, afterEach } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync, readFileSync, symlinkSync, statSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { loadProfile, saveApril, saveJson } from "./storage.js";

let dir, config, path, original, oldDir;
const write = (path, data) => writeFileSync(path, JSON.stringify(data));
const read = path => JSON.parse(readFileSync(path, "utf8"));

beforeEach(() => {
  oldDir = process.env.CLAUDE_CONFIG_DIR;
  dir = mkdtempSync(join(tmpdir(), "buddy-profile-"));
  process.env.CLAUDE_CONFIG_DIR = dir;
  config = join(dir, ".claude.json");
  mkdirSync(join(dir, "cc-plugin-buddy"));
  path = join(dir, "cc-plugin-buddy", "buddies.json");
  original = {
    accounts: {
      a: { active: "winter-2026", hatches: { "winter-2026": {} }, april: { hadCompanion: true, seed: 0 }, extra: 7 },
      b: { april: { hadCompanion: true, seed: 42 } },
    },
    hints: { "april-2026": 1, "winter-2026": 2 },
  };
  write(config, { oauthAccount: { accountUuid: "a" }, companionMuted: true });
  write(path, original);
});

afterEach(() => {
  if (oldDir === undefined) delete process.env.CLAUDE_CONFIG_DIR;
  else process.env.CLAUDE_CONFIG_DIR = oldDir;
  rmSync(dir, { recursive: true, force: true });
});

it("backs up the first seed once and restores only that field after later edits", () => {
  const profile = loadProfile();
  expect(profile.active).toBe("winter");
  expect(profile.winter).toBe(true);
  saveApril(profile, 123);
  saveApril(loadProfile(), 0xffffffff);
  expect(read(profile.backupPath)).toEqual({ accountId: "a", seed: 0 });
  if (process.platform !== "win32") expect(statSync(path).mode & 0o777).toBe(0o600);
  const later = read(path);
  later.accounts.a.active = "april-2026";
  later.accounts.a.hatches["winter-2026"].extra = true;
  write(path, later);
  expect(saveApril(loadProfile(), undefined, { restore: true })).toBe(0);
  later.accounts.a.april.seed = 0;
  expect(read(path)).toEqual(later);
  expect(read(config).companionMuted).toBe(true);
});

it("isolates backups by account", () => {
  const profile = loadProfile();
  saveApril(profile, 23);
  write(config, { oauthAccount: { accountUuid: "b" } });
  expect(() => saveApril(loadProfile(), undefined, { restore: true })).toThrow("No April backup");
  saveApril(loadProfile(), 24);
  expect(read(loadProfile().backupPath).seed).toBe(42);
  expect(read(profile.backupPath).seed).toBe(0);
});

it("refuses stale snapshots and concurrent writers", () => {
  const profile = loadProfile();
  write(path, { ...original, changed: true });
  expect(() => saveApril(profile, 15)).toThrow("changed");
  expect(existsSync(profile.backupPath)).toBe(false);
  expect(() => saveJson(path, {}, profile.raw)).toThrow("changed");
  write(path + ".buddy-reroll.lock", {});
  expect(() => saveApril(loadProfile(), 3)).toThrow();
  expect(read(path).changed).toBe(true);
});

it("refuses a login switch before saving", () => {
  const profile = loadProfile();
  write(config, { oauthAccount: { accountUuid: "b" } });
  expect(() => saveApril(profile, 1)).toThrow("changed");
  expect(read(path)).toEqual(original);
});

it("never falls back to an anonymous account or an arbitrary collection entry", () => {
  write(config, { userID: "a" });
  expect(() => loadProfile()).toThrow("account UUID");
  write(config, { oauthAccount: { accountUuid: "other" } });
  expect(() => loadProfile()).toThrow("signed-in");
});

it("rerolls an existing April seed with hadCompanion=false and restores it after switching seasons", () => {
  const account = original.accounts.a;
  account.april.hadCompanion = false;
  account.active = "april-2026";
  original.hints["april-2026"] = 0;
  write(path, original);
  const profile = loadProfile();
  expect(profile.april).toBe(true);
  expect(profile.active).toBe("april");
  saveApril(profile, 123);
  expect(read(profile.backupPath)).toEqual({ accountId: "a", seed: 0 });
  account.april.seed = 123;
  expect(read(path)).toEqual(original);
  account.active = "winter-2026";
  write(path, original);
  expect(saveApril(loadProfile(), undefined, { restore: true })).toBe(0);
  account.april.seed = 0;
  expect(read(path)).toEqual(original);
});

it("does not create a missing season", () => {
  delete original.accounts.a.april;
  original.accounts.a.hatches = {};
  write(path, original);
  const profile = loadProfile();
  expect(profile.winter).toBe(false);
  expect(() => saveApril(profile, 10)).toThrow("No valid saved April seed");
  expect(existsSync(profile.backupPath)).toBe(false);
  expect(read(path)).toEqual(original);
});

it("rejects invalid saved seeds even if April is active", () => {
  original.accounts.a.active = "april-2026";
  for (const april of [null, [], {}, { seed: -1 }, { seed: 2 ** 32 }, { seed: 1.5 }, { seed: "42", hadCompanion: true }]) {
    original.accounts.a.april = april;
    write(path, original);
    const profile = loadProfile();
    expect(profile.april).toBe(false);
    expect(() => saveApril(profile, 10)).toThrow("No valid saved April seed");
    expect(() => saveApril(profile, undefined, { restore: true })).toThrow("No valid saved April seed");
    expect(existsSync(profile.backupPath)).toBe(false);
    expect(read(path)).toEqual(original);
  }
});

it("fails closed on malformed JSON and invalid backups", () => {
  const profile = loadProfile();
  write(profile.backupPath, { accountId: "b", seed: 5 });
  expect(() => saveApril(profile, 26)).toThrow("Invalid April backup");
  expect(read(path)).toEqual(original);
  writeFileSync(path, "invalid");
  expect(() => loadProfile()).toThrow("Invalid JSON");
  expect(readFileSync(path, "utf8")).toBe("invalid");
});

it("refuses to replace symlinks", () => {
  const symlink = join(dir, "link");
  symlinkSync(path, symlink);
  expect(() => saveJson(symlink, {}, loadProfile().raw)).toThrow("symlink");
  expect(read(path)).toEqual(original);
});

for (const bad of [-1, 2 ** 32, 1.5, null, "0"]) {
  it(`rejects invalid seeds: ${JSON.stringify(bad)}`, () => {
    expect(() => saveApril(loadProfile(), bad)).toThrow("Invalid April seed");
    expect(read(path)).toEqual(original);
  });
}
