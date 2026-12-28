import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import type { OrchestrationV2Run } from "@t3tools/contracts/orchestrationV2";
import { useGT } from "gt-react";

/** Says in words where a reply stands, and that a used-up account is never swapped for another. */
export function useRunStatus() {
  const gt = useGT();
  return (
    thread: EnvironmentThreadShell | undefined,
    run: Pick<OrchestrationV2Run, "id" | "status"> | undefined,
  ) => {
    const status = run?.status ?? thread?.latestRun?.status;
    if (!status) return gt`Waiting or unavailable`;
    if (status === "completed") return gt`Finished`;
    if (status === "failed")
      return thread?.runtime?.lastErrorClass === "usage_limit" &&
        (!run || run.id === thread.latestRun?.runId)
        ? gt`This account reached its usage limit. Nothing was sent to another account. Continue in its chat once the limit resets, or ask another model.`
        : gt`The reply stopped because of an error. Open the chat to see why.`;
    if (["interrupted", "cancelled", "rolled_back"].includes(status))
      return gt`The reply was stopped before it finished.`;
    return gt`Working on a reply…`;
  };
}
