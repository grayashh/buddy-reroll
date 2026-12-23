import { lstatSync, readlinkSync, realpathSync, statSync, unlinkSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isHookInstalled } from "./hooks.js";
import { installWinter, retireManaged, winterBackup } from "./install.js";
import { bundleExecutable, managedRoll } from "./launcher.js";
import { activeLauncherPath, getClaudeConfigDir } from "./runtime.js";
import { editShell, shellBlock, startupFile } from "./shell.js";
import { assertUnchanged, loadProfile, readJson, saveJson } from "./storage.js";
import { inspectWinter, WINTER_SALT } from "./winter.js";

const usage = "Usage: buddy-reroll auto on|off|status|sync";
const statePath = () => join(homedir(), ".buddy-reroll-winter.json");
const validSalt = salt => /^buddy-reroll-w[0-9a-f]{8}$/.test(salt);
const patch = version => Number(/^2\.1\.([1-9]\d*)$/.exec(version)?.[1]);

function state() {
  const path = statePath();
  const info = lstatSync(path, { throwIfNoEntry: false });
  if (!info) return null;
  if (!info.isFile() || info.uid !== process.getuid() || info.nlink !== 1 || info.mode & 0o077) {
    throw new Error(`Expected a private auto state file at ${path}.`);
  }
  const saved = readJson(path);
  const data = saved.data;
  if (data.schema !== 1 || !validSalt(data.salt) || !Number.isSafeInteger(patch(data.version)) ||
      ![data.command, data.versions, data.cli, data.runtime, data.config].every(s => typeof s === "string" && isAbsolute(s)) ||
      !["bash", "zsh"].includes(data.shell) || !data.accountId) {
    throw new Error("Invalid Winter auto state. Check " + path);
  }
  return saved;
}

function checkLink(command) {
  const link = lstatSync(command);
  if (basename(command) !== "claude" || !link.isSymbolicLink() || link.uid !== process.getuid()) {
    throw new Error("Winter auto needs the native claude → versions/<version> launcher.");
  }
  return resolve(dirname(command), readlinkSync(command));
}

function enable() {
  const cli = fileURLToPath(new URL("../index.js", import.meta.url));
  if (!/\/(lib|install\/global)\/node_modules\/buddy-reroll\/index\.js$/.test(cli)) {
    throw new Error("Install globally with npm install -g buddy-reroll@latest before enabling Winter auto.");
  }
  const shell = basename(process.env.SHELL ?? "");
  const rc = startupFile(shell);
  const command = activeLauncherPath();
  if (!command) throw new Error("Cannot find the claude launcher.");
  const entry = checkLink(command);
  const profile = loadProfile();
  if (!profile.winter || isHookInstalled()) throw new Error("Hatch Winter and remove any legacy hook first. See --doctor.");
  const source = inspectWinter(realpathSync(command));
  if (!validSalt(source.salt) || source.legacyPatch) throw new Error("Apply a Winter roll to claude before enabling auto.");
  const meta = readJson(winterBackup(source).record).data;
  const managed = managedRoll(source);
  const original = managed ? resolve(dirname(command), meta.target) : entry;
  if (meta.version !== source.version || meta.installed !== source.digest || basename(original) !== source.version ||
      basename(dirname(original)) !== "versions" || (managed
        ? meta.command !== command || entry !== source.path || dirname(dirname(entry)) !== dirname(command)
        : meta.path !== source.path || entry !== source.path)) {
    throw new Error("Auto needs a verified Winter save on the native versioned launcher.");
  }
  if (managed) bundleExecutable(command, meta.target, source.version);
  const saved = state();
  const data = {
    schema: 1, shell, command, cli, runtime: process.execPath, versions: dirname(original),
    accountId: profile.accountId, config: realpathSync(getClaudeConfigDir()),
    version: source.version, salt: source.salt,
    copy: managed ? { path: source.path, version: source.version, digest: source.digest } : null,
  };
  const block = shellBlock(data, statePath());
  if (saved && (shellBlock(saved.data, statePath()) !== block || saved.data.accountId !== profile.accountId)) {
    throw new Error("Another installation is enrolled. Run buddy-reroll auto off first.");
  }
  assertUnchanged(profile);
  editShell(rc, block);
  try { saveJson(statePath(), data, saved?.raw); }
  catch (err) {
    if (!saved && !lstatSync(statePath(), { throwIfNoEntry: false })) editShell(rc, block, true);
    throw err;
  }
  return `Winter auto enabled in ${rc}. Open a new terminal. New compatible versions will use this roll for all accounts on ${command}.`;
}

