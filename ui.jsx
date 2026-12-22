import React, { useState, useEffect, useRef, useCallback } from "react";
import { render, Box, Text, useApp, useInput } from "ink";
import { renderSprite, RARITY_STARS, RARITY_COLORS } from "./sprites.js";
import { formatProgress } from "./lib/estimator.js";

const SPINNER_FRAMES = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
function Spinner({ label }) {
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setFrame((f) => (f + 1) % SPINNER_FRAMES.length), 80);
    return () => clearInterval(timer);
  }, []);
  return <Text><Text color="cyan">{SPINNER_FRAMES[frame]}</Text> {label}</Text>;
}

// ── Components ──────────────────────────────────────────────────────────

function KeyHint({ children }) {
  return <Text italic dimColor>{children}</Text>;
}

function ListSelect({ label, options, defaultValue, onChange, onSubmit, onBack, isActive }) {
  const [idx, setIdx] = useState(() => Math.max(0, options.findIndex((o) => o.value === defaultValue)));
  const selected = useRef(idx);

  useInput((input, key) => {
    if (key.escape && onBack) { onBack(); return; }
    if (key.upArrow || key.leftArrow || key.downArrow || key.rightArrow) {
      const direction = key.upArrow || key.leftArrow ? -1 : 1;
      const next = (selected.current + direction + options.length) % options.length;
      selected.current = next;
      setIdx(next);
      if (onChange) onChange(options[next].value);
    }
    if (key.return) onSubmit(options[selected.current].value);
  }, { isActive: isActive !== false });

  return (
    <Box flexDirection="column">
      {label && <Text bold>{label}</Text>}
      {options.map((opt, i) => (
        <Text key={opt.value}>
          <Text color={i === idx ? "cyan" : undefined}>
            {i === idx ? "❯ " : "  "}{opt.label}
          </Text>
          {opt.hint && <Text dimColor> ({opt.hint})</Text>}
        </Text>
      ))}
      <KeyHint>{onBack ? "↑↓ select · enter confirm · esc back" : "↑↓ select · enter confirm"}</KeyHint>
    </Box>
  );
}

function ConfirmSelect({ label, onConfirm, onCancel, onBack, onChange, isActive, initial = true }) {
  const [idx, setIdx] = useState(initial ? 0 : 1);
  // Enter can arrive before Ink replaces the arrow key handler after a render.
  const selected = useRef(idx);
  const options = [
    { label: "Yes", value: true },
    { label: "No", value: false },
  ];

  useInput((input, key) => {
    if (key.escape && onBack) { onBack(); return; }
    if (key.upArrow || key.downArrow || key.leftArrow || key.rightArrow) {
      const next = selected.current === 0 ? 1 : 0;
      selected.current = next;
      setIdx(next);
      onChange?.(options[next].value);
    }
    if (key.return) {
      if (options[selected.current].value) onConfirm();
      else onCancel();
    }
  }, { isActive: isActive !== false });

  return (
    <Box flexDirection="column">
      <Text bold>{label}</Text>
      <Box gap={2}>
        {options.map((opt, i) => (
          <Text key={opt.label} color={i === idx ? "cyan" : undefined}>
            {i === idx ? "❯ " : "  "}{opt.label}
          </Text>
        ))}
      </Box>
      <KeyHint>{onBack ? "←→ select · enter confirm · esc back" : "←→ select · enter confirm"}</KeyHint>
    </Box>
  );
}

function PreviewCard({ species, rarity, eye, hat, shiny, stats }) {
  const color = RARITY_COLORS[rarity] ?? "white";
  const stars = RARITY_STARS[rarity] ?? "";
  const sprite = renderSprite({ species, eye, hat });

  return (
    <Box flexDirection="column" borderStyle="round" borderColor={color} paddingX={1}>
      <Box>
        <Box flexDirection="column">
          {sprite.map((line, lineIdx) => (
            <Text key={`sprite-${lineIdx}-${line.trim()}`} color={color}>{line}</Text>
          ))}
        </Box>
        <Box flexDirection="column" marginLeft={2}>
          <Text bold>{species}</Text>
          <Text color={color}>{rarity}{shiny ? " ✦shiny" : ""}</Text>
          <Text dimColor>eye:{eye} hat:{hat}</Text>
          <Text>{stars}</Text>
        </Box>
      </Box>
      {stats && (
        <Box flexDirection="column" marginTop={1}>
          {Object.entries(stats).map(([k, v]) => {
            const filled = Math.min(10, Math.max(0, Math.round(v / 10)));
            return (
              <Text key={k}>
                <Text>{k.padEnd(10)} </Text>
                <Text color={color}>{"█".repeat(filled)}</Text>
                <Text dimColor>{"░".repeat(10 - filled)}</Text>
                <Text> {String(v).padStart(3)}</Text>
              </Text>
            );
          })}
        </Box>
      )}
    </Box>
  );
}

