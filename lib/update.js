import { spawnSync } from "node:child_process";
import { lstatSync, mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";

const registry = "https://registry.npmjs.org";
const stable = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const fallback = "Run npx buddy-reroll@latest or update with the package manager that installed this copy.";

function versionAt(dir) {
  const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
  if (pkg.name !== "buddy-reroll" || !stable.test(pkg.version)) throw new Error("Expected a stable buddy-reroll installation.");
  return pkg.version;
}

async function latestVersion() {
  try {
    const res = await fetch(`${registry}/buddy-reroll/latest`, {
      signal: AbortSignal.timeout(10_000), redirect: "error",
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const pkg = await res.json();
    if (pkg.name !== "buddy-reroll") throw new Error("Unexpected package");
    return pkg.version;
  } catch (error) {
    throw new Error(`Could not check npm for updates (${error.message}). Try again later.`);
  }
}

// Resolve the manager's global package, independent of PATH order and JS runtime.
// pnpm's store path and global shim can both change when the version changes.
function globalPackage(manager, run) {
  let dir;
  if (manager === "npm") {
    const root = run(manager, ["root", "-g"]);
    if (isAbsolute(root)) dir = join(root, "buddy-reroll");
  } else if (manager === "bun") {
    const list = run(manager, ["pm", "ls", "-g"]);
    const root = list.match(/^(.+) node_modules \(/m)?.[1];
    if (root && isAbsolute(root)) dir = join(root, "node_modules", "buddy-reroll");
  } else {
    const [global] = JSON.parse(run(manager, ["list", "-g", "--depth=0", "--json", "buddy-reroll"]));
    const dep = global?.dependencies?.["buddy-reroll"];
    if (dep?.from === "buddy-reroll" && stable.test(dep.version)) dir = dep.path;
  }
  if (!dir || !isAbsolute(dir)) return null;
  // Exclude linked development checkouts.
  if (manager !== "pnpm" && lstatSync(dir).isSymbolicLink()) return null;
  return realpathSync(dir);
}

function runManager(cwd, manager, args, installing) {
  // Do not inherit another project's local executables or package-manager config.
  const PATH = process.env.PATH?.split(delimiter)
    .filter(p => isAbsolute(p) && !/(^|[\\/])node_modules([\\/]|$)/i.test(p)).join(delimiter);
  const options = {
    cwd, env: { ...process.env, PATH, NO_COLOR: "1" }, encoding: "utf8",
    stdio: installing ? "inherit" : ["ignore", "pipe", "ignore"],
    timeout: installing ? 120_000 : 10_000,
    // Windows uses .cmd launchers. Arguments are fixed except a validated numeric version.
    shell: process.platform === "win32",
  };
  let result = spawnSync(manager, args, options);
  // pnpm 12 ships a POSIX launcher without a shebang until its postinstall runs.
  if (manager === "pnpm" && process.platform !== "win32" && result.error?.code === "ENOEXEC") {
    result = spawnSync("/bin/sh", ["-c", 'exec pnpm "$@"', "pnpm", ...args], options);
  }
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${manager} exited with ${result.status ?? result.signal}`);
  return result.stdout?.trim();
}

export async function update({
  dryRun = false,
  dir = fileURLToPath(new URL("../", import.meta.url)),
  latest = latestVersion,
  run = runManager,
} = {}) {
  const current = versionAt(dir);
  const target = await latest();
  if (typeof target !== "string" || !stable.test(target)) throw new Error("Invalid latest version from npm.");
  if (target === current) return `buddy-reroll v${current} is up to date.`;
  if (current.localeCompare(target, "en", { numeric: true }) > 0) {
    return `buddy-reroll v${current} is newer than npm latest v${target}. Nothing changed.`;
  }
  const change = `buddy-reroll v${current} → v${target}`;
  if (dryRun) return `${change} available. Nothing changed.`;

  const cwd = mkdtempSync(join(tmpdir(), "buddy-update-"));
  try {
    const execute = run.bind(null, cwd);
    const installed = realpathSync(dir);
    const manager = ["npm", "bun", "pnpm"].find(name => {
      try { return globalPackage(name, execute) === installed; }
      catch { return false; } // Missing manager or no global package.
    });
    if (!manager) throw new Error(`${change} available. Cannot identify this copy as a global install. ${fallback}`);
    console.log(`Updating ${change} with ${manager}…`);
    try {
      execute(manager, [manager === "npm" ? "install" : "add", "-g", `buddy-reroll@${target}`,
        "--ignore-scripts", `--registry=${registry}`], true);
      const updated = globalPackage(manager, execute);
      if (!updated || versionAt(updated) !== target) throw new Error("Installed version did not match");
    } catch (error) {
      throw new Error(`Could not verify the update with ${manager} (${error.message}). ${fallback}`);
    }
    return `Updated buddy-reroll to v${target} with ${manager}.`;
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}
