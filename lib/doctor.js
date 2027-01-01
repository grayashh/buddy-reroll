import { autoStatus } from "./auto.js";
import { existsSync } from "node:fs";
import { loadProfile } from "./storage.js";
import { getClaudeConfigDir } from "./runtime.js";
import { inspectWinter, winterBuildNotice } from "./winter.js";
import { winterBackup } from "./install.js";
import { managedRoll, usesLauncher } from "./launcher.js";
import { isHookInstalled } from "./hooks.js";

export function legacyWarning() {
  try {
    return isHookInstalled()
      ? "Old SessionStart hook detected. Run --unhook before starting Claude Code to prevent 0.3.x from modifying it."
      : null;
  } catch (err) {
    return `Could not check the old hook: ${err.message}`;
  }
}

// The collection records a seed even for some cards marked "missed".
// Neither hadCompanion=false nor the saved active season settles availability.
export function aprilNotice(profile) {
  return profile.april && profile.account.april.hadCompanion !== true
    ? `Rerolls won't unlock a "missed" card in /buddy.`
    : null;
}

export function getDoctorReport() {
  const lines = [`Config directory: ${getClaudeConfigDir()}`];
  const warning = legacyWarning();
  if (warning) lines.push(`Warning: ${warning}`);
  try { lines.push(autoStatus()); } catch (err) { lines.push(err.message); }
  let profile;
  try {
    profile = loadProfile();
    const flag = profile.account.april?.hadCompanion;
    const april = profile.april
      ? `saved seed (hadCompanion=${typeof flag === "boolean" ? flag : "unknown"})`
      : "no valid saved seed";
    lines.push(`Collection: ${profile.path}`, `Active: ${profile.active ?? "off or unknown"} (saved setting)`,
      `April: ${april}`);
    const notice = aprilNotice(profile);
    if (notice) lines.push(`April availability: unverified. ${notice}`);
    lines.push(
      `April backup: ${existsSync(profile.backupPath) ? "present" : "none"}`,
      `Winter: ${profile.winter ? "hatched" : "open /buddy to hatch"}`);
  } catch (err) {
    lines.push(err.message);
  }
  try {
    const source = inspectWinter();
    lines.push(`Winter source: ${source.path} (${source.version})`);
    const notice = winterBuildNotice(source.version);
    if (notice) lines.push(notice);
    const { original, record } = winterBackup(source);
    if (managedRoll(source)) lines.push(`Winter launcher backup: ${existsSync(record) ? record : "missing"}`);
    else if (usesLauncher(source)) lines.push("Winter source is an app bundle. Direct saves require the native claude launcher.");
    else if (existsSync(original) && existsSync(record)) lines.push(`Winter backup: ${original}`);
    else lines.push("Winter backup: none for this build");
    if (source.salt.startsWith("buddy-reroll-w")) lines.push("Winter roll: customized");
    if (source.legacyPatch) lines.push("Legacy binary changes detected. Use a clean Claude Code install to return to stock rolls.");
  } catch (err) {
    lines.push(`Winter unavailable: ${err.message}`);
  }
  return lines.join("\n");
}