function ExitOnKey({ isActive, children }) {
  const { exit } = useApp();
  const exiting = useRef(false);

  const doExit = useCallback(() => {
    if (exiting.current) return;
    exiting.current = true;
    exit();
  }, [exit]);

  useInput(() => doExit(), { isActive });

  useEffect(() => {
    if (!isActive) return;
    const fallback = () => doExit();
    process.stdin.once("data", fallback);
    const timer = setTimeout(() => doExit(), 30000);
    return () => {
      process.stdin.removeListener("data", fallback);
      clearTimeout(timer);
    };
  }, [isActive, doExit]);

  return children;
}

function ShowCurrentStep({ isActive }) {
  return (
    <ExitOnKey isActive={isActive}>
      <Box flexDirection="column">
        <Text color="green">✓ Current companion shown above.</Text>
        <KeyHint>Press any key to exit</KeyHint>
      </Box>
    </ExitOnKey>
  );
}

function SpeciesStep({ speciesList, current, onChange, onSubmit, onBack, isActive }) {
  const [idx, setIdx] = useState(Math.max(0, speciesList.indexOf(current)));
  const selected = useRef(idx);

  useInput((input, key) => {
    if (key.escape && onBack) { onBack(); return; }
    if (key.leftArrow || key.upArrow || key.rightArrow || key.downArrow) {
      const direction = key.leftArrow || key.upArrow ? -1 : 1;
      const next = (selected.current + direction + speciesList.length) % speciesList.length;
      selected.current = next;
      setIdx(next);
      onChange(speciesList[next]);
    }
    if (key.return) onSubmit();
  }, { isActive });

  return (
    <Box flexDirection="column">
      <Text bold>Species: <Text color="cyan">{speciesList[idx]}</Text> <Text dimColor>({idx + 1}/{speciesList.length})</Text></Text>
      <KeyHint>←→ browse · enter select · esc back</KeyHint>
    </Box>
  );
}

function SearchStep({ search, target, onFound, onFail }) {
  const [progress, setProgress] = useState("");
  const { exit } = useApp();
  const controller = useRef(null);

  useInput((input, key) => {
    if (key.escape) {
      controller.current?.abort();
      exit();
    }
  });

  useEffect(() => {
    const ac = new AbortController();
    controller.current = ac;
    search(target, (...args) => {
      if (!ac.signal.aborted) setProgress(formatProgress(...args));
    }, ac.signal).then(
      found => { if (!ac.signal.aborted) onFound(found); },
      error => { if (!ac.signal.aborted) onFail(error); },
    );
    return () => ac.abort();
  }, [search, target, onFound, onFail]);

  return (
    <Box flexDirection="column">
      <Spinner label={progress || "Looking for your buddy..."} />
      <KeyHint>esc to cancel</KeyHint>
    </Box>
  );
}

