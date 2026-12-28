import { T, useGT } from "gt-react";
import { Button } from "../components/ui/button";
import type { reviewProgress } from "./manuscriptWorkflow";

export function StudyDashboard({
  progress,
  resume,
  inspect,
  backToLatest,
}: {
  progress: ReturnType<typeof reviewProgress>;
  resume: (target: string) => void;
  inspect: () => void;
  /** Set while an earlier review is open. */
  backToLatest?: (() => void) | undefined;
}) {
  const gt = useGT();
  const { reports, remaining, approved, edited, missingSources, flags, nextStage } = progress;
  const pending = reports.filter((r) => !r.recorded);
  const unanswered = reports.filter((r) => r.recorded && !r.responses);
  const open = reports.flatMap((r) => r.open.map((name) => ({ id: r.id, name, role: r.role })));
  return (
    <section aria-label={gt`Study progress`} className="space-y-3 rounded-xl border p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong>{backToLatest ? <T>Earlier review</T> : <T>Latest review</T>}</strong>
        <span className="text-xs text-muted-foreground">
          {reports.length - pending.length}/{reports.length} <T>reports recorded</T> · {open.length}{" "}
          <T>open findings</T>
        </span>
      </div>
      {backToLatest && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted p-2">
          <span>
            <T>You can still answer this review. Sign-off uses the latest one.</T>
          </span>
          <Button size="sm" variant="outline" onClick={backToLatest}>
            <T>Back to latest review</T>
          </Button>
        </div>
      )}
      {approved ? (
        <p>
          <T>Signed off for this revision</T>
        </p>
      ) : (
        <>
          {edited && (
            <p>
              <T>The manuscript or its inputs changed. Reviewers saw an earlier version.</T>
            </p>
          )}
          {missingSources && (
            <p>
              <T>Attach source passages for sign-off. Check any missing citation numbers.</T>
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {pending.map((r) => (
              <Button
                variant="outline"
                className="h-auto whitespace-normal text-left"
                key={r.id}
                onClick={() => resume(r.id)}
              >
                <T>Collect report</T> · {r.role}
              </Button>
            ))}
            {unanswered.map((r) => (
              <Button
                variant="outline"
                className="h-auto whitespace-normal text-left"
                key={r.id}
                onClick={() => resume(r.id)}
              >
                <T>Respond</T> · {r.role}
              </Button>
            ))}
            {open.map(({ id, name, role }) => (
              <Button
                className="h-auto max-w-full whitespace-normal text-left break-all"
                variant="outline"
                key={JSON.stringify([id, name])}
                onClick={() => resume(id)}
              >
                {role} · {name || gt`Whole report`}
              </Button>
            ))}
            {nextStage && (
              <Button onClick={() => resume(nextStage)}>
                {nextStage === "synthesis" ? gt`Resume synthesis` : gt`Resume verification`}
              </Button>
            )}
            {!pending.length &&
              !unanswered.length &&
              !open.length &&
              !nextStage &&
              !backToLatest && (
                <Button variant="outline" onClick={() => resume("signoff")}>
                  <T>Human sign-off</T> · {remaining} <T>checks left</T>
                </Button>
              )}
          </div>
        </>
      )}
      {(flags > 0 || progress.unresolved > 0) && (
        <button type="button" className="text-left text-xs underline" onClick={inspect}>
          {flags} <T>citation warnings in the first 100 references</T> · <T>Inspect evidence</T>
        </button>
      )}
    </section>
  );
}
