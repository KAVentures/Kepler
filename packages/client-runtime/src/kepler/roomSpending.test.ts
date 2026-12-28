import type { UsageSummary } from "@t3tools/contracts/usage";
import { expect, it } from "vite-plus/test";
import { roomSpending, spendingBlock, type Recipient } from "./roomSpending.ts";

const recipient = (driver: string, type: string, model: string) =>
  ({
    provider: { driver, auth: { status: "authenticated", type } },
    modelSelection: { model },
  }) as unknown as Recipient;
const summary = (over: object = {}, bucket: object = {}) =>
  ({
    buckets: [
      {
        provider: "claude",
        model: "opus",
        costUsd: 6,
        t3CostUsd: 4,
        sessions: 3,
        unpricedRecords: 0,
        ...bucket,
      },
      {
        provider: "codex",
        model: "gpt",
        costUsd: 90,
        t3CostUsd: 90,
        sessions: 1,
        unpricedRecords: 0,
      },
    ],
    sources: [{ fingerprint: { provider: "claude" }, status: "ok" }],
    ...over,
  }) as unknown as UsageSummary;
const key = recipient("claudeAgent", "apiKey", "opus");

it("counts only pay-per-use recipients, by company, and stops at the limit", () => {
  const plan = recipient("codex", "chatgpt", "gpt");
  const spending = roomSpending([key, plan], summary());
  expect(spending).toEqual([{ driver: "claudeAgent", spent: 4, complete: true, usual: 2 }]);
  expect(spendingBlock(spending, 6)).toBeNull();
  expect(spendingBlock(spending, 5.99)).toBe("would");
  expect(spendingBlock(spending, 4)).toBe("reached");
  expect(spendingBlock(spending, null)).toBeNull();
  expect(roomSpending([plan], null)).toEqual([]);
  expect(
    roomSpending([key, recipient("claudeAgent", "apiKey", "new")], summary())[0]?.usual,
  ).toBeNull();
});
it("stops when part of the cost cannot be read", () => {
  const cases = [
    null,
    summary({ sources: [] }),
    summary({ sources: [{ fingerprint: { provider: "claude" }, status: "partial" }] }),
    summary({ sources: [{ fingerprint: { provider: "claude" }, status: "ok", refreshing: true }] }),
    summary({ accessRequests: [{ provider: "claude" }] }),
    summary({}, { unpricedRecords: 1 }),
  ];
  for (const usage of cases) expect(spendingBlock(roomSpending([key], usage), 100)).toBe("unknown");
  expect(spendingBlock(roomSpending([recipient("kiro", "apiKey", "x")], summary()), 100)).toBe(
    "unknown",
  );
});
