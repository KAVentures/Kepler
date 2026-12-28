import { useState } from "react";
import { T, useGT } from "gt-react";
import {
  biasTools,
  checkExtraction,
  editExtraction,
  extractionState,
  readEffect,
  type BiasTool,
  type Extraction,
  type Measure,
} from "@t3tools/client-runtime/research-room";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { Input } from "../components/ui/input";
import { Button } from "../components/ui/button";
import { Textarea } from "../components/ui/textarea";
import { CombinedResults } from "./CombinedResults";
import { downloadText } from "./referenceExchange";
import { PaperDetails } from "./ScreeningCard";
import { StudyStatus } from "./StudyStatus";
import {
  defaultFields,
  extractionCsv,
  extractionFile,
  type Paper,
  type Screening,
} from "./screeningData";
import { useStudyFiles } from "./studyFiles";

const note = "text-xs leading-relaxed text-muted-foreground";
const now = () => new Date().toISOString();

function useLevelNames(): Record<string, string> {
  const gt = useGT();
  return {
    Low: gt`Low risk`,
    "Some concerns": gt`Some concerns`,
    High: gt`High risk`,
    Moderate: gt`Moderate risk`,
    Serious: gt`Serious risk`,
    Critical: gt`Critical risk`,
    "No information": gt`No information`,
  };
}
function useDomainNames(): Record<string, string> {
  const gt = useGT();
  return {
    "Randomization process": gt`Randomization process`,
    "Deviations from intended interventions": gt`Deviations from intended interventions`,
    "Missing outcome data": gt`Missing outcome data`,
    "Measurement of the outcome": gt`Measurement of the outcome`,
    "Selection of the reported result": gt`Selection of the reported result`,
    Confounding: gt`Confounding`,
    "Selection of participants": gt`Selection of participants`,
    "Classification of interventions": gt`Classification of interventions`,
    "Missing data": gt`Missing data`,
    "Measurement of outcomes": gt`Measurement of outcomes`,
    Overall: gt`Overall`,
  };
}

