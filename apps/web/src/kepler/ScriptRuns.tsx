import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import {
  compareNumbers,
  scriptLanguage,
  type ResultCheck,
  type ScriptLanguage,
} from "@t3tools/client-runtime/research-room";
import { fileContentRevision } from "@t3tools/shared/fileContentRevision";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import * as Schema from "effect/Schema";
import { T, useGT } from "gt-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "../components/ui/button";
import { LockedRunProblem } from "./lockedFrame";
import { lockedRun, type LockedResult } from "./lockedRun";
import { downloadBlob } from "./referenceExchange";
import { OutdatedResults, PrintedResults } from "./ResultChecks";
import { FileButton, StudyStatus, useTime } from "./StudyStatus";
import { runsFile, type ScriptRun } from "./studyData";
import { useStudyFile } from "./studyFiles";

const maxFiles = 100 * 1024 * 1024;
const keptRuns = 10;
const keptOutput = 40_000;
const timeLimit = 10 * 60_000;
const isProblem = Schema.is(LockedRunProblem);
const small = "text-xs text-muted-foreground break-words";
const size = (bytes: number) =>
  bytes < 1024
    ? bytes + " B"
    : bytes < 1024 ** 2
      ? Math.round(bytes / 1024) + " KB"
      : (bytes / 1024 ** 2).toFixed(1) + " MB";
const image = (bytes: Uint8Array<ArrayBuffer>) => {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192)
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return "data:image/png;base64," + btoa(binary);
};
const report = (run: ScriptRun) =>
  [
    "Kepler script run",
    "Started: " + run.at,
    "Script: " + run.main,
    "Seconds: " + run.seconds,
    "Ended: " + (run.error === null ? "without an error" : "with an error"),
    "",
    "Files given to the script (size in bytes, SHA-256):",
    ...run.files.map((file) => [file.name, file.size, file.sha256].join("  ")),
    "",
    "Software:",
    ...run.versions.map((item) => item.join(" ")),
    "",
    "Files the script made: " + (run.made.join(", ") || "none"),
    "",
    "Output:",
    run.output + (run.error === null ? "" : "\nError: " + run.error),
  ].join("\n");

async function execute(
  language: ScriptLanguage,
  main: string,
  files: readonly File[],
  control: AbortController,
  running: () => void,
): Promise<{ run: ScriptRun; result: LockedResult } | "late" | "stopped" | "download" | "start"> {
  const at = new Date().toISOString();
  let began = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let late = false;
  try {
    const given = await Promise.all(
      files.map(async (item) => ({
        name: item.name,
        bytes: new Uint8Array(await item.arrayBuffer()),
      })),
    );
    const result = await lockedRun(language, main, given, control.signal, () => {
      began = performance.now();
      running();
      timer = setTimeout(() => {
        late = true;
        control.abort();
      }, timeLimit);
    });
    const run: ScriptRun = {
      id: fileContentRevision(at + main).slice(-12),
      at,
      main,
      seconds: Math.round((performance.now() - began) / 100) / 10,
      // Not crypto.subtle: a browser on a plain-http remote origin has none.
      files: given.map(({ name, bytes }) => ({
        name,
        size: bytes.length,
        sha256: bytesToHex(sha256(bytes)),
      })),
      versions: result.versions,
      made: result.made.map(({ name }) => name),
      output: result.output.slice(0, keptOutput),
      cut: result.output.length > keptOutput,
      error: result.error,
    };
    return { run, result };
  } catch (error) {
    if (late) return "late";
    if (control.signal.aborted) return "stopped";
    return isProblem(error) ? error.kind : "start";
  } finally {
    clearTimeout(timer);
  }
}

