import type { OrchestrationV2TurnItem } from "@t3tools/contracts/orchestrationV2";
import { commandItemOutput } from "@t3tools/shared/commandOutput";
import * as DateTime from "effect/DateTime";

/** One command T3 saw an AI run, as opposed to one its report says it ran. */
export type CommandRun = {
  command: string;
  outcome: "finished" | "error" | "stopped" | "unknown";
  exitCode?: number;
  at?: string;
  /** The end of what it printed, where results and errors are. */
  output?: string;
  shortened?: true;
  /** It printed something Kepler could not fetch. */
  outputMissing?: true;
};
export type CommandLog = { runs: CommandRun[]; total: number; complete: boolean };
type CommandItem = Extract<OrchestrationV2TurnItem, { type: "command_execution" }>;

// A review is one file of at most 1 MiB, which also holds the draft and its sources.
const maxRuns = 60;
const maxCommand = 1_000;
const maxOutput = 4_000;

const commandItems = (items: readonly OrchestrationV2TurnItem[]) =>
  items.filter((item): item is CommandItem => item.type === "command_execution");

const outcome = (item: CommandItem): CommandRun["outcome"] => {
  if (item.status !== "completed") return "stopped";
  if (item.exitCode !== undefined) return item.exitCode === 0 ? "finished" : "error";
  return item.outputIndicatesFailure ? "error" : "unknown";
};

/** `fetch` gets a command with the output the thread leaves out, or null when it cannot. */
export async function commandLog(
  items: readonly OrchestrationV2TurnItem[],
  historyComplete: boolean,
  fetch: (item: CommandItem) => Promise<OrchestrationV2TurnItem | null>,
): Promise<CommandLog> {
  const all = commandItems(items);
  const runs = await Promise.all(
    all.slice(-maxRuns).map(async (item): Promise<CommandRun> => {
      const full = item.outputOmitted ? await fetch(item) : item;
      const output = full?.type === "command_execution" ? commandItemOutput(full) : undefined;
      const at = item.completedAt ?? item.startedAt;
      return {
        command: item.input.slice(0, maxCommand),
        outcome: outcome(item),
        ...(item.exitCode === undefined ? {} : { exitCode: item.exitCode }),
        ...(at ? { at: DateTime.formatIso(at) } : {}),
        ...(output?.trim() ? { output: output.slice(-maxOutput) } : {}),
        ...((output?.length ?? 0) > maxOutput || item.input.length > maxCommand
          ? { shortened: true as const }
          : {}),
        ...(item.outputOmitted && output === undefined ? { outputMissing: true as const } : {}),
      };
    }),
  );
  return { runs, total: all.length, complete: historyComplete };
}

export const commandReport = (log: CommandLog) =>
  [
    log.total
      ? `Commands recorded by the app: ${log.total}${log.total > log.runs.length ? `, last ${log.runs.length} kept` : ""}.`
      : "No commands recorded by the app. Any result in this report is the model's reading, not a re-run.",
    ...(log.complete
      ? []
      : ["Earlier parts of this chat were not loaded, so commands may be missing."]),
    ...log.runs.map(
      ({ command, outcome: result, exitCode, at }) =>
        `- ${result}${exitCode === undefined ? "" : ` (exit code ${exitCode})`}${at ? ` · ${at}` : ""} · ${JSON.stringify(command)}`,
    ),
  ].join("\n");
