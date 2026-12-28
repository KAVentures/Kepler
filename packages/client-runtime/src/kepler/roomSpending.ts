import type { ServerProvider } from "@t3tools/contracts/server";
import { UsageProviderKind, type UsageSummary } from "@t3tools/contracts/usage";
import * as Schema from "effect/Schema";
import { roomBilling } from "./roomBilling.ts";

export type Recipient = {
  provider: Pick<ServerProvider, "auth" | "driver" | "usageLimits">;
  modelSelection: { readonly model: string };
};
export type Spending = {
  driver: string;
  /** This month's list-price cost of chats started from this app. */
  spent: number;
  /** False when some cost is missing, so `spent` may be too low. */
  complete: boolean;
  /** What a chat with these models cost on average this month, or null without history. */
  usual: number | null;
};

const isUsageProvider = Schema.is(UsageProviderKind);

export const paidRecipients = <R extends Recipient>(team: readonly R[]) =>
  team.filter(({ provider }) => ["perUse", "endpoint"].includes(roomBilling(provider)));

/** One entry for each AI company, whose accounts share a usage history. */
export function roomSpending(team: readonly Recipient[], summary: UsageSummary | null): Spending[] {
  const paid = paidRecipients(team);
  return [...new Set(paid.map(({ provider }) => provider.driver))].map((driver) => {
    const kind = driver === "claudeAgent" ? "claude" : driver;
    if (!summary || !isUsageProvider(kind))
      return { driver, spent: 0, complete: false, usual: null };
    const buckets = summary.buckets.filter((bucket) => bucket.provider === kind);
    const sources = summary.sources.filter((source) => source.fingerprint.provider === kind);
    const averages = paid
      .filter(({ provider }) => provider.driver === driver)
      .map(({ modelSelection: { model } }) => {
        const own = buckets.filter((bucket) => bucket.model === model);
        const chats = own.reduce((sum, bucket) => sum + bucket.sessions, 0);
        return chats ? own.reduce((sum, bucket) => sum + bucket.costUsd, 0) / chats : null;
      });
    return {
      driver,
      spent: buckets.reduce((sum, bucket) => sum + (bucket.t3CostUsd ?? 0), 0),
      complete:
        sources.length > 0 &&
        sources.every(
          ({ status, refreshing }) => !refreshing && /^(?:ok|missing)$/u.test(status),
        ) &&
        buckets.every((bucket) => bucket.unpricedRecords === 0) &&
        !summary.accessRequests?.some((request) => request.provider === kind),
      usual: averages.includes(null)
        ? null
        : averages.reduce<number>((sum, average) => sum + (average ?? 0), 0),
    };
  });
}

/** A message that would probably pass the limit is stopped too, as is one whose costs are unknown. */
export const spendingBlock = (spending: readonly Spending[], limit: number | null) =>
  limit === null
    ? null
    : spending.some(({ spent }) => spent >= limit)
      ? "reached"
      : spending.some(({ complete }) => !complete)
        ? "unknown"
        : spending.some(({ spent, usual }) => spent + (usual ?? 0) > limit)
          ? "would"
          : null;
