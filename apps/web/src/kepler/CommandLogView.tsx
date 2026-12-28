import {
  commandLog,
  type CommandLog,
  type CommandRun,
} from "@t3tools/client-runtime/research-room";
import type { EnvironmentThread } from "@t3tools/client-runtime/state/shell";
import { executeAtomQuery } from "@t3tools/client-runtime/state/runtime";
import { turnItemDetailRevision } from "@t3tools/client-runtime/work-log/item-detail";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { T, useGT } from "gt-react";
import { appAtomRegistry } from "../rpc/atomRegistry";
import { orchestrationEnvironment } from "../state/orchestration";

/** Copies what T3 recorded this reviewer running into the study, so it outlives the chat. */
export const readCommandLog = (
  { environmentId, threadId }: ScopedThreadRef,
  { projection }: EnvironmentThread,
  historyComplete: boolean,
) =>
  commandLog(projection.turnItems, historyComplete, async (item) => {
    const result = await executeAtomQuery(
      appAtomRegistry,
      orchestrationEnvironment.turnItem({
        environmentId,
        input: { threadId, itemId: item.id, revision: turnItemDetailRevision(item) },
      }),
      { reportFailure: false, signal: AbortSignal.timeout(20_000) },
    );
    return result._tag === "Success" ? result.value.item : null;
  });

export function CommandLogView({ log }: { log: CommandLog }) {
  const gt = useGT();
  const outcomes: Record<CommandRun["outcome"], string> = {
    finished: gt`Finished`,
    error: gt`Ended with an error`,
    stopped: gt`Did not run to the end`,
    unknown: gt`Finished, result unknown`,
  };
  return (
    <section className="space-y-2 rounded-lg border p-2 text-sm">
      <strong>
        {log.total ? gt`Commands it ran · ${{ count: log.total }}` : gt`No recorded commands`}
      </strong>
      <p className="text-xs leading-relaxed text-muted-foreground">
        {log.total
          ? gt`Recorded by the app, not by the reviewer. A command that finished can still give a wrong result, so compare its output with the report.`
          : gt`The app recorded no commands here. Treat any numbers in this report as the reviewer’s reading, not as a re-run.`}
        {!log.complete &&
          " " + gt`Earlier parts of the chat were not loaded, so some may be missing.`}
        {log.total > log.runs.length &&
          " " + gt`Only the last ${{ count: log.runs.length }} are saved here.`}
      </p>
      {log.runs.map((run, i) => (
        // oxlint-disable-next-line react/no-array-index-key -- a saved log never changes order
        <details key={i} className="min-w-0">
          <summary className="cursor-pointer text-xs break-words">
            {outcomes[run.outcome]} · <code>{run.command.split("\n")[0]!.slice(0, 160)}</code>
          </summary>
          <pre className="max-h-52 overflow-auto rounded-lg bg-muted p-2 text-xs whitespace-pre-wrap">
            {run.command}
            {run.output && "\n\n" + run.output}
          </pre>
          {(run.shortened || run.outputMissing) && (
            <p className="text-xs text-muted-foreground">
              <T>Part of this is not saved here. Open the chat to see all of it.</T>
            </p>
          )}
        </details>
      ))}
    </section>
  );
}

export function RunConsent({
  agreed,
  change,
}: {
  agreed: boolean;
  change: (agreed: boolean) => void;
}) {
  return (
    <div className="space-y-2 rounded-lg border border-warning/50 bg-warning/10 p-3 text-sm">
      <strong>
        <T>This can run code on your computer</T>
      </strong>
      <p>
        <T>
          The reviewer asks for permission in its chat before it runs a command. Read each one
          before you allow it. The code is not kept apart from your other files, so only use this
          with scripts you trust, and keep a backup of your data.
        </T>
      </p>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={agreed}
          onChange={(event) => change(event.target.checked)}
        />
        <T>I trust the scripts in this study folder</T>
      </label>
    </div>
  );
}
