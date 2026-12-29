import {
  type AskedModel,
  fewestModels,
  tightestWindow,
} from "@t3tools/client-runtime/research-room";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import type { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ServerProvider } from "@t3tools/contracts/server";
import { useChatMaterial } from "./chatMaterial";

const NOBODY: readonly AskedModel[] = [];

/** The AIs ticked for a chat while enough of them work together, else none. */
export function useTeam(threadId: string | null): readonly AskedModel[] {
  return useChatMaterial(({ models, modes }) => {
    const mode = threadId === null ? undefined : modes[threadId];
    const asked = models[threadId ?? ""] ?? NOBODY;
    return mode && asked.length >= fewestModels(mode) ? asked : NOBODY;
  });
}

/**
 * Who passes the question on and writes up the answers: one of the ticked AIs, so an AI nobody
 * ticked never runs. The AI of the chat when it is ticked, and one with usage left where possible.
 * Null when no ticked AI can take over this chat, or nobody is ticked.
 */
export function teamLead(
  team: readonly AskedModel[],
  own: Pick<ModelSelection, "instanceId" | "model"> | null | undefined,
  providers: readonly ServerProvider[],
  blocked: (instanceId: ProviderInstanceId, model: string) => string | null,
): ModelSelection | null {
  const able = team.flatMap(({ model, effort, ...asked }) => {
    const provider = providers.find(({ instanceId }) => instanceId === asked.instanceId);
    if (!provider || blocked(provider.instanceId, model)) return [];
    const isOwn = own?.instanceId === provider.instanceId && own.model === model;
    const spent = tightestWindow(provider, model)?.remaining === 0;
    return [{ provider, model, effort, rank: (spent ? 2 : 0) + (isOwn ? 0 : 1) }];
  });
  const [lead] = able.toSorted((a, b) => a.rank - b.rank);
  return lead
    ? {
        instanceId: lead.provider.instanceId,
        model: lead.model,
        ...(lead.effort && { options: [lead.effort] }),
      }
    : null;
}
