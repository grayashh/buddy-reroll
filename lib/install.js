import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync, closeSync, constants, copyFileSync, linkSync, lstatSync, mkdirSync,
  mkdtempSync, openSync, readlinkSync, readSync, renameSync, rmdirSync, rmSync, unlinkSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import { activeBinaryPath, activeLauncherPath } from "./runtime.js";
import { bundleExecutable, managedRoll, rollPrefix, switchLauncher, usesLauncher } from "./launcher.js";
import { readJson, saveJson } from "./storage.js";
import { exportWinter, inspectWinter, WINTER_SALT } from "./winter.js";

const copy = (from, to) => copyFileSync(from, to, constants.COPYFILE_EXCL | constants.COPYFILE_FICLONE);
const stat = path => lstatSync(path, { throwIfNoEntry: false });

export function winterBackup(source) {
  if (managedRoll(source)) {
    const dir = dirname(source.path);
    return { dir, record: join(dir, "launcher.json") };
  }
  const dir = join(dirname(source.path), `.${basename(source.path)}.buddy-reroll-${source.version}`);
  return { dir, original: join(dir, "original"), record: join(dir, "state.json") };
}

function fileHash(path) {
  const fd = openSync(path, "r");
  const hash = createHash("sha256");
  const buffer = Buffer.allocUnsafe(1024 * 1024);
  try {
    let n;
    while ((n = readSync(fd, buffer, 0, buffer.length, null))) hash.update(buffer.subarray(0, n));
    return hash.digest("hex");
  } finally {
    closeSync(fd);
  }
}

function owned(path, directory = false) {
  const info = stat(path);
  if (!(directory ? info?.isDirectory() : info?.isFile() && info.nlink === 1) ||
      info.uid !== process.getuid() || (info.mode & 0o6022)) {
    throw new Error(`Expected a user-owned, non-shared ${directory ? "directory" : "file"} at ${path}. Use --output for a separate copy.`);
  }
  return info;
}

function checkTarget(source) {
  if (!["darwin", "linux"].includes(process.platform) || /\.app\/Contents\//i.test(source.path)) {
    throw new Error("Direct saves require a standalone macOS or Linux executable. Use --output for this installation.");
  }
  if (source.legacyPatch) throw new Error("Legacy changes detected. Start with a clean Claude installation or use --output.");
  if (activeBinaryPath() !== source.path) throw new Error("The active claude command changed or uses a wrapper. Check --doctor and CLAUDE_BINARY_PATH.");
  owned(dirname(source.path), true);
  const info = owned(source.path);
  if (!(info.mode & 0o100) || fileHash(source.path) !== source.digest) {
    throw new Error("Claude Code changed or is not executable. Check --doctor and retry.");
  }
  return info.mode & 0o777;
}