/** Runs the researcher's own script without AI, away from their files and the internet. */
export function ScriptRuns({
  project,
  manuscript,
}: {
  project: EnvironmentProject;
  manuscript: string;
}) {
  const gt = useGT();
  const time = useTime();
  const { file, value, status, problem } = useStudyFile(project, runsFile);
  const [files, setFiles] = useState<File[]>([]);
  const [main, setMain] = useState("");
  const [phase, setPhase] = useState<"idle" | "preparing" | "running">("idle");
  const [notice, setNotice] = useState("");
  const [fresh, setFresh] = useState<{ id: string; result: LockedResult }>();
  const [shown, setShown] = useState("");
  const active = useRef<AbortController>(undefined);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- A script left running after the page closes would keep using the processor.
  useEffect(() => () => active.current?.abort(), []);
  const scripts = files.filter((item) => scriptLanguage(item.name));
  const run = value.items.find((item) => item.id === shown) ?? value.items[0];
  const pictures = fresh?.id === run?.id ? fresh : undefined;
  const numbers = run && compareNumbers(manuscript, run.output);

  function choose(added: File[]) {
    const next = [
      ...files.filter((old) => !added.some((item) => item.name === old.name)),
      ...added,
    ];
    if (next.reduce((sum, item) => sum + item.size, 0) > maxFiles)
      return setNotice(gt`These files are larger than 100 MB together.`);
    setNotice("");
    setFiles(next);
    if (!next.some((item) => item.name === main && scriptLanguage(item.name)))
      setMain(next.find((item) => scriptLanguage(item.name))?.name ?? "");
  }
  async function start() {
    const language = scriptLanguage(main);
    if (!language) return;
    const control = new AbortController();
    active.current = control;
    setNotice("");
    setPhase("preparing");
    const outcome = await execute(language, main, files, control, () => setPhase("running"));
    if (typeof outcome === "string") {
      const reasons = {
        late: gt`Stopped after 10 minutes. Run longer analyses on your own computer.`,
        stopped: gt`Stopped. Nothing was saved.`,
        download: gt`Could not download the software for this script. Check your internet connection and try again.`,
        start: gt`The script could not be started here. Try it on your own computer.`,
      };
      setNotice(reasons[outcome]);
    } else {
      setFresh({ id: outcome.run.id, result: outcome.result });
      setShown(outcome.run.id);
      // A check made while the script ran is kept.
      const saved = file.getSnapshot().value;
      await file.save({ ...saved, items: [outcome.run, ...saved.items].slice(0, keptRuns) }, true);
    }
    setPhase("idle");
  }
  const check = (checks: ResultCheck[]) => void file.save({ ...value, checks }, true);
  return (
    <details
      id="kepler-report-results"
      tabIndex={-1}
      className="min-w-0 space-y-3 rounded-xl border p-3 text-sm"
    >
      <summary className="cursor-pointer font-medium">
        <T>Run my script in a locked space</T>
      </summary>
      <p>
        <T>
          Kepler runs a Python or R script here without AI. The script sees only copies of the files
          you add. It cannot reach your other files or the internet. The first run downloads public
          software, often 50 MB or more. Your files are not uploaded.
        </T>
      </p>
      <StudyStatus file={file} problem={problem} />
      <div className="flex flex-wrap items-center gap-2">
        <FileButton label={gt`Script and data files`} multiple choose={choose}>
          <T>Add script and data</T>
        </FileButton>
        {scripts.length > 1 && (
          <label className="flex items-center gap-2">
            <T>Start with</T>
            <select
              className="rounded-lg border bg-background p-2"
              aria-label={gt`Script to run`}
              value={main}
              onChange={(event) => setMain(event.target.value)}
            >
              {scripts.map((item) => (
                <option key={item.name}>{item.name}</option>
              ))}
            </select>
          </label>
        )}
        {phase === "idle" ? (
          <Button disabled={!main || status !== "ready"} onClick={() => void start()}>
            <T>Run script</T>
          </Button>
        ) : (
          <Button variant="outline" onClick={() => active.current?.abort()}>
            <T>Stop</T>
          </Button>
        )}
        {phase !== "idle" && (
          <span role="status">
            {phase === "preparing" ? gt`Getting Python or R ready…` : gt`Running the script…`}
          </span>
        )}
      </div>
      {files.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {files.map((item) => (
            <li key={item.name} className="flex items-center gap-2 rounded-lg bg-muted px-2 py-1">
              {item.name} · {size(item.size)}
              <button
                type="button"
                className="underline"
                disabled={phase !== "idle"}
                aria-label={gt`Remove ${{ name: item.name }}`}
                onClick={() => {
                  const next = files.filter((other) => other !== item);
                  setFiles(next);
                  if (item.name === main)
                    setMain(next.find((other) => scriptLanguage(other.name))?.name ?? "");
                }}
              >
                <T>Remove</T>
              </button>
            </li>
          ))}
        </ul>
      )}
      {files.length > 0 && !main && (
        <p>
          <T>Add a script that ends in .py or .R.</T>
        </p>
      )}
      {notice && <p role="alert">{notice}</p>}
      <OutdatedResults value={value} manuscript={manuscript} save={check} />
      {run && numbers && (
        <section aria-label={gt`Script result`} className="space-y-3 border-t pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {value.items.length > 1 ? (
              <select
                className="max-w-full rounded-lg border bg-background p-2"
                aria-label={gt`Earlier runs`}
                value={run.id}
                onChange={(event) => setShown(event.target.value)}
              >
                {value.items.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.main} · {time(item.at)}
                  </option>
                ))}
              </select>
            ) : (
              <strong>
                {run.main} · {time(run.at)}
              </strong>
            )}
            <Button
              variant="outline"
              onClick={() =>
                downloadBlob(
                  "Kepler-script-run.txt",
                  new Blob([report(run)], { type: "text/plain" }),
                )
              }
            >
              <T>Download this record</T>
            </Button>
          </div>
          <p>
            {run.error === null
              ? gt`Finished in ${{ seconds: run.seconds }} seconds without an error.`
              : gt`The script stopped with an error.`}
          </p>
          {run.error !== null && (
            <>
              <pre className="max-h-52 overflow-auto rounded-lg bg-muted p-2 whitespace-pre-wrap">
                {run.error}
              </pre>
              {/ModuleNotFoundError|there is no package called/u.test(run.error) && (
                <p>
                  <T>
                    This package is not available in the locked space. Choose Re-run my analysis
                    with my scripts above to use the Python or R on your computer.
                  </T>
                </p>
              )}
            </>
          )}
          {run.output && (
            <pre
              aria-label={gt`Script output`}
              className="max-h-96 overflow-auto rounded-lg bg-muted p-2 text-xs"
            >
              {run.output}
            </pre>
          )}
          {run.cut && (
            <p className={small}>
              <T>Only the first part of the output is kept.</T>
            </p>
          )}
          {numbers.total > 0 && run.output && (
            <div className="space-y-2">
              <p className="font-medium">
                {gt`${{ found: numbers.found }} of ${{ total: numbers.total }} numbers in your manuscript also appear in this output.`}
              </p>
              <p className={small}>
                <T>
                  This compares decimals, percentages and group sizes after rounding. A match does
                  not prove that the number describes the same result. A number can be missing
                  because it comes from a paper or another script.
                </T>
              </p>
              <PrintedResults
                value={value}
                run={run}
                printed={numbers.printed}
                manuscript={manuscript}
                save={check}
              />
              {numbers.missing.length > 0 && (
                <details>
                  <summary className="cursor-pointer">
                    <T>Numbers not in this output</T> · {numbers.missing.length}
                  </summary>
                  <ul className="mt-2 space-y-1">
                    {numbers.missing.map((item, i) => (
                      // oxlint-disable-next-line react/no-array-index-key -- The same number can occur twice in one sentence.
                      <li key={i}>
                        <strong>{item.text}</strong> · {item.sentence}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          )}
          {pictures?.result.plots.map((plot, i) => (
            <img
              // A finished run never changes its plots.
              // oxlint-disable-next-line react/no-array-index-key
              key={i}
              className="max-w-full rounded-lg border bg-white"
              alt={gt`Plot ${{ number: i + 1 }} from the script`}
              src={image(plot)}
            />
          ))}
          {pictures && pictures.result.made.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <T>Files the script made</T>
              {pictures.result.made.map(({ name, bytes }) => (
                <Button
                  key={name}
                  variant="outline"
                  onClick={() => downloadBlob(name, new Blob([bytes]))}
                >
                  {name}
                </Button>
              ))}
            </div>
          )}
          {!pictures && (
            <p className={small}>
              <T>Plots and files are not kept. Run the script again to see them.</T>
            </p>
          )}
          <details>
            <summary className={small + " cursor-pointer"}>
              <T>Files and software used</T>
            </summary>
            <ul className={"mt-2 space-y-1 " + small}>
              {run.files.map((item) => (
                <li key={item.name}>
                  {[item.name, size(item.size), "SHA-256 " + item.sha256].join(" · ")}
                </li>
              ))}
              <li>{run.versions.map((item) => item.join(" ")).join(", ")}</li>
            </ul>
          </details>
        </section>
      )}
    </details>
  );
}
