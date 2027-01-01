import { center, drawBox, runApp, split, text, truncate, widthOf, wrap } from "tui";
import { renderSprite } from "./sprites.js";
import { RARITIES, RARITY_WEIGHTS, SEASONS, STAT_NAMES, matches } from "./lib/companion.js";
import { estimateAttempts, formatProgress } from "./lib/estimator.js";

const fields = ["species", "rarity", "eye", "hat", "shiny", "peak", "dump"];
const labels = ["Species", "Rarity", "Eyes", "Hat", "Shiny", "Best", "Worst"];
const palette = { common: "default", uncommon: 10, rare: 12, epic: 13, legendary: 11 };
const strong = { bold: true };
const accent = { fg: 14, bold: true };
const cycle = (values, value, by) => values[(values.indexOf(value) + by + values.length) % values.length];
const clean = s => s.replace(/[\x00-\x1f\x7f-\x9f]/g, " ");
const title = s => s[0].toUpperCase() + s.slice(1).replaceAll("-", " ");

function options(table, draft) {
  return [
    table.species, RARITIES, table.eyes, draft.rarity === "common" ? ["none"] : table.hats,
    [false, true], [undefined, ...STAT_NAMES.filter(name => name !== draft.dump)],
    [undefined, ...STAT_NAMES.filter(name => name !== draft.peak)],
  ];
}

function box(f, rect, label, style) {
  return drawBox(f.cells, rect, {
    title: label, style: f.styles.style(style), titleStyle: f.styles.style({ ...style, bold: true }),
  });
}

function line(f, area, row, value, style, centered = false) {
  const label = truncate(value, area.columns);
  const offset = centered ? Math.floor((area.columns - widthOf(label)) / 2) : 0;
  text(f, area.x + offset, area.y + row, label, style, area);
}

function card(f, area, label, buddy, highlight) {
  const color = { fg: palette[buddy.rarity] };
  const panel = box(f, area, label, highlight ? color : f.theme.muted);
  const art = renderSprite(buddy);
  const y = panel.rows >= 16 ? 1 : 0;
  const left = panel.x + Math.floor((panel.columns - 12) / 2);
  art.forEach((row, i) => text(f, left, panel.y + y + 5 - art.length + i, row, color, panel));
  line(f, panel, y + 5, title(buddy.species), strong, true);
  line(f, panel, y + 6, title(buddy.rarity) + (buddy.shiny ? " ✦ Shiny" : ""), color, true);
  const base = panel.rows - 5 - (panel.rows >= 16 ? 1 : 0);
  if (panel.rows >= 15) line(f, panel, y + 7, buddy.eye + "  /  " + buddy.hat, f.theme.muted, true);
  const bars = Math.min(14, panel.columns - 16);
  STAT_NAMES.forEach((name, i) => {
    const stat = buddy.stats?.[name];
    const filled = stat === undefined ? 0 : Math.round(bars * stat / 100);
    const value = stat ?? (buddy.peak === name ? "↑" : buddy.dump === name ? "↓" : "·");
    const row = panel.y + base + i;
    const start = panel.x + Math.floor((panel.columns - bars - 14) / 2);
    text(f, start, row, name.toLowerCase(), f.theme.muted);
    text(f, start + 10, row, "█".repeat(filled), color);
    text(f, start + 10 + filled, row, "─".repeat(bars - filled), f.theme.muted);
    text(f, start + 11 + bars, row, String(value).padStart(3), stat === undefined ? f.theme.muted : strong);
  });
}

function controls(f, area, season, draft, focus, editing) {
  const panel = box(f, area, "Traits", editing ? accent : f.theme.muted);
  const values = options(SEASONS[season], draft);
  const roomy = panel.rows >= 16;
  fields.forEach((key, i) => {
    const selected = i === focus && editing;
    const locked = values[i].length === 1;
    const style = selected ? { inverse: true, bold: true } : locked ? f.theme.muted : {};
    const value = key === "shiny" ? draft.shiny ? "Yes" : "No" : draft[key]?.toLowerCase() ?? "any";
    const row = (roomy ? 1 : 0) + i + (i >= 5 ? 1 : 0);
    const label = (selected ? "› " : "  ") + labels[i].padEnd(8);
    const arrows = selected && !locked;
    const pad = panel.columns - widthOf(value) - label.length - 3;
    line(f, panel, row, label + " ".repeat(Math.max(0, pad)) + (arrows ? "‹" : " ") + value + (arrows ? "› " : "  "), style);
  });
  const choices = values[focus];
  const hint = [
    "Species " + (choices.indexOf(draft.species) + 1) + " of " + choices.length,
    "Rarity odds " + RARITY_WEIGHTS[draft.rarity] + "%", "Choose an eye style",
    draft.rarity === "common" ? "Common has no hats" : "Choose a hat",
    "Shiny odds 1%", "Highest stat", "Lowest stat",
  ][focus];
  line(f, panel, panel.rows - 3, hint, f.theme.muted, true);
  const estimate = estimateAttempts(draft, season).toLocaleString("en-US");
  line(f, panel, panel.rows - 2, "~" + estimate + " tries", strong, true);
}

