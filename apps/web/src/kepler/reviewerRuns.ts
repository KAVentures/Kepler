import type { AskedModel } from "@t3tools/client-runtime/research-room";
import type { OrchestrationV2Subagent } from "@t3tools/contracts/orchestrationV2";

type Task = Pick<
  OrchestrationV2Subagent,
  "status" | "parked" | "model" | "executedModel" | "remoteChild" | "workflow"
> & {
  readonly runId: string | null;
  readonly threadId: string;
  readonly providerInstanceId: string;
  readonly modelSelection?: { readonly model: string } | undefined;
};

export function needsAttention(task: Task, requested?: string) {
  return (
    task.status === "failed" ||
    task.status === "cancelled" ||
    task.status === "interrupted" ||
    Boolean(requested && task.executedModel && task.executedModel !== requested)
  );
}

/** Match the selected model first. A substitution must never count as a second
 * reviewer. Keep retries and separate discussion rounds visible. */
export function reviewerRuns<T extends Task>(
  threadId: string,
  runId: string | null | undefined,
  models: readonly AskedModel[],
  tasks: readonly T[],
) {
  const rows = models.map((request) => ({ request, attempts: [] as T[] }));
  const other: T[] = [];
  if (runId)
    for (const task of tasks) {
      if (task.threadId !== threadId || task.runId !== runId || task.workflow) continue;
      const selected = task.modelSelection?.model ?? task.model ?? task.executedModel;
      const row =
        !task.remoteChild &&
        rows.find(
          ({ request }) =>
            request.instanceId === task.providerInstanceId && request.model === selected,
        );
      if (row) row.attempts.push(task);
      else other.push(task);
    }
  const completed = rows.filter(({ request, attempts }) =>
    attempts.some((task) => task.status === "completed" && !needsAttention(task, request.model)),
  ).length;
  const attention = rows.some(({ request, attempts }) =>
    attempts.some((task) => needsAttention(task, request.model)),
  );
  return { rows, other, completed, attention };
}
