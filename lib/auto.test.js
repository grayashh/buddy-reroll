import { afterEach, beforeEach, expect, it } from "bun:test";
import { spawnSync } from "node:child_process";
import {
  appendFileSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync,
  rmSync, statSync, symlinkSync, unlinkSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { digest, WINTER_SALT } from "./winter.js";
import { editShell, shellBlock } from "./shell.js";

let dir, command, versions, config, env, record, entry, rc;
const salt = "buddy-reroll-wdeadbeef";
const original = "export USER_SETTING=kept";
const write = (path, value) => writeFileSync(path, JSON.stringify(value), { mode: 0o600 });
const read = path => JSON.parse(readFileSync(path, "utf8"));
const fixture = (version, value) => Buffer.from("\x7fELF" + version +
  " (Claude Code) cc-plugin-buddy buddies.json april-2026 winter-2026 friend-2026-401 " + value);

function run(...args) {
  const result = spawnSync(process.execPath, [entry, ...args], { env, encoding: "utf8", timeout: 5000 });
  if (result.error || result.status !== 0) throw new Error(result.stderr || result.error?.message);
  return result.stdout.trim();
}

function update(version, value = WINTER_SALT) {
  const path = join(versions, version);
  writeFileSync(path, fixture(version, value), { mode: 0o700 });
  if (existsSync(command)) unlinkSync(command);
  symlinkSync(path, command);
  return path;
}

beforeEach(() => {
  // A separate process keeps both the real home directory and PATH untouched.
  dir = mkdtempSync(join(realpathSync(tmpdir()), "buddy's auto "));
  const lib = join(dir, "lib/node_modules/buddy-reroll/lib");
  mkdirSync(lib, { recursive: true });
  for (const module of ["auto", "install", "launcher", "hooks", "shell", "winter", "companion", "runtime", "storage"]) {
    copyFileSync(new URL("./" + module + ".js", import.meta.url), join(lib, module + ".js"));
  }
  entry = join(lib, "../index.js");
  writeFileSync(entry, `
    import { runAuto, syncWinter } from "./lib/auto.js";
    import { unlinkSync } from "node:fs";
    const [action] = process.argv.slice(2);
    if (action === "simulate") {
      syncWinter((source, salt, options) => {
        if (process.env.RACE) unlinkSync(process.env.RACE);
        options.beforeSwap();
        console.log(source.version + " " + salt);
      });
    } else console.log(runAuto([action]) ?? "");
  `);
  rc = join(dir, ".bashrc");
  record = join(dir, ".buddy-reroll-winter.json");
  writeFileSync(rc, original, { mode: 0o600 });
  versions = join(dir, "versions");
  mkdirSync(versions);
  command = join(dir, "claude");
  const path = update("2.1.355", salt);
  const backup = join(versions, ".2.1.355.buddy-reroll-2.1.355");
  mkdirSync(backup);
  write(join(backup, "state.json"), { path, version: "2.1.355", installed: digest(readFileSync(path)) });
  config = join(dir, ".claude");
  mkdirSync(join(config, "cc-plugin-buddy"), { recursive: true });
  write(join(config, ".claude.json"), { oauthAccount: { accountUuid: "test" } });
  const account = { hatches: { "winter-2026": {} } };
  write(join(config, "cc-plugin-buddy/buddies.json"), { accounts: { test: account, other: account } });
  env = { HOME: dir, PATH: dir + ":/bin:/usr/bin", SHELL: "/bin/bash", CLAUDE_CONFIG_DIR: config };
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

it("enrolls once, remembers the exact choice and removes just its block", () => {
  expect(run("on")).toContain("enabled");
  const contents = readFileSync(rc, "utf8");
  run("on");
  expect(readFileSync(rc, "utf8")).toBe(contents);
  expect(statSync(record).mode & 0o777).toBe(0o600);
  expect(read(record).salt).toBe(salt);
  appendFileSync(rc, "\n# later edit");
  run("off");
  expect(readFileSync(rc, "utf8")).toBe(original + "\n# later edit");
  expect(existsSync(record)).toBe(false);
  expect(run("status")).toContain("off");
});

it("checks a later stock build once and skips unchanged, downgraded and unrelated launchers", () => {
  run("on");
  expect(run("simulate")).toBe("");
  update("2.1.999");
  expect(run("simulate")).toBe("2.1.999 " + salt);
  expect(read(record).version).toBe("2.1.999");
  expect(run("simulate")).toBe("");
  update("2.1.356");
  expect(run("simulate")).toBe("");
  env.CLAUDE_BINARY_PATH = join(dir, "other");
  expect(run("simulate")).toBe("");
});

it("skips account switches, old hooks and modified releases and checks enrollment again before save", () => {
  run("on");
  update("2.1.356");
  const login = join(config, ".claude.json");
  write(login, { oauthAccount: { accountUuid: "other" } });
  expect(run("simulate")).toBe("");
  write(login, { oauthAccount: { accountUuid: "test" } });
  write(join(config, "settings.json"), { hooks: { SessionStart: ["npx buddy-reroll --apply-hook"] } });
  expect(run("simulate")).toBe("");
  write(join(config, "settings.json"), {});
  update("2.1.357", salt);
  expect(() => run("simulate")).toThrow(/modified/);
  expect(read(record).version).toBe("2.1.355");
  expect(run("simulate")).toBe("");
  expect(run("status")).toContain("Skipped 2.1.357");
  update("2.1.358");
  env.RACE = record;
  expect(() => run("simulate")).toThrow(/settings changed/);
});

it("does not source a symlink, overwrite user-edited blocks or update the roll on an invalid file", () => {
  unlinkSync(rc);
  symlinkSync(entry, rc);
  expect(() => run("on")).toThrow(/startup file/);
  expect(existsSync(record)).toBe(false);
  unlinkSync(rc);
  run("on");
  const modified = readFileSync(rc, "utf8").replace("auto sync", "auto status");
  writeFileSync(rc, modified);
  expect(run("off")).toContain("inactive shell block");
  expect(existsSync(record)).toBe(false);
  expect(readFileSync(rc, "utf8")).toBe(modified);
});

for (const shell of ["bash", "zsh"]) {
  if (!existsSync("/bin/" + shell)) continue;
  it(shell + " forwards arguments, stdin and exit status after failed sync and preserves user functions", () => {
    writeFileSync(join(versions, "2.1.355"), '#!/bin/sh\nprintf "%s\\n" "$@"\ncat\nexit 7\n');
    writeFileSync(entry, "echo ignore; exit 1");
    writeFileSync(record, "{}");
    const block = shellBlock({ command, runtime: "/bin/sh", cli: entry, shell }, record);
    editShell(rc, block);
    const invoke = script => spawnSync("/bin/" + shell, ["-c", script], { env, encoding: "utf8", input: "stdin" });
    const result = invoke('source "$HOME/.bashrc"; claude "one two" "three"');
    expect(result.status).toBe(7);
    expect(result.stdout).toBe("one two\nthree\nstdin");
    expect(invoke('function claude { echo old; }; source "$HOME/.bashrc"; claude').stdout).toBe("old\n");
  });
}