// The same state machine drives the real terminal and tui's in-memory test screen.
export function createPicker({ seasons, initial, getSeason, dryRun }, finish) {
  const tabs = new Map();
  let season = initial;
  let focus = 0;
  let step = "edit";
  let found, controller, progress, error;
  let canConfirm = false;

  function tab() {
    if (!tabs.has(season)) {
      try {
        const ctx = getSeason(season);
        const { species, rarity, eye, hat, shiny } = ctx.currentRoll;
        tabs.set(season, { ...ctx, draft: { species, rarity, eye, hat, shiny } });
      } catch (err) {
        tabs.set(season, { unavailable: err.message });
      }
    }
    return tabs.get(season);
  }

  function cancel() {
    controller?.abort();
    controller = null;
    step = "edit";
    found = progress = error = null;
  }

  async function search(ctx, f) {
    const job = new AbortController();
    controller = job;
    step = "search";
    progress = "Searching…";
    const report = (...args) => {
      if (job.signal.aborted) return;
      progress = formatProgress(...args);
      f.redraw();
    };
    try {
      const result = await ctx.search({ ...ctx.draft }, report, job.signal);
      if (job.signal.aborted) return;
      found = result;
      step = "result";
    } catch (err) {
      if (job.signal.aborted) return;
      error = err.message;
      step = "edit";
    }
    if (controller === job) controller = null;
    f.redraw();
  }

  function keys(k, f) {
    if (step === "saving") return true;
    if (k.ctrl || k.alt || k.name === "paste") return false;
    const key = k.name === "char" ? k.text.toLowerCase() : k.name;
    const ctx = tab();
    const { draft } = ctx;
    if (key === "escape" || key === "q") {
      if (step === "confirm" && key === "escape") step = "result";
      else if (step === "edit" || key === "q") { cancel(); finish(); }
      else cancel();
      return true;
    }
    if (step === "search") return true;
    if (step === "restore" || step === "confirm") {
      if (key === "n") step = step === "restore" ? "edit" : "result";
      if (key === "y" && canConfirm) {
        const restore = step === "restore";
        step = "saving";
        const chosen = found;
        finish(restore ? ctx.restore : () => ctx.apply(chosen));
      }
      return true;
    }
    if (step === "current") {
      if (key === "c" || key === "enter") step = "edit";
      return true;
    }
    if (step === "result") {
      if (key === "r") search(ctx, f);
      if (!dryRun && (key === "enter" || key === "s")) { canConfirm = false; step = "confirm"; }
      return true;
    }
    error = null;
    if (key === "tab" && seasons.length > 1) {
      season = cycle(seasons, season, k.shift ? -1 : 1);
      focus = 0;
    } else if (ctx.unavailable) return true;
    else if (key === "up" || key === "down") focus = (focus + (key === "up" ? -1 : 1) + fields.length) % fields.length;
    else if (key === "left" || key === "right") {
      const field = fields[focus];
      const value = cycle(options(SEASONS[season], draft)[focus], draft[field], key === "left" ? -1 : 1);
      if (value === undefined) delete draft[field];
      else draft[field] = value;
      if (draft.rarity === "common") draft.hat = "none";
    } else if (key === "c") step = "current";
    else if (key === "u" && !dryRun && ctx.restore) { canConfirm = false; step = "restore"; }
    else if (key === "enter" || key === "r") {
      if (key === "enter" && matches(ctx.currentRoll, draft)) error = "Already matches. Press R to roll new stats.";
      else search(ctx, f);
    } else return false;
    return true;
  }

  function view(f) {
    const ctx = tab();
    const { columns, rows } = f.rect;
    canConfirm = false;
    if (columns < 48 || rows < 18) {
      line(f, f.rect, 0, "Resize to 48 × 18 or larger. Esc to go back.", f.theme.warning);
      return;
    }
    const area = center(f.rect, Math.min(columns, 100), Math.min(rows, 24));
    const wide = area.columns >= 78;
    const height = Math.min(19, area.rows - 4);
    const panels = { ...area, y: area.y + 1, rows: height };
    const header = seasons.map(s => s === season ? "[" + SEASONS[s].label + "]" : SEASONS[s].label).join("  ");
    line(f, area, 0, (wide ? "✦ buddy-reroll    " : "") + header + (seasons.length > 1 ? "   Tab ↹" : ""), accent);
    if (ctx.unavailable || step === "confirm" || step === "restore") {
      const review = season === "april" && ctx.warning ? ctx.notice + " " + ctx.warning : ctx.notice;
      const message = ctx.unavailable || (step === "restore" ? ctx.restoreLabel + "?" : review);
      const width = Math.min(72, panels.columns);
      const lines = wrap(clean(message), width - 6);
      const modal = center(panels, width, Math.min(panels.rows, lines.length + 8));
      const heading = ctx.unavailable ? "Unavailable" : step === "restore" ? "Restore" : "Review changes";
      const body = box(f, modal, heading, accent);
      const summary = step === "confirm" ? title(found.result.species) + " · " + title(found.result.rarity)
        + (found.result.shiny ? " ✦ Shiny" : "") + " · " + found.result.eye + " / " + found.result.hat : header;
      line(f, body, 1, summary, strong, true);
      canConfirm = !ctx.unavailable && lines.length <= body.rows - 5;
      lines.slice(0, body.rows - 5).forEach((s, i) => text(f, body.x + 2, body.y + i + 3, s, {}, body));
      const hint = ctx.unavailable ? (seasons.length > 1 ? "Tab switch season    Esc exit" : "Esc exit")
        : canConfirm ? "Y confirm    N / Esc back" : "Enlarge to review the full path. Esc back";
      line(f, body, body.rows - 2, hint, accent, true);
      return;
    }

    const current = step === "current";
    const result = step === "result";
    const sizes = wide ? [30, -1, -1] : [Math.min(29, area.columns - 22), -1];
    const [left, right, last] = split(panels, "columns", sizes, wide ? 1 : 0);
    controls(f, left, season, ctx.draft, focus, step === "edit");
    const currentLabel = season === "april" ? "Saved seed" : "Current";
    if (wide) card(f, right, currentLabel, ctx.currentRoll, current);
    const showCurrent = current && !wide;
    const preview = result ? found.result : ctx.draft;
    card(f, last ?? right, showCurrent ? currentLabel : result ? "Result" : "Preview", showCurrent ? ctx.currentRoll : preview, !current);

    const currentStatus = season === "april" ? ctx.warning || currentLabel : "Current buddy";
    const status = step === "search" ? progress : error || (current ? currentStatus : result
      ? (dryRun ? "Preview only. Nothing saved." : ctx.direct ? "Review before applying to claude." : "Review before saving.")
      : ctx.warning || (dryRun ? "Preview only" : ctx.direct ? "Winter · claude" : season === "winter" ? "Winter · export" : "April · saved seed"));
    const hint = step === "search" ? "Esc cancel" : current ? "C / Esc back" : result
      ? (dryRun ? "" : "Enter review   ") + "R retry   Esc edit   Q exit"
      : "↑↓ field  ←→ change  Enter search  Esc exit";
    const more = step === "edit" ? "C current  R reroll" + (ctx.restore && !dryRun ? "  U restore" : "")
      + (dryRun && ctx.warning ? "  Preview only" : "") : "";
    line(f, area, height + 1, clean(status), error ? f.theme.warning : f.theme.muted);
    line(f, area, height + 2, hint, strong);
    line(f, area, height + 3, more, accent);
  }
  return { view, keys, onSignal: cancel };
}

export async function runInteractiveUI(options) {
  let commit;
  const picker = createPicker(options, action => {
    commit = action;
    app.stop();
  });
  const app = runApp(picker);
  const code = await app.done();
  picker.onSignal();
  if (code) process.exitCode = code;
  // Relinquish the terminal before synchronous copying, signing and verification.
  if (!code && commit) {
    console.log("Saving and verifying…");
    console.log(commit());
  }
}