function PaperForm({
  paper,
  extraction,
  fields,
  tool,
  pooling,
  needed,
  me,
  save,
}: {
  paper: Paper;
  extraction: Extraction;
  fields: readonly string[];
  tool: BiasTool;
  pooling: Screening["pooling"];
  needed: number;
  me: string;
  save: (next: Extraction) => void;
}) {
  const gt = useGT();
  const levels = useLevelNames();
  const domains = useDomainNames();
  const state = extractionState(extraction, fields, tool, needed);
  const answers = extraction.bias[tool] ?? {};
  const effect = extraction.effect ?? { estimate: "", low: "", high: "" };
  const reading = pooling && readEffect(effect, pooling.measure);
  const checked = checkExtraction(extraction, me, now());
  const judge = (domain: string, change: { level?: string; reason?: string }) => {
    const before = answers[domain] ?? { level: "", reason: "" };
    const next = { ...answers, [domain]: { ...before, ...change } };
    save(editExtraction(extraction, { bias: { ...extraction.bias, [tool]: next } }, me, now()));
  };
  return (
    <div className="space-y-5">
      <details>
        <summary className="cursor-pointer text-xs">
          <T>Title and abstract</T>
        </summary>
        <div className="mt-2">
          <PaperDetails paper={paper} />
        </div>
      </details>
      <section className="space-y-3">
        <strong>
          <T>Data</T>
        </strong>
        <p className={note}>
          <T>
            Copy the words that support each entry, with the page or table. Write “Not reported”
            when the paper does not say.
          </T>
        </p>
        {fields.map((field) => {
          const entry = extraction.values[field] ?? { value: "", quote: "" };
          const change = (patch: Partial<typeof entry>) =>
            save(
              editExtraction(
                extraction,
                { values: { ...extraction.values, [field]: { ...entry, ...patch } } },
                me,
                now(),
              ),
            );
          return (
            <div key={field} className="grid gap-2 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="text-xs font-medium">{field}</span>
                <Textarea
                  rows={2}
                  aria-label={field}
                  value={entry.value}
                  onChange={(event) => change({ value: event.target.value })}
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-muted-foreground">
                  <T>Quote and page</T>
                </span>
                <Textarea
                  rows={2}
                  aria-label={gt`Quote and page for ${{ field }}`}
                  value={entry.quote}
                  onChange={(event) => change({ quote: event.target.value })}
                />
              </label>
            </div>
          );
        })}
      </section>
      {pooling && reading && (
        <section className="space-y-3">
          <strong>
            <T>Result to combine</T>
            {pooling.outcome && " · " + pooling.outcome}
          </strong>
          <p className={note}>
            <T>
              Copy the estimate and its 95% confidence interval as the paper gives them, with a
              decimal point. Leave this empty if the paper does not report them.
            </T>
          </p>
          <div className="grid gap-2 sm:grid-cols-3">
            {(
              [
                ["estimate", gt`Estimate`],
                ["low", gt`95% interval, from`],
                ["high", gt`95% interval, to`],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="space-y-1">
                <span className="text-xs font-medium">{label}</span>
                <Input
                  value={effect[key]}
                  inputMode="text"
                  onChange={(event) =>
                    save(
                      editExtraction(
                        extraction,
                        { effect: { ...effect, [key]: event.target.value } },
                        me,
                        now(),
                      ),
                    )
                  }
                />
              </label>
            ))}
          </div>
          <p role="status" className="text-xs">
            {reading.problem === "number"
              ? gt`Enter all three as plain numbers, such as 0.82.`
              : reading.problem === "order"
                ? gt`The estimate has to lie inside its interval.`
                : reading.problem === "ratio"
                  ? gt`A ratio has to be above zero. Check the kind of result under What to collect.`
                  : reading.problem === null && reading.uneven
                    ? gt`The estimate is far from the middle of its interval. Check for a typo.`
                    : null}
          </p>
        </section>
      )}
      <section className="space-y-3">
        <strong>
          <T>Risk of bias</T> · {tool}
        </strong>
        <p className={note}>
          <T>
            Work through the official guidance for this tool first. Kepler records your judgement
            and reason, and does not suggest one.
          </T>
        </p>
        {biasTools[tool].domains.map((domain) => (
          <div key={domain} className="grid gap-2 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="text-xs font-medium">{domains[domain]}</span>
              <select
                className="block w-full rounded-lg border bg-background p-2"
                value={answers[domain]?.level ?? ""}
                onChange={(event) => judge(domain, { level: event.target.value })}
              >
                <option value="">{gt`Not judged yet`}</option>
                {biasTools[tool].levels.map((level) => (
                  <option key={level} value={level}>
                    {levels[level]}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-xs text-muted-foreground">
                <T>Reason</T>
              </span>
              <Textarea
                rows={2}
                aria-label={gt`Reason for ${{ domain: domains[domain]! }}`}
                value={answers[domain]?.reason ?? ""}
                onChange={(event) => judge(domain, { reason: event.target.value })}
              />
            </label>
          </div>
        ))}
        {state.tooMild && (
          <p role="alert" className="rounded-lg border border-warning/50 bg-warning/10 p-3">
            <T>
              The overall judgement is milder than the worst domain. This tool expects it to be at
              least as serious.
            </T>
          </p>
        )}
      </section>
      <div className="space-y-2 rounded-lg bg-muted p-3">
        <p>
          {state.done
            ? gt`This paper is finished.`
            : state.complete
              ? gt`Everything is filled in. A second person needs to compare it with the paper.`
              : gt`Still empty: ${{ count: state.missingFields.length + state.missingDomains.length }}`}
        </p>
        {!state.complete && (
          <p className={note}>
            {[
              ...state.missingFields,
              ...state.missingDomains.map((domain) => domains[domain]),
            ].join(", ")}
          </p>
        )}
        {extraction.by && (
          <p className={note}>
            <T>Last edited by</T> {extraction.by}
            {extraction.checked && (
              <>
                {" · "}
                <T>Checked by</T> {extraction.checked.by}
              </>
            )}
          </p>
        )}
        {state.complete && needed === 2 && !extraction.checked && (
          <Button disabled={!checked} onClick={() => checked && save(checked)}>
            <T>I compared this with the paper</T>
          </Button>
        )}
      </div>
    </div>
  );
}

export function ScreeningExtraction({
  project,
  plan,
  included,
  me,
  save,
}: {
  project: EnvironmentProject;
  plan: Screening;
  included: readonly Paper[];
  me: string;
  save: (next: Partial<Screening>) => void;
}) {
  const gt = useGT();
  const levels = useLevelNames();
  const domains = useDomainNames();
  const [open, setOpen] = useState<string>();
  const [text, setText] = useState<string>();
  const fields = plan.fields ?? defaultFields;
  const tool = plan.tool ?? "RoB 2";
  const { files, states } = useStudyFiles(
    project,
    included.map((paper) => extractionFile(paper.id)),
  );
  if (!included.length)
    return (
      <p className="text-muted-foreground">
        <T>Papers appear here once their full text is included.</T>
      </p>
    );
  const problems = files.map((file, i) => (
    <StudyStatus key={file.path} file={file} problem={states[i]!.problem} />
  ));
  if (states.some((state) => state.status === "loading"))
    return (
      <>
        {problems}
        {!states.some((state) => state.problem) && (
          <p role="status">
            <T>Opening your study…</T>
          </p>
        )}
      </>
    );
  const rows = included.map((paper, i) => ({
    paper,
    extraction: states[i]!.value,
    state: extractionState(states[i]!.value, fields, tool, plan.needed),
  }));
  const index = rows.findIndex((row) => row.paper.id === open);
  const row = rows[index];
  if (row)
    return (
      <div className="space-y-4">
        {problems}
        <Button size="sm" variant="outline" onClick={() => setOpen(undefined)}>
          <T>Back to included papers</T>
        </Button>
        <h3 className="text-base font-medium break-words">
          {row.paper.id} · {row.paper.record.title}
        </h3>
        <PaperForm
          paper={row.paper}
          extraction={row.extraction}
          fields={fields}
          tool={tool}
          pooling={plan.pooling}
          needed={plan.needed}
          me={me}
          save={(next) => void files[index]!.save(next)}
        />
      </div>
    );
  return (
    <div className="space-y-5">
      {problems}
      <p className="text-muted-foreground">
        {rows.filter(({ state }) => state.done).length}/{rows.length} <T>papers finished</T>
      </p>
      <ul>
        {rows.map(({ paper, extraction, state }) => (
          <li
            key={paper.id}
            className="flex flex-wrap items-center justify-between gap-2 border-t py-2"
          >
            <div className="min-w-0 flex-1 basis-48 break-words">
              {paper.id} · {paper.record.title}
              <p className="text-xs text-muted-foreground">
                {state.done
                  ? extraction.checked
                    ? gt`Finished, checked by ${{ name: extraction.checked.by }}`
                    : gt`Finished`
                  : state.complete
                    ? gt`Ready for a second person to check`
                    : state.started
                      ? gt`Started by ${{ name: extraction.by }}`
                      : gt`Not started`}
              </p>
            </div>
            <Button size="sm" variant="outline" onClick={() => setOpen(paper.id)}>
              <T>Open</T>
            </Button>
          </li>
        ))}
      </ul>
      <div className="space-y-2">
        <strong>
          <T>Risk of bias</T> · {tool}
        </strong>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr>
                <th className="p-1 text-left">
                  <T>Paper</T>
                </th>
                {biasTools[tool].domains.map((domain) => (
                  <th key={domain} className="min-w-24 p-1 text-left font-medium">
                    {domains[domain]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ paper, extraction }) => (
                <tr key={paper.id} className="border-t">
                  <th scope="row" className="p-1 text-left font-medium">
                    {paper.id}
                  </th>
                  {biasTools[tool].domains.map((domain) => (
                    <td key={domain} className="p-1">
                      {levels[extraction.bias[tool]?.[domain]?.level ?? ""] ?? "–"}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {plan.pooling && <CombinedResults pooling={plan.pooling} rows={rows} />}
      <Button
        variant="outline"
        onClick={() => downloadText("Kepler-extracted-data.csv", extractionCsv(rows, fields, tool))}
      >
        <T>Download data and bias table</T>
      </Button>
      <details className="space-y-3 rounded-lg border p-3">
        <summary className="cursor-pointer font-medium">
          <T>What to collect</T>
        </summary>
        <label className="block space-y-1">
          <span className="text-xs">
            <T>Fields to fill in for each paper, one per line</T>
          </span>
          <Textarea
            rows={9}
            value={text ?? fields.join("\n")}
            onChange={(event) => setText(event.target.value)}
            onBlur={() => {
              if (text === undefined) return;
              const lines = text
                .split("\n")
                .map((line) => line.trim())
                .filter(Boolean);
              if (lines.length) save({ fields: [...new Set(lines)] });
              setText(undefined);
            }}
          />
        </label>
        <p className={note}>
          <T>
            Removing or renaming a field hides its entries. They come back if you restore the old
            name.
          </T>
        </p>
        <label className="flex flex-wrap items-center gap-2">
          <T>Risk of bias tool</T>
          <select
            className="rounded-lg border bg-background p-2"
            value={tool}
            onChange={(event) => save({ tool: event.target.value as BiasTool })}
          >
            <option value="RoB 2">{gt`RoB 2, for randomized trials`}</option>
            <option value="ROBINS-I">{gt`ROBINS-I, for non-randomized studies`}</option>
          </select>
        </label>
        <label className="flex flex-wrap items-center gap-2">
          <T>Combine results across papers</T>
          <select
            className="rounded-lg border bg-background p-2"
            aria-label={gt`Combine results across papers`}
            value={plan.pooling?.measure ?? ""}
            onChange={(event) =>
              save({
                pooling: event.target.value
                  ? {
                      measure: event.target.value as Measure,
                      outcome: plan.pooling?.outcome ?? "",
                    }
                  : undefined,
              })
            }
          >
            <option value="">{gt`No`}</option>
            <option value="ratio">{gt`Yes, a ratio (odds, risk or hazard ratio)`}</option>
            <option value="difference">{gt`Yes, a difference (in means or risks)`}</option>
          </select>
        </label>
        {plan.pooling && (
          <label className="block space-y-1">
            <span className="text-xs">
              <T>The one outcome, comparison and time point to combine</T>
            </span>
            <Input
              value={plan.pooling.outcome}
              placeholder={gt`e.g. Risk ratio for relapse at 12 months`}
              onChange={(event) =>
                save({ pooling: { ...plan.pooling!, outcome: event.target.value } })
              }
            />
          </label>
        )}
      </details>
    </div>
  );
}
