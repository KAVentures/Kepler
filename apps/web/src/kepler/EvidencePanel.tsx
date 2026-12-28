import { useState } from "react";
import { T, useGT } from "gt-react";
import { Button } from "../components/ui/button";
import { Textarea } from "../components/ui/textarea";
import { assess, type evidenceRecord, type Verdict } from "./evidenceRecord";
import type { Study } from "./manuscriptWorkflow";
import { useIssueLabels } from "./useIssueLabels";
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
      {row.earlier && (
        <div className="space-y-1 rounded-md border border-dashed p-2 text-sm break-words">
          <p className="font-medium">
            <T>The text or evidence changed since you assessed this. Check it again.</T>
          </p>
          <p className="text-muted-foreground">
            {labels[row.earlier.verdict]} · {time(row.earlier.at)}
            <br />
            {row.earlier.reason}
          </p>
          {row.earlier.claim !== row.claim && (
            <p className="text-muted-foreground">
              <T>Text at that time</T> · {row.earlier.claim}
            </p>
          )}
        </div>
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

export function EvidencePanel(props: Props & { show: (quote: string) => void }) {
  const { record, study, show } = props;
  const gt = useGT();
  const [filter, setFilter] = useState<"all" | "flagged" | "unassessed" | "again" | "unresolved">(
    "all",
  );
  const labels = useIssueLabels();
  const rows = record.entries;
  const visible = rows.filter(
    (row) =>
      filter === "all" ||
      (filter === "flagged"
        ? row.issues.length
        : filter === "unassessed"
          ? !row.assessment
          : filter === "again"
            ? row.earlier
            : row.assessment && row.assessment.verdict !== "supported"),
  );
  if (!rows.length && !record.uncited.length) return null;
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
          paper before deciding.
        </T>
      </p>
      <p className={note}>
        {gt`Checked ${{ scanned: rows.length }} of ${{ total: record.markerCount }} citations.`}{" "}
        {gt`You have assessed ${{ assessed: rows.filter((r) => r.assessment).length }}.`}
      </p>
      {record.uncited.length > 0 && (
        <details className="space-y-2">
          <summary className="cursor-pointer text-sm">
            <T>Statements without a citation</T> · {record.uncited.length}
          </summary>
          <p className={note}>
            <T>
              These state a number or an effect but name no source. Methods and Results sections are
              left out, since they describe your own work. Other uncited claims can remain.
            </T>
          </p>
          <ul className="max-h-60 list-disc space-y-1 overflow-auto pl-5 text-sm">
            {record.uncited.map((claim) => (
              <li key={claim.offset}>
                <button
                  type="button"
                  className="text-left hover:underline"
                  onClick={() => show(claim.source)}
                >
                  {claim.text}
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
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
          <option value="again">{gt`Needs another check`}</option>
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
          {record.outdated}{" "}
          <T>assessments no longer count because the text or evidence changed. Check them again.</T>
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
