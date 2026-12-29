import {
  type AskedModel,
  fewestModels,
  paidRecipients,
  type Recipient,
  spendingBlock,
} from "@t3tools/client-runtime/research-room";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import * as Schema from "effect/Schema";
import { create } from "zustand";
import { readLocalStorageValue, writeLocalStorageValue } from "../hooks/useLocalStorage";
import { appAtomRegistry } from "../rpc/atomRegistry";
import { environmentServerConfigsAtom } from "../state/server";
import { deriveProviderInstanceEntries, isProviderInstancePickerReady } from "../providerInstances";
import { useChatMaterial } from "./chatMaterial";
import { readMonthlyLimit, readSpending } from "./PaidSending";

const agreedKey = (thread: ScopedThreadRef) => "kepler:paid:" + scopedThreadKey(thread);

/** The question whether a chat may use accounts that charge for each use. */
export const usePaidQuestion = create<{
  readonly open: {
    readonly thread: ScopedThreadRef;
    readonly team: readonly Recipient[];
    readonly answer: (send: boolean) => void;
  } | null;
}>(() => ({ open: null }));

/** Validate again at dispatch because connected accounts can change with the picker closed. */
export function incompleteTeam({ threadId, environmentId }: ScopedThreadRef) {
  const { models, modes } = useChatMaterial.getState();
  const mode = modes[threadId];
  if (!mode) return false;
  const asked = models[threadId] ?? [];
  if (asked.length < fewestModels(mode)) return true;
  const entries = deriveProviderInstanceEntries(
    appAtomRegistry.get(environmentServerConfigsAtom).get(environmentId)?.providers ?? [],
  );
  return asked.some(
    ({ instanceId }) =>
      !entries.some(
        (entry) => entry.instanceId === instanceId && isProviderInstancePickerReady(entry),
      ),
  );
}

/** Null when the message may go at once. Otherwise resolves to whether it may be sent. */
export function askBeforePaying(
  thread: ScopedThreadRef,
  writer: AskedModel | undefined,
): Promise<boolean> | null {
  const { environmentId, threadId } = thread;
  const providers =
    appAtomRegistry.get(environmentServerConfigsAtom).get(environmentId)?.providers ?? [];
  const { models, modes } = useChatMaterial.getState();
  const mode = modes[threadId];
  const asked = models[threadId] ?? [];
  const chosen = [
    ...(writer ? [writer] : []),
    ...(mode && asked.length >= fewestModels(mode) ? asked : []),
  ];
  const team = paidRecipients(
    chosen.flatMap(({ instanceId, model }) => {
      const provider = providers.find((candidate) => candidate.instanceId === instanceId);
      return provider ? [{ provider, modelSelection: { model }, instanceId }] : [];
    }),
  );
  if (!team.length) return null;
  // Saying yes covers this chat and these accounts, not another account added later.
  const accounts = [...new Set(team.map(({ instanceId }) => instanceId))].toSorted().join(",");
  const agreed =
    readLocalStorageValue(agreedKey(thread), "", Schema.String) === accounts && accounts !== "";
  const question = () =>
    new Promise<boolean>((resolve) => {
      usePaidQuestion.getState().open?.answer(false);
      usePaidQuestion.setState({
        open: {
          thread,
          team,
          answer: (send) => {
            usePaidQuestion.setState({ open: null });
            if (send) writeLocalStorageValue(agreedKey(thread), accounts, "", Schema.String);
            resolve(send);
          },
        },
      });
    });
  if (!agreed) return question();
  const limit = readMonthlyLimit(environmentId);
  if (limit === null) return null;
  return readSpending(environmentId, team).then((spending) =>
    spendingBlock(spending, limit) ? question() : true,
  );
}
