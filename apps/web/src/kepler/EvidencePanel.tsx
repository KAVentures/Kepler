import { useState } from "react";
import { T, useGT } from "gt-react";
import { Button } from "../components/ui/button";
import { Textarea } from "../components/ui/textarea";
import { assess, type evidenceRecord, type Verdict } from "./evidenceRecord";
import type { Study } from "./manuscriptWorkflow";
import { useTime } from "./StudyStatus";

type RecordView = ReturnType<typeof evidenceRecord>;
type Props = {
  record: RecordView;
  study: Study | null;
  locked: boolean;
  update: (study: Study) => void;
};
const note = "text-xs leading-relaxed text-muted-foreground break-words";

function ClaimAssessment({
  record,
  study,
  locked,
  update,
  row,
}: Props & { row: RecordView["entries"][number] }) {
  const gt = useGT();
  const time = useTime();
  const [reason, setReason] = useState("");
  const [editing, setEditing] = useState(false);
  const labels = { supported: gt`Supported`, unclear: gt`Unclear`, contradicted: gt`Contradicted` };
  const current = row.assessment;
  if (!study || !row.hasText || !row.claim) return null;
  return (
    <div className="space-y-2">
      {current && (
        <p className="rounded-md bg-muted p-2 text-sm break-words">
          <strong>{labels[current.verdict]}</strong> · {time(current.at)}
          <br />
          {current.reason}
        </p>
      )}
      {!locked &&
        (editing ? (
          <div className="space-y-2">
            <Textarea
              maxLength={1000}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              aria-label={gt`Reason for assessment`}
              placeholder={gt`What does the original evidence establish?`}
            />
            <p className={note}>
              <T>
                Each assessment resets the sign-off checklist. Unclear and contradicted claims block
                approval for this revision.
              </T>
            </p>
            <div className="flex flex-wrap gap-2">
              {(["supported", "unclear", "contradicted"] as const).map((verdict: Verdict) => (
                <Button
                  key={verdict}
                  variant="outline"
                  disabled={!reason.trim()}
                  onClick={() => {
                    const next = assess(
                      study,
                      record,
                      row.position,
                      verdict,
                      reason,
                      new Date().toISOString(),
                    );
                    if (!next) return;
                    update(next);
                    setEditing(false);
                    setReason("");
                  }}
                >
                  {labels[verdict]}
                </Button>
              ))}
              <Button variant="ghost" onClick={() => setEditing(false)}>
                <T>Cancel</T>
              </Button>
            </div>
          </div>
        ) : (
          <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
            {current ? gt`Revise assessment` : gt`Assess this claim`}
          </Button>
        ))}
    </div>
  );
}

export function EvidencePanel(props: Props) {
  const { record, study } = props;
  const gt = useGT();
  const [filter, setFilter] = useState<"all" | "flagged" | "unassessed" | "unresolved">("all");
  const labels = {
    unknown: gt`Unknown source`,
    number: gt`Check numbers`,
    direction: gt`Check direction or negation`,
    quote: gt`Quote mismatch`,
    order: gt`Numbers appear in a different order. Check group assignments.`,
    causal: gt`Check whether association supports causation.`,
    population: gt`Check whether the source studied humans.`,
    weak: gt`Little wording in common`,
  };
  const rows = record.entries;
  const visible = rows.filter(
    (row) =>
      filter === "all" ||
      (filter === "flagged"
        ? row.issues.length
        : filter === "unassessed"
          ? !row.assessment
          : row.assessment && row.assessment.verdict !== "supported"),
  );
  if (!rows.length) return null;
  return (
    <details
      className="min-w-0 space-y-3 rounded-xl border p-3"
      id="kepler-report-citations"
      tabIndex={-1}
    >
      <summary className="cursor-pointer font-medium">
        <T>Citation check</T> · {rows.filter((r) => r.issues.length).length}/{rows.length}{" "}
        <T>to look at</T>
      </summary>
      <p className={note}>
        <T>
          Each cited statement is paired with a sentence based on shared words. Check the original
          paper before deciding. Uncited claims are outside this scan.
        </T>
      </p>
      {record.unscanned.length > 0 && (
        <p role="status">
          {record.unscanned.length} <T>references beyond the first 100 need manual review.</T>
        </p>
      )}
      {record.missing.length > 0 && (
        <p className="break-words">
          <T>Missing passages</T> · {record.missing.join(", ")}
        </p>
      )}
      {!study && (
        <p className={note}>
          <T>Start a manuscript review to record your own assessments.</T>
        </p>
      )}
      <label className="block space-y-1">
        <T>Show citations</T>
        <select
          className="w-full rounded-lg border bg-background p-2"
          value={filter}
          onChange={(e) => setFilter(e.target.value as typeof filter)}
        >
          <option value="all">{gt`All scanned citations`}</option>
          <option value="flagged">{gt`Wording warnings`}</option>
          <option value="unassessed">{gt`No human assessment`}</option>
          <option value="unresolved">{gt`Unclear or contradicted`}</option>
        </select>
      </label>
      {!visible.length && (
        <p className={note}>
          <T>No citations match this filter.</T>
        </p>
      )}
      {visible.map((row) => (
        <div
          key={record.revision + ":" + row.position}
          className="space-y-2 border-t pt-3 break-words"
        >
          <strong>
            [{row.id}] {row.title}
          </strong>
          <p>{row.claim}</p>
          {row.passage && (
            <blockquote className="border-l-2 pl-3 text-muted-foreground">{row.passage}</blockquote>
          )}
          <p className={note}>
            {row.issues.map((issue) => labels[issue]).join(", ") || gt`No wording flags`}
          </p>
          <ClaimAssessment {...props} row={row} />
        </div>
      ))}
    </details>
  );
}

export function RevisionNotice({ record }: Pick<Props, "record">) {
  const changes = record.changes;
  if (!changes) return null;
  const changed = changes.added.length + changes.removed.length + changes.changed.length;
  if (
    !changed &&
    !changes.analysis &&
    !record.outdated &&
    !record.unresolved &&
    !record.unscanned.length &&
    !record.missing.length
  )
    return null;
  return (
    <div className="space-y-1 rounded-lg bg-muted p-3 text-sm break-words">
      {changes.analysis && (
        <p>
          <T>
            The analysis file differs from the reviewed copy. Recheck results against the new input.
          </T>
        </p>
      )}
      {changes.added.length > 0 && (
        <p>
          <T>Added sources</T> · {changes.added.join(", ")}
        </p>
      )}
      {changes.removed.length > 0 && (
        <p>
          <T>Removed sources</T> · {changes.removed.join(", ")}
        </p>
      )}
      {changes.changed.length > 0 && (
        <p>
          <T>Changed sources</T> · {changes.changed.join(", ")}
        </p>
      )}
      {record.outdated > 0 && (
        <p>
          {record.outdated} <T>assessments belong to other revisions and are excluded.</T>
        </p>
      )}
      {record.unresolved > 0 && (
        <p>
          {record.unresolved} <T>human assessments need resolution before sign-off.</T>
        </p>
      )}
      {record.unscanned.length > 0 && (
        <p>
          {record.unscanned.length} <T>citations need manual review beyond the scan limit.</T>
        </p>
      )}
      {record.missing.length > 0 && (
        <p>
          <T>Missing passages</T> · {record.missing.join(", ")}
        </p>
      )}
    </div>
  );
}
