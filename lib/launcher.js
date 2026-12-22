import { lstatSync, readlinkSync, realpathSync, renameSync, symlinkSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { activeLauncherPath } from "./runtime.js";

export const rollPrefix = version => `.claude.buddy-reroll-${version}-`;

export function managedRoll(source) {
  const parent = basename(dirname(source.path));
  const prefix = rollPrefix(source.version);
  return basename(source.path) === "claude" && parent.startsWith(prefix) &&
    /^[a-zA-Z0-9]{6}$/.test(parent.slice(prefix.length));
}

export const usesLauncher = source => managedRoll(source) || /\.app\/Contents\//i.test(source.path);

// Only the native "claude -> versions/<version> -> bundles/.../claude.app"
// layout is eligible. Never redirect a wrapper, version link or app executable.
export function bundleExecutable(command, target, version) {
  if (basename(command) !== "claude" || typeof target !== "string") throw new Error("Invalid Claude launcher.");
  const entry = resolve(dirname(command), target);
  const versions = dirname(entry);
  if (basename(entry) !== version || basename(versions) !== "versions" || !lstatSync(entry).isSymbolicLink()) {
    throw new Error("Expected a native Claude version link. Use --output for this installation.");
  }
  const path = realpathSync(entry);
  const bundle = dirname(dirname(dirname(dirname(path))));
  if (dirname(bundle) !== join(versions, "bundles") || !basename(bundle).startsWith(version + "@") ||
      path !== join(bundle, "claude.app", "Contents", "MacOS", "claude")) {
    throw new Error("Unrecognized Claude app bundle. Use --output for this installation.");
  }
  return path;
}

// Stage links beside the launcher on the same filesystem. Keep the original
// spelling of the link (including a relative target) when restoring it.
export function switchLauncher({ command, current, next, work, verify, beforeSwap }) {
  const matches = entry => activeLauncherPath() === command && readlinkSync(command) === entry.target &&
    realpathSync(command) === entry.path;
  const staged = join(work, "next");
  const rollback = join(work, "previous");
  symlinkSync(next.target, staged);
  const ours = lstatSync(staged);
  symlinkSync(current.target, rollback);
  beforeSwap();
  if (!matches(current)) throw new Error("Claude launcher changed before saving. Retry with the current version.");
  renameSync(staged, command);
  try {
    if (!matches(next)) throw new Error("Claude launcher changed during save.");
    verify(command);
    if (!matches(next)) throw new Error("Claude launcher changed during verification.");
  } catch (err) {
    // An updater may have replaced the launcher independently. Never undo that.
    const live = lstatSync(command, { throwIfNoEntry: false });
    if (live?.dev === ours.dev && live.ino === ours.ino && readlinkSync(command) === next.target &&
        realpathSync(resolve(dirname(command), current.target)) === current.path) {
      renameSync(rollback, command);
      throw new Error(`Restored the previous Claude launcher. ${err.message}`);
    }
    throw new Error("Claude launcher changed during verification. Left the newer installation in place.");
  }
}
