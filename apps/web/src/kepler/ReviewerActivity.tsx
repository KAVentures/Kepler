import type { AskedModel } from "@t3tools/client-runtime/research-room";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import {
  orchestrationV2SubagentDisplayStatus,
  type OrchestrationV2Subagent,
} from "@t3tools/contracts/orchestrationV2";
import { T, useGT } from "gt-react";
import { useThreadProjection } from "../state/entities";
import { needsAttention, reviewerRuns } from "./reviewerRuns";

function TaskStatus({ task, requested }: { task: OrchestrationV2Subagent; requested?: string }) {
  const gt = useGT();
  const status = orchestrationV2SubagentDisplayStatus(task);
  const label = {
    pending: gt`Queued`,
    running: gt`Running`,
    waiting: gt`Waiting`,
    idle: gt`Idle`,
    completed: gt`Task completed`,
    failed: gt`Failed`,
    cancelled: gt`Cancelled`,
    interrupted: gt`Interrupted`,
  }[status];
  const different = requested && task.executedModel && task.executedModel !== requested;
  return (
    <li className="space-y-1">
      <span className={needsAttention(task, requested) ? "text-destructive" : "text-foreground"}>
        {label}
        {different && <> · {gt`Reported model differs`}</>}
      </span>
      {task.executedModel ? (
        <>
          {" "}
          · {gt`Reported model`} {task.executedModel}
        </>
      ) : (
        status === "completed" && <> · {gt`Actual model unconfirmed`}</>
      )}
      {task.prompt.trim() && (
        <details>
          <summary className="cursor-pointer">
            {task.promptOmitted ? gt`View partial instructions` : gt`View recorded instructions`}
          </summary>
          <p className="max-h-56 overflow-auto whitespace-pre-wrap [overflow-wrap:anywhere]">
            {task.prompt}
          </p>
        </details>
      )}
      {task.result?.trim() && (
        <details>
          <summary className="cursor-pointer">
            {task.resultOmitted ? gt`View partial output` : gt`View recorded output`}
          </summary>
          <p className="max-h-56 overflow-auto whitespace-pre-wrap [overflow-wrap:anywhere]">
            {task.result}
          </p>
        </details>
      )}
    </li>
  );
}

/** Only mounted for multi-model messages. Reads the existing chat projection. */
export function ReviewerActivity({
  threadRef,
  runId,
  models,
}: {
  threadRef: ScopedThreadRef;
  runId: string | null | undefined;
  models: readonly AskedModel[];
}) {
  const gt = useGT();
  const projection = useThreadProjection(threadRef)?.projection;
  const rolledBack = projection?.runs.some(
    (run) => run.id === runId && run.status === "rolled_back",
  );
  const { rows, other, completed, attention } = reviewerRuns(
    threadRef.threadId,
    runId,
    models,
    projection?.subagents ?? [],
  );
  return (
    <details className="me-1 mt-1 max-w-[90%] self-end rounded-lg border px-3 py-2 text-xs text-muted-foreground [overflow-wrap:anywhere]">
      <summary className="cursor-pointer font-medium text-foreground" aria-live="polite">
        {rolledBack
          ? gt`Review rolled back`
          : gt`Reviewer activity · ${{ completed }} of ${{ count: models.length }} with a completed task`}
        {!rolledBack && attention && (
          <span className="text-destructive">
            {" "}
            · <T>Check attempts</T>
          </span>
        )}
      </summary>
      {!rolledBack && (
        <div className="mt-2 space-y-2">
          <p>
            <T>
              Matches use the account and model for this message. A completed task does not verify
              its findings or prove independent review.
            </T>
          </p>
          {rows.map(({ request, attempts }) => (
            <div key={request.instanceId + "/" + request.model}>
              <strong>{request.model}</strong> · {request.instanceId}
              {attempts.length ? (
                <ul className="space-y-1">
                  {attempts.map((task) => (
                    <TaskStatus key={task.id} task={task} requested={request.model} />
                  ))}
                </ul>
              ) : (
                <p>
                  <T>No matching task recorded</T>
                </p>
              )}
            </div>
          ))}
          {other.length > 0 && (
            <div>
              <strong>
                <T>Other tasks in this turn</T>
              </strong>
              {other.map((task) => (
                <div key={task.id}>
                  {task.providerInstanceId} ·{" "}
                  {task.modelSelection?.model ?? task.model ?? gt`Unknown model`}
                  <ul>
                    <TaskStatus task={task} />
                  </ul>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </details>
  );
}