function verifyExecutable(path, version, cwd) {
  const opts = { cwd, timeout: 15000, encoding: "utf8", stdio: "pipe",
    env: { PATH: "/usr/bin:/bin", HOME: cwd, CLAUDE_CONFIG_DIR: join(cwd, "profile"),
      DISABLE_AUTOUPDATER: "1", CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1" } };
  if (process.platform === "darwin") {
    execFileSync("/usr/bin/codesign", ["--verify", "--strict", path], opts);
  }
  const banner = execFileSync(path, ["--version"], opts).trim();
  if (banner !== version + " (Claude Code)") throw new Error("Claude Code version verification failed.");
}

// Keep the previous inode through the post-install check. On a later reroll
// this is the user's last working roll, distinct from the first stock backup.
export function swapVerified(source, staged, previous, expected, verify, beforeSwap) {
  verify(staged);
  if (fileHash(staged) !== expected) throw new Error("Staged executable changed during verification.");
  checkTarget(source);
  beforeSwap();
  linkSync(source.path, previous);
  try {
    renameSync(staged, source.path);
  } catch (err) {
    unlinkSync(previous);
    throw err;
  }
  try {
    verify(source.path);
    if (fileHash(source.path) !== expected || activeBinaryPath() !== source.path) {
      throw new Error("Claude Code changed during verification.");
    }
  } catch (err) {
    if (!stat(source.path)?.isFile() || fileHash(source.path) !== expected || fileHash(previous) !== source.digest) {
      throw new Error(`Installation changed during verification. Refusing to overwrite it. Previous file retained at ${previous}.`);
    }
    renameSync(previous, source.path);
    throw new Error(`Verification failed. Restored the previous executable. ${err.message}`);
  }
  unlinkSync(previous);
}

export function installWinter(source, salt, { restore = false, beforeSwap = () => {} } = {}) {
  if (usesLauncher(source)) return installForLauncher(source, salt, restore, beforeSwap);
  const mode = checkTarget(source);
  const { dir, original, record } = winterBackup(source);
  if (restore && source.salt === WINTER_SALT) return "This Claude Code version already uses its original Winter roll.";
  const stock = source.salt === WINTER_SALT;
  if (!stat(dir)) {
    if (!stock) throw new Error("No matching original Winter backup. Use a clean Claude installation.");
    mkdirSync(dir, { mode: 0o700 });
  }
  owned(dir, true);
  const lock = join(dir, "lock");
  let fd;
  try {
    fd = openSync(lock, "wx", 0o600);
  } catch (err) {
    if (err.code === "EEXIST") throw new Error(`Winter save already locked at ${lock}. Check for another running save.`);
    throw err;
  }
  let work;
  try {
    checkTarget(source);
    work = mkdtempSync(join(dir, "stage-"));
    const staged = join(work, "claude");
    const previous = join(work, "previous");
    const verify = path => verifyExecutable(path, source.version, work);
    let state;
    if (stat(record)) {
      owned(record);
      state = readJson(record);
      const meta = state.data;
      if (meta.path !== source.path || meta.version !== source.version ||
          !(stock ? meta.original === source.digest : [meta.installed, meta.previous].includes(source.digest))) {
        throw new Error("Winter backup belongs to a different installation. No changes made.");
      }
    } else if (!stock) {
      throw new Error("No trusted Winter backup for this installation.");
    }
    if (!stat(original)) {
      if (state || !stock) throw new Error("Original Winter backup is missing. No changes made.");
      verify(source.path);
      copy(source.path, original);
    }
    owned(original);
    const clean = inspectWinter(original);
    if (clean.digest !== (state?.data.original ?? source.digest) || clean.legacyPatch ||
        clean.salt !== WINTER_SALT || clean.version !== source.version) {
      throw new Error("Original Winter backup did not pass verification. No changes made.");
    }
    if (restore) copy(original, staged);
    else exportWinter(clean, salt, staged);
    chmodSync(staged, mode);
    const candidate = inspectWinter(staged);
    if (candidate.version !== source.version || candidate.salt !== (restore ? WINTER_SALT : salt) ||
        (restore && candidate.digest !== clean.digest)) throw new Error("Invalid staged Winter executable.");
    // Persist both sides of the rename in advance, including for interrupted saves.
    if (!restore) saveJson(record, {
      path: source.path, version: source.version, original: clean.digest,
      installed: candidate.digest, previous: source.digest,
    }, state?.raw);
    swapVerified(source, staged, previous, candidate.digest, verify, beforeSwap);
    return restore
      ? "Restored the original Claude Code executable. Restart claude."
      : `Winter saved. Restart claude and select Winter in /buddy. Original backed up at ${original}.`;
  } finally {
    closeSync(fd);
    unlinkSync(lock);
    if (work && !stat(join(work, "previous"))) rmSync(work, { recursive: true, force: true });
  }
}

// Bundle installs keep the signed app and the updater's version link intact.
// Each roll lives in a fresh private directory. Only the user's launcher moves.
function installForLauncher(source, salt, restore, beforeSwap) {
  const command = activeLauncherPath();
  if (process.platform !== "darwin" || !command || basename(command) !== "claude" ||
      /\.app\/Contents\//i.test(command) || !stat(command)?.isSymbolicLink() ||
      stat(command).uid !== process.getuid() || activeBinaryPath() !== source.path || source.legacyPatch) {
    throw new Error("Expected a user-owned native Claude launcher and a clean app. Use --output for a separate copy.");
  }
  const parent = dirname(command);
  owned(parent, true);
  const managed = managedRoll(source);
  if (restore && !managed) return "The Claude launcher already uses the original app.";
  const lock = command + ".buddy-reroll.lock";
  const fd = openSync(lock, "wx", 0o600);
  let work;
  let created;
  try {
    const target = readlinkSync(command);
    let originalTarget = target;
    let originalHash = source.digest;
    const prior = winterBackup(source);
    if (managed) {
      if (dirname(prior.dir) !== parent || target !== source.path) throw new Error("Unexpected managed Claude launcher.");
      owned(prior.dir, true);
      owned(prior.record);
      const meta = readJson(prior.record).data;
      if (meta.command !== command || meta.version !== source.version || meta.installed !== source.digest) {
        throw new Error("Launcher backup does not match this Winter roll.");
      }
      originalTarget = meta.target;
      originalHash = meta.original;
    }
    const path = bundleExecutable(command, originalTarget, source.version);
    owned(path);
    const clean = inspectWinter(path);
    if (clean.digest !== originalHash || clean.salt !== WINTER_SALT || clean.legacyPatch ||
        clean.version !== source.version || (!managed && path !== source.path)) {
      throw new Error("Claude app changed. Check --doctor before retrying.");
    }
    work = mkdtempSync(join(parent, ".claude-buddy-stage-"));
    verifyExecutable(path, source.version, work);
    let next = { target: originalTarget, path, digest: clean.digest };
    if (!restore) {
      created = mkdtempSync(join(parent, rollPrefix(source.version)));
      const dest = exportWinter(clean, salt, join(created, "claude"));
      const candidate = inspectWinter(dest);
      if (candidate.version !== source.version || candidate.salt !== salt) throw new Error("Invalid staged Winter roll.");
      verifyExecutable(dest, source.version, work);
      next = { target: dest, path: dest, digest: candidate.digest };
      saveJson(join(created, "launcher.json"), {
        command, target: originalTarget, version: source.version, original: clean.digest, installed: next.digest,
      });
    }
    switchLauncher({
      command, work, current: { target, path: source.path }, next,
      beforeSwap() {
        if (fileHash(source.path) !== source.digest || bundleExecutable(command, originalTarget, source.version) !== path) {
          throw new Error("Claude changed before save. Retry with the new version.");
        }
        beforeSwap();
      },
      verify(launcher) {
        verifyExecutable(launcher, source.version, work);
        if (fileHash(launcher) !== next.digest) throw new Error("Winter launcher verification failed.");
      },
    });
    created = null;
    if (managed) retireManaged(command, source);
    return restore ? "Restored the original Claude launcher. Restart claude."
      : "Winter saved. Restart claude and select Winter in /buddy. The original app is unchanged.";
  } finally {
    closeSync(fd);
    unlinkSync(lock);
    if (work) rmSync(work, { recursive: true, force: true });
    if (created && stat(command)?.isSymbolicLink() && readlinkSync(command) !== join(created, "claude")) {
      rmSync(created, { recursive: true, force: true });
    }
  }
}

// A Claude update can move the launcher before the next roll. Retire only the
// exact private copy recorded at enrollment, never an export or a version link.
export function retireManaged(command, source) {
  try {
    if (!source || !managedRoll(source) || dirname(dirname(source.path)) !== dirname(command) ||
        activeLauncherPath() !== command || activeBinaryPath() === source.path) return;
    const { dir, record } = winterBackup(source);
    owned(dir, true);
    owned(record);
    owned(source.path);
    const meta = readJson(record).data;
    if (meta.command !== command || meta.version !== source.version || meta.installed !== source.digest ||
        fileHash(source.path) !== source.digest || activeBinaryPath() === source.path) return;
    unlinkSync(source.path);
    unlinkSync(record);
    rmdirSync(dir);
  } catch { /* A stale private copy must not invalidate a verified save. */ }
}
