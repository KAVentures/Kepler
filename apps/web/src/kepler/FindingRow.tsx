import { T, useGT } from "gt-react";
import { Button } from "../components/ui/button";
import { locate, samePassage, type Finding, type TrackedFinding } from "./findings";
import type { Job } from "./manuscriptWorkflow";

export function FindingRow({
  finding,
  all,
  jobs,
  reviewed,
  current,
  status,
  respond,
  show,
}: {
  finding: TrackedFinding;
  all: readonly Finding[];
  jobs: readonly Job[];
  reviewed: string;
  current: string;
  status: string;
  respond?: (() => void) | undefined;
  show: (quote: string) => void;
}) {
  const gt = useGT();
  const severity = { critical: gt`Critical`, major: gt`Major`, minor: gt`Minor` };
  const own = all.find((f) => f.id === finding.id);
  const author = (f: Finding) => {
    const job = jobs.find((j) => j.id === f.review);
    return `${f.id} · ${job?.role ?? ""} · ${job?.actual ?? job?.label ?? ""}`;
  };
  const disputed = own ? all.filter((f) => f.disputes.includes(own.id)) : [];
  const shared = own ? samePassage(own, all, reviewed) : [];
  const quote = finding.quote;
  return (
    <div className="space-y-1 rounded-lg border p-2 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <span className="min-w-0 flex-1 basis-40 break-words">
          {finding.id && <span className="text-xs text-muted-foreground">{finding.id} </span>}
          <strong>{finding.title || gt`Whole report`}</strong> · {status}
          {finding.severity && (
            <span className="text-xs text-muted-foreground"> · {severity[finding.severity]}</span>
          )}
        </span>
        {respond && (
          <Button variant="outline" size="sm" onClick={respond}>
            {finding.decision ? gt`Update status` : gt`Respond`}
          </Button>
        )}
      </div>
      {quote && (
        <div className="space-y-1 text-xs text-muted-foreground">
          <blockquote className="border-l-2 pl-2 break-words">{quote}</blockquote>
          {locate(current, quote) ? (
            <button type="button" className="underline" onClick={() => show(quote)}>
              <T>Show in draft</T>
            </button>
          ) : locate(reviewed, quote) ? (
            <T>You changed this passage after the review.</T>
          ) : (
            <T>This quote is not in the reviewed manuscript. Check what the reviewer meant.</T>
          )}
        </div>
      )}
      {disputed.map((f) => (
        <p key={f.id} className="text-xs break-words">
          <strong>
            <T>Disputed by another reviewer</T>
          </strong>{" "}
          · {author(f)}: {f.title}
        </p>
      ))}
      {shared.length > 0 && (
        <p className="text-xs break-words text-muted-foreground">
          <T>Also about this passage</T> · {shared.map(author).join("; ")}
        </p>
      )}
    </div>
  );
}
