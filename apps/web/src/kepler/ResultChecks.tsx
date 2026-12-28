import {
  resultState,
  type compareNumbers,
  type ResultCheck,
  type ResultState,
} from "@t3tools/client-runtime/research-room";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { T, useGT } from "gt-react";
import { Button } from "../components/ui/button";
import { useTime } from "./StudyStatus";
import { runsFile, type ScriptRun, type ScriptRunsFile } from "./studyData";
import { useStudyFile } from "./studyFiles";

const small = "text-xs text-muted-foreground break-words";
const outdated = (value: ScriptRunsFile, manuscript: string) =>
  value.checks
    .map((check) => ({ check, state: resultState(check, manuscript, value.items) }))
    .filter(({ state }) => state.kind !== "current");

/** Says in every step that a result someone confirmed may no longer hold. */
export function ResultNotice({
  project,
  manuscript,
  inspect,
}: {
  project: EnvironmentProject;
  manuscript: string;
  inspect: () => void;
}) {
  const gt = useGT();
  const { value } = useStudyFile(project, runsFile);
  const count = outdated(value, manuscript).length;
  if (!count) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted p-3 text-sm">
      <span>
        {gt`Results to check again because your text, script or data changed: ${{ count }}`}
      </span>
      <Button size="sm" variant="outline" onClick={inspect}>
        <T>Show results</T>
      </Button>
    </div>
  );
}

export function OutdatedResults({
  value,
  manuscript,
  save,
}: {
  value: ScriptRunsFile;
  manuscript: string;
  save: (checks: ResultCheck[]) => void;
}) {
  const gt = useGT();
  const time = useTime();
  const rows = outdated(value, manuscript);
  const why = (state: ResultState) =>
    state.kind === "edited"
      ? gt`This sentence is no longer in your manuscript as you checked it.`
      : state.kind === "different"
        ? gt`The newest run no longer prints: ${{ numbers: state.numbers.join(", ") }}`
        : state.kind === "data"
          ? gt`The newest run prints the same numbers, but these files changed: ${{ files: state.files.join(", ") }}`
          : "";
  if (!rows.length) return null;
  return (
    <section aria-label={gt`Results to check again`} className="space-y-2">
      <p className="font-medium">
        <T>Results to check again</T> · {rows.length}
      </p>
      <ul className="space-y-2">
        {rows.map(({ check, state }) => (
          <li
            key={check.main + check.claim}
            className="space-y-1 rounded-lg border border-dashed p-2 break-words"
          >
            <p>{check.claim}</p>
            <p>{why(state)}</p>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className={small}>
                {check.main} · {time(check.at)}
              </span>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => save(value.checks.filter((other) => other !== check))}
              >
                <T>Remove</T>
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Links each sentence to the run a person compared it with. */
export function PrintedResults({
  value,
  run,
  printed,
  manuscript,
  save,
}: {
  value: ScriptRunsFile;
  run: ScriptRun;
  printed: ReturnType<typeof compareNumbers>["printed"];
  manuscript: string;
  save: (checks: ResultCheck[]) => void;
}) {
  const gt = useGT();
  const time = useTime();
  // An older run or one that failed cannot confirm what the manuscript says now.
  const newest = value.items.find(({ main, error }) => main === run.main && error === null) === run;
  if (!printed.length) return null;
  return (
    <details>
      <summary className="cursor-pointer">
        <T>Sentences with numbers from this output</T> · {printed.length}
      </summary>
      <p className={small + " mt-2"}>
        {newest
          ? gt`Compare each sentence with the output yourself. Kepler remembers which script and data you checked it against, and tells you when they change.`
          : gt`Open the newest finished run of this script to check results.`}
      </p>
      <ul className="mt-2 space-y-2">
        {printed.map(({ sentence, numbers }) => {
          const old = value.checks.find(
            ({ main, claim }) => main === run.main && claim === sentence,
          );
          const holds = old && resultState(old, manuscript, value.items).kind === "current";
          return (
            <li key={sentence} className="space-y-1 break-words">
              <p>
                <strong>{numbers.join(", ")}</strong> · {sentence}
              </p>
              {holds ? (
                <p className={small}>{gt`You checked this · ${{ time: time(old.at) }}`}</p>
              ) : (
                newest && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      save([
                        ...value.checks.filter((other) => other !== old),
                        {
                          claim: sentence,
                          numbers,
                          main: run.main,
                          files: run.files.map(({ name, sha256 }) => ({ name, sha256 })),
                          at: new Date().toISOString(),
                        },
                      ])
                    }
                  >
                    <T>I checked this result</T>
                  </Button>
                )
              )}
            </li>
          );
        })}
      </ul>
    </details>
  );
}