function App({ opts }) {
  const { exit } = useApp();
  const { currentRoll, table, notice, search, apply, matches, restore, dryRun, RARITIES, RARITY_LABELS, STAT_NAMES } = opts;
  const [step, setStep] = useState("action");
  const [draft, setDraft] = useState(() => {
    const { species, rarity, eye, hat, shiny } = currentRoll;
    return { species, rarity, eye, hat, shiny };
  });
  const [found, setFound] = useState(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);
  const update = (fields) => setDraft(previous => ({ ...previous, ...fields }));
  const done = useCallback((text, failure = false) => {
    setMessage(text);
    setError(failure);
    if (failure) process.exitCode = 1;
    setStep("done");
  }, []);
  const fail = useCallback(err => done(err.message, true), [done]);
  const showResult = useCallback(result => {
    setFound(result);
    if (dryRun) done("Preview only. Nothing saved.");
    else setStep("result");
  }, [done, dryRun]);

  const showCurrent = ["action", "showCurrent", "restore"].includes(step) || (step === "done" && (error || !found));
  const display = showCurrent ? currentRoll : found?.result ?? draft;
  const steps = ["action", "species", "rarity", "eye", ...(draft.rarity === "common" ? [] : ["hat"]), "shiny", "peak", "dump", "confirm"];
  const back = () => setStep(steps[steps.indexOf(step) - 1]);
  const choices = {
    rarity: RARITIES, eye: table.eyes, hat: table.hats,
    peak: ["any", ...STAT_NAMES], dump: ["any", ...STAT_NAMES.filter(s => s !== draft.peak)],
  };
  const labels = { rarity: "Rarity", eye: "Eye", hat: "Hat", peak: "Best at", dump: "Worst at" };
  const changeChoice = value => {
    if (step === "rarity" && value === "common") update({ rarity: value, hat: "none" });
    else if (step === "peak") {
      const { peak, dump, ...rest } = draft;
      setDraft(value === "any" ? rest : { ...rest, peak: value });
    } else if (step === "dump" && value === "any") {
      const { dump, ...rest } = draft;
      setDraft(rest);
    } else update({ [step]: value });
  };

  return (
    <Box flexDirection="column" padding={1}>
      <Text bold>buddy-reroll · {table.label}</Text>
      <PreviewCard {...display} stats={showCurrent || found ? display.stats : null} />
      <Box marginTop={1} flexDirection="column">
        {step === "action" && (
          <ListSelect label="What would you like to do?" options={[
            { label: "Reroll companion", value: "species" },
            { label: "Show current", value: "showCurrent" },
            ...(restore ? [{ label: opts.restoreLabel, value: "restore" }] : []),
          ]} onSubmit={setStep} />
        )}
        {step === "showCurrent" && <ShowCurrentStep isActive />}
        {step === "restore" && (
          <ConfirmSelect label={opts.restoreLabel + "?"} initial={false}
            onCancel={() => setStep("action")} onBack={() => setStep("action")}
            onConfirm={() => {
              try {
                const saved = restore();
                setFound(saved);
                done(saved.message);
              } catch (err) { fail(err); }
            }} />
        )}
        {step === "species" && (
          <SpeciesStep speciesList={table.species} current={draft.species} isActive
            onChange={species => update({ species })} onSubmit={() => setStep("rarity")} onBack={back} />
        )}
        {choices[step] && (
          <ListSelect key={step} label={labels[step]} defaultValue={draft[step] ?? "any"}
            options={choices[step].map(value => ({ value, label: RARITY_LABELS[value] ?? (value === "any" ? "Any" : value) }))}
            onChange={step === "peak" || step === "dump" ? undefined : changeChoice}
            onSubmit={value => {
              changeChoice(value);
              setStep(steps[steps.indexOf(step) + 1]);
            }} onBack={back} />
        )}
        {step === "shiny" && (
          <ConfirmSelect label="Shiny?" initial={draft.shiny} onChange={shiny => update({ shiny })} onBack={back}
            onConfirm={() => { update({ shiny: true }); setStep("peak"); }}
            onCancel={() => { update({ shiny: false }); setStep("peak"); }} />
        )}
        {step === "confirm" && (
          <Box flexDirection="column">
            <Text>{Object.entries(draft).map(([name, value]) => name + "=" + value).join(" ")}</Text>
            <ConfirmSelect label="Search for this buddy?" onBack={back} onCancel={() => exit()}
              onConfirm={() => matches(currentRoll, draft) ? done("Already matches. Nothing changed.") : setStep("search")} />
          </Box>
        )}
        {step === "search" && <SearchStep target={draft} search={search} onFound={showResult} onFail={fail} />}
        {step === "result" && (
          <Box flexDirection="column">
            <Text>{notice}</Text>
            <ConfirmSelect label={opts.direct ? "Apply this Winter roll to claude?" : "Save this result?"}
              initial={!opts.direct} onCancel={() => exit()} onBack={() => exit()}
              onConfirm={() => {
                try { done(apply(found)); } catch (err) { fail(err); }
              }} />
          </Box>
        )}
        {step === "done" && (
          <ExitOnKey isActive>
            <Text color={error ? "red" : "green"}>{message}</Text>
            <KeyHint>Press any key to exit</KeyHint>
          </ExitOnKey>
        )}
      </Box>
    </Box>
  );
}

export async function runInteractiveUI(opts) {
  const { waitUntilExit } = render(<App opts={opts} />);
  await waitUntilExit();
}
