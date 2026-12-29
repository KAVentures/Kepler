import { expect, it } from "vite-plus/test";
import { reviewerRuns } from "./reviewerRuns";

const selected = [
  { instanceId: "team", model: "alpha" },
  { instanceId: "team", model: "beta" },
];
const task = {
  providerInstanceId: "team",
  model: "alpha",
  threadId: "study",
  runId: "question",
  status: "completed",
} as const;

it("never credits another turn, study, account or model for a requested review", () => {
  const otherAccount = { ...task, providerInstanceId: "personal" };
  const unknown = { ...task, model: null };
  const { rows, other, completed } = reviewerRuns("study", "question", selected, [
    { ...task, runId: "previous" },
    { ...task, threadId: "fork" },
    otherAccount,
    unknown,
  ]);
  expect(rows.map((row) => row.attempts)).toEqual([[], []]);
  expect(other).toEqual([otherAccount, unknown]);
  expect(completed).toBe(0);
  expect(
    reviewerRuns("study", null, selected, [{ ...task, runId: null }]).rows[0]?.attempts,
  ).toEqual([]);
});

it("retains failures and retries without counting a substituted model as a second review", () => {
  const failed = { ...task, status: "failed" as const };
  const retry = {
    ...task,
    modelSelection: { model: "alpha" },
    model: "beta",
    executedModel: "beta",
  };
  const result = reviewerRuns("study", "question", selected, [failed, retry]);
  expect(result.rows.map((row) => row.attempts)).toEqual([[failed, retry], []]);
  expect(result.completed).toBe(0);
  expect(result.attention).toBe(true);
});

it("counts a reviewer only once across discussion rounds and keeps interrupted attempts visible", () => {
  const result = reviewerRuns("study", "question", selected, [
    task,
    task,
    { ...task, model: "beta", status: "interrupted" },
  ]);
  expect(result.completed).toBe(1);
  expect(result.attention).toBe(true);
  expect(result.rows[0]?.attempts).toHaveLength(2);
});