function disable(saved) {
  if (!saved) return "Winter auto is already off.";
  if (state()?.raw !== saved.raw) throw new Error("Winter auto settings changed. Retry.");
  unlinkSync(statePath());
  try {
    editShell(startupFile(saved.data.shell), shellBlock(saved.data, statePath()), true);
  } catch (err) {
    return "Winter auto is off. Could not remove the inactive shell block. " + err.message;
  }
  return "Winter auto disabled. Open a new terminal to clear the shell function.";
}

export function autoStatus() {
  const data = state()?.data;
  if (!data) return "Winter auto: off";
  const skipped = data.skipped ? ` Skipped ${data.skipped.version}. See --doctor.` : "";
  return `Winter auto: on (${data.shell}, ${data.command}, last applied ${data.version})` + skipped;
}

function remember(saved, version, salt) {
  const { command, copy: previous } = saved.data;
  const path = realpathSync(command);
  let copy = null;
  if (managedRoll({ path, version })) {
    const meta = readJson(winterBackup({ path, version }).record).data;
    if (meta.command !== command || meta.version !== version) throw new Error("Launcher changed after save.");
    copy = { path, version, digest: meta.installed };
  }
  saveJson(statePath(), { ...saved.data, version, salt, copy, skipped: undefined }, saved.raw);
  if (previous && previous.version !== version && copy) retireManaged(command, previous);
}

// Follow only a forward move of this user's enrolled versions/<version> link.
// An unchanged launcher takes a readlink and a small JSON read, no binary scan.
export function syncWinter(install = installWinter) {
  const saved = state();
  if (!saved) return;
  const data = saved.data;
  const command = activeLauncherPath();
  if (command !== data.command) return;
  const entry = checkLink(command);
  const version = basename(entry);
  if (dirname(entry) !== data.versions || !(patch(version) > patch(data.version))) return;
  if (realpathSync(getClaudeConfigDir()) !== data.config) return;
  const profile = loadProfile();
  if (profile.accountId !== data.accountId || !profile.winter || isHookInstalled()) return;
  const path = realpathSync(command);
  if (entry !== path && bundleExecutable(command, entry, version) !== path) throw new Error("Unexpected Claude update path.");
  // Do not rescan a large incompatible executable on every launch. A new
  // binary or an updated buddy-reroll implementation gets a fresh check.
  const file = statSync(path);
  const identity = [file.dev, file.ino, file.size, file.mtimeMs, statSync(fileURLToPath(import.meta.url)).mtimeMs].join("/");
  if (data.skipped?.version === version && data.skipped.identity === identity) return;
  let source;
  try {
    source = inspectWinter(path);
    if (source.version !== version || source.legacyPatch || source.salt !== WINTER_SALT) {
      throw new Error("Winter auto skipped a modified or mismatched update. Check --doctor.");
    }
  } catch (err) {
    if (!err.code) saveJson(statePath(), { ...data, skipped: { version, identity } }, saved.raw);
    throw err;
  }
  install(source, data.salt, {
    beforeSwap() {
      assertUnchanged(profile);
      if (state()?.raw !== saved.raw || isHookInstalled()) throw new Error("Winter auto settings changed. Skipping.");
    },
  });
  remember(saved, version, data.salt);
  return `Winter roll reapplied to Claude Code ${version}.`;
}

export function runAuto(args) {
  if (args.length !== 1) throw new Error(usage);
  switch (args[0]) {
    case "--help": case "-h": return usage;
    case "status": return autoStatus();
    case "on": return enable();
    case "off": return disable(state());
    case "sync": return syncWinter();
    default: throw new Error(usage);
  }
}

// Exports, dry runs and failed writes never replace the enrolled choice.
export function saveWinter(profile, source, salt) {
  const saved = state();
  const enrolled = saved && saved.data.command === activeLauncherPath();
  const result = installWinter(source, salt, { beforeSwap: () => assertUnchanged(profile) });
  if (!enrolled) return result;
  try {
    if (saved.data.accountId !== profile.accountId || saved.data.config !== realpathSync(getClaudeConfigDir())) {
      return result + " " + disable(saved);
    }
    remember(saved, source.version, salt);
    return result + " Winter auto updated.";
  } catch (err) {
    return result + " Could not update Winter auto. " + err.message;
  }
}

export function restoreWinter(source) {
  const command = activeLauncherPath();
  const result = installWinter(source, null, { restore: true });
  try {
    const saved = state();
    return saved?.data.command === command ? result + " " + disable(saved) : result;
  } catch (err) {
    return result + " Check Winter auto settings. " + err.message;
  }
}
