import type { OrchestrationV2TurnItem } from "@t3tools/contracts/orchestrationV2";
import { expect, it } from "vite-plus/test";
import { commandLog, commandReport } from "./commandRuns.ts";

const item = (over: object) =>
  ({
    type: "command_execution",
    status: "completed",
    input: "Rscript a.R",
    completedAt: null,
    startedAt: null,
    ...over,
  }) as unknown as OrchestrationV2TurnItem;

it("tells a finished command from one that failed, was stopped or has no known result", async () => {
  const log = await commandLog(
    [
      item({ exitCode: 0 }),
      item({ exitCode: 2 }),
      item({ outputIndicatesFailure: true }),
      item({ status: "cancelled", exitCode: 0 }),
      item({}),
      item({ type: "assistant_message" }),
    ],
    true,
    async () => null,
  );
  expect(log.runs.map((run) => run.outcome)).toEqual([
    "finished",
    "error",
    "error",
    "stopped",
    "unknown",
  ]);
});
it("keeps a long log small and says what is missing", async () => {
  const many = Array.from({ length: 70 }, (_, i) => item({ input: "step " + i, exitCode: 0 }));
  const log = await commandLog(
    [...many, item({ outputOmitted: true }), item({ output: "x".repeat(9_000) + "end" })],
    false,
    async () => null,
  );
  expect([log.total, log.runs.length]).toEqual([72, 60]);
  expect(log.runs.at(-2)).toMatchObject({ outputMissing: true });
  expect(log.runs.at(-1)).toMatchObject({ shortened: true });
  expect(log.runs.at(-1)?.output).toHaveLength(4_000);
  expect(commandReport(log)).toMatch(/72, last 60 kept[\s\S]*commands may be missing/u);
  expect(commandReport({ runs: [], total: 0, complete: true })).toMatch(/not a re-run/u);
});
