import { useState } from "react";
import { T } from "gt-react";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { Button } from "../components/ui/button";
import { trackedFindings } from "./findings";
import { settled } from "./manuscriptWorkflow";
import { StudyStatus, useTime } from "./StudyStatus";
import { reviewFile, type ReviewEntry } from "./studyData";
import { useStudyFile } from "./studyFiles";

function Row({
  project,
  item,
  name,
  current,
  open,
}: {
  project: EnvironmentProject;
  item: ReviewEntry;
  name: string;
  current: boolean;
  open: () => void;
}) {
  const time = useTime();
  const { file, value: study, status, problem } = useStudyFile(project, reviewFile(item.id));
  const jobs = study?.rounds.flatMap((round) => round.jobs) ?? [];
  const missing = jobs.filter((job) => !job.answer).length;
  const unsettled = jobs.reduce((sum, job) => {
    const findings = trackedFindings(study!, job.id);
    const left = findings.filter((f) => !settled(f.decision?.action)).length;
    return sum + (job.answer && !findings.length ? 1 : left);
  }, 0);
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 border-t py-2 text-sm">
      <div className="min-w-0 break-words">
        {name} · {time(item.at)}
        {status === "ready" && study && (
          <p className="text-xs text-muted-foreground">
            {study.approval && (
              <>
                <T>Signed off</T> · {study.approval.by} ·{" "}
              </>
            )}
            {unsettled} <T>open findings</T>
            {missing > 0 && (
              <>
                {" · "}
                {missing} <T>reports to collect</T>
              </>
            )}
          </p>
        )}
        <StudyStatus file={file} problem={problem} />
      </div>
      <Button
        size="sm"
        variant="outline"
        disabled={current || status !== "ready" || !study}
        onClick={open}
      >
        {current ? <T>Showing</T> : <T>Open review</T>}
      </Button>
    </li>
  );
}

/** Reads each saved review only once the list is opened, since a study can hold many. */
export function ReviewHistory({
  project,
  items,
  names,
  current,
  open,
}: {
  project: EnvironmentProject;
  items: readonly ReviewEntry[];
  names: Record<ReviewEntry["task"], string>;
  current: string | undefined;
  open: (id: string) => void;
}) {
  const [shown, setShown] = useState(false);
  return (
    <details
      className="rounded-xl border p-3"
      onToggle={(event) => setShown(event.currentTarget.open)}
    >
      <summary className="cursor-pointer text-sm font-medium">
        <T>Review history</T> · {items.length}
      </summary>
      {shown && (
        <ul className="mt-2">
          {items.map((item) => (
            <Row
              key={item.id}
              project={project}
              item={item}
              name={names[item.task]}
              current={item.id === current}
              open={() => open(item.id)}
            />
          ))}
        </ul>
      )}
    </details>
  );
}
