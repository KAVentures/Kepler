import {
  paidRecipients,
  roomSpending,
  spendingBlock,
  type Recipient,
  type Spending,
} from "@t3tools/client-runtime/research-room";
import { executeAtomQuery } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { UsageDay } from "@t3tools/contracts/usage";
import { formatUsd } from "@t3tools/shared/usageFormat";
import * as Schema from "effect/Schema";
import { T, useGT } from "gt-react";
import { useState } from "react";
import { Input } from "../components/ui/input";
import { readLocalStorageValue, useLocalStorage } from "../hooks/useLocalStorage";
import { appAtomRegistry } from "../rpc/atomRegistry";
import { serverEnvironment } from "../state/server";

const Limit = Schema.NullOr(Schema.Number);
const limitKey = (environmentId: EnvironmentId) => "kepler:monthlyLimit:" + environmentId;

export const readMonthlyLimit = (environmentId: EnvironmentId) =>
  readLocalStorageValue(limitKey(environmentId), null, Limit);

export async function readSpending(environmentId: EnvironmentId, team: readonly Recipient[]) {
  const now = new Date();
  const day = (date: number) =>
    UsageDay.make(
      [now.getFullYear(), now.getMonth() + 1, date]
        .map((n) => String(n).padStart(2, "0"))
        .join("-"),
    );
  const result = await executeAtomQuery(
    appAtomRegistry,
    serverEnvironment.usageSummary({
      environmentId,
      input: {
        sinceDay: day(1),
        untilDay: day(now.getDate()),
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        awaitRefresh: true,
        maxStaleMs: 0,
      },
    }),
    { refresh: true, reportFailure: false, signal: AbortSignal.timeout(60_000) },
  );
  return roomSpending(team, result._tag === "Success" ? result.value : null);
}

/** Asks before anything goes to an account that charges for each use, and enforces a monthly limit. */
export function usePaidSending(environmentId: EnvironmentId) {
  const [limit, setLimit] = useLocalStorage(limitKey(environmentId), null, Limit);
  const [spending, setSpending] = useState<Spending[] | null>(null);
  const [agreed, setAgreed] = useState(false);
  const blocked = spending && spendingBlock(spending, limit);
  return (team: readonly Recipient[]) => {
    const paid = paidRecipients(team).length > 0;
    return {
      paid,
      limit,
      setLimit,
      spending,
      agreed,
      setAgreed,
      blocked,
      ready: !paid || (agreed && spending !== null && !blocked),
      /** Call when the exact message is shown. Consent never carries over to another message. */
      ask() {
        setAgreed(false);
        setSpending(null);
        if (paid) void readSpending(environmentId, team).then(setSpending);
      },
      /** Reads the costs again, since other chats may have spent more while this one was reviewed. */
      async confirm() {
        if (!paid) return true;
        const latest = await readSpending(environmentId, team);
        setSpending(latest);
        return !spendingBlock(latest, readMonthlyLimit(environmentId));
      },
    };
  };
}

export function PaidSending({
  sending,
  names,
}: {
  sending: ReturnType<ReturnType<typeof usePaidSending>>;
  names: Readonly<Record<string, string>>;
}) {
  const gt = useGT();
  const { paid, limit, setLimit, spending, agreed, setAgreed, blocked } = sending;
  if (!paid) return null;
  return (
    <div className="space-y-2 rounded-lg border border-warning/50 bg-warning/10 p-3 text-sm">
      <strong>
        <T>This message may cost money</T>
      </strong>
      {spending === null ? (
        <p role="status">
          <T>Reading what you spent this month…</T>
        </p>
      ) : (
        <ul className="space-y-1">
          {spending.map(({ driver, spent, complete, usual }) => (
            <li key={driver}>
              {names[driver] ?? driver} ·{" "}
              {complete
                ? gt`${{ amount: formatUsd(spent) }} spent from Kepler this month.`
                : gt`At least ${{ amount: formatUsd(spent) }} spent from Kepler this month. Some costs could not be read.`}{" "}
              {usual === null
                ? gt`No earlier chats with this model to estimate from.`
                : gt`Chats like this cost about ${{ amount: formatUsd(usual) }} on average this month.`}
            </li>
          ))}
        </ul>
      )}
      <label className="flex flex-wrap items-center gap-2">
        <T>Monthly limit for each AI company, in US dollars (optional)</T>
        <Input
          className="w-28"
          type="number"
          min={0}
          step="any"
          defaultValue={limit ?? ""}
          onChange={(event) => {
            const value = event.target.valueAsNumber;
            setLimit(Number.isFinite(value) && value >= 0 ? value : null);
          }}
        />
      </label>
      {blocked && (
        <p role="alert">
          {blocked === "reached"
            ? gt`You reached your monthly limit. Raise it or choose other models.`
            : blocked === "would"
              ? gt`This message would probably take you past your monthly limit. Raise it or choose other models.`
              : gt`Kepler cannot check your limit because some costs could not be read. Clear the limit to send anyway, or choose other models.`}
        </p>
      )}
      <p className="text-xs leading-relaxed text-muted-foreground">
        <T>
          Amounts are estimates from list prices. A reply that is already running can pass your
          limit. For a hard limit, set one in your account with the AI company.
        </T>
      </p>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={agreed}
          onChange={(event) => setAgreed(event.target.checked)}
        />
        <T>Yes, send this to accounts that charge for each use</T>
      </label>
    </div>
  );
}
