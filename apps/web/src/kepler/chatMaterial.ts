import {
  applyChange,
  type AskedModel,
  type TogetherMode,
  researchMessage,
  withoutChanges,
} from "@t3tools/client-runtime/research-room";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { create } from "zustand";
import { selectThreadRightPanelState, useRightPanelStore } from "../rightPanelStore";
import { draftPath, draftProject } from "./manuscriptTarget";
import type { StudioSource as Source } from "./manuscriptWorkflow";
import type { Place } from "./savedPlaces";
import { draftFile } from "./studyData";
import { studyFile } from "./studyFiles";

export type OpenPassage = { place: Place; quote: string };

/** What goes with the next message of each chat. A draft keeps its thread id once sent. */
export const useChatMaterial = create<{
  readonly models: Record<string, readonly AskedModel[]>;
  /** How the AIs of each chat work together. Absent while only its own AI answers. */
  readonly modes: Record<string, TogetherMode | undefined>;
  /** The way of working together a chat keeps for every message, until the researcher ends it. */
  readonly kept: Record<string, TogetherMode | undefined>;
  /** The way of working together that a chat has just come back from. Shown until the next message. */
  readonly returned: Record<string, TogetherMode | undefined>;
  readonly sources: Record<string, readonly Source[]>;
  /** The chat whose list of AIs is open. */
  readonly choosing: string | null;
  /** A question for each chat that waits until its manuscript is open. */
  readonly asking: Record<string, string | undefined>;
  /** The passage of a source that is open beside the manuscript of each chat. */
  readonly passages: Record<string, OpenPassage | undefined>;
}>(() => ({
  models: {},
  modes: {},
  kept: {},
  returned: {},
  sources: {},
  choosing: null,
  asking: {},
  passages: {},
}));

export const setAskedModels = (threadId: string, models: readonly AskedModel[]) =>
  useChatMaterial.setState((state) => ({ models: { ...state.models, [threadId]: models } }));
/** How the next message is answered. What the chat keeps for the ones after it stays. */
export const setTogetherMode = (threadId: string, mode: TogetherMode | undefined) =>
  useChatMaterial.setState((state) => ({
    modes: { ...state.modes, [threadId]: mode },
    returned: { ...state.returned, [threadId]: undefined },
  }));
/** What the researcher picks from the list. A chat that keeps its way of working keeps the new one. */
export function chooseTogether(threadId: string, mode: TogetherMode | undefined) {
  setTogetherMode(threadId, mode);
  useChatMaterial.setState(({ kept }) => ({
    kept: { ...kept, [threadId]: kept[threadId] && mode },
  }));
}
export const keepTogether = (threadId: string, keep: boolean) =>
  useChatMaterial.setState(({ kept, modes }) => ({
    kept: { ...kept, [threadId]: keep ? modes[threadId] : undefined },
  }));
/**
 * Several AIs answer one message, then the chat goes on as it does otherwise: in the way it keeps,
 * or as an ordinary chat. The ticked AIs stay ticked for the next time. A choice made while the message was on its way is for the next one.
 */
export const endTogether = (threadId: string, sent: TogetherMode | undefined) =>
  useChatMaterial.setState((state) => {
    if (state.modes[threadId] !== sent) return state;
    const kept = state.kept[threadId];
    return {
      modes: { ...state.modes, [threadId]: kept },
      returned: { ...state.returned, [threadId]: kept ? undefined : sent },
    };
  });
/** Picking a model while several AIs work together adds it to them, and it then leads. */
export function joinTeam(threadId: string, team: readonly AskedModel[], model: AskedModel) {
  const same = (other: AskedModel) =>
    other.instanceId === model.instanceId && other.model === model.model;
  if (team.length && !team.some(same)) setAskedModels(threadId, [...team, model]);
}
export const setChatSources = (threadId: string, sources: readonly Source[]) =>
  useChatMaterial.setState((state) => ({ sources: { ...state.sources, [threadId]: sources } }));

export function saveOpenManuscript(
  ref: ScopedThreadRef,
  project: EnvironmentProject,
  text: string,
) {
  const panel = selectThreadRightPanelState(useRightPanelStore.getState().byThreadKey, ref);
  if (
    !panel.surfaces.some((surface) => surface.kind === "manuscript") ||
    /^\/\w+(\s|$)/u.test(text)
  )
    return null;
  const target = draftProject(ref) ?? project;
  return import("./manuscriptSession")
    .then(({ saveUnsaved }) => saveUnsaved(target))
    .catch(() => false);
}

export function withChatMaterial(ref: ScopedThreadRef, text: string) {
  const { models, modes, sources } = useChatMaterial.getState();
  const panel = selectThreadRightPanelState(useRightPanelStore.getState().byThreadKey, ref);
  return researchMessage(text, {
    models: models[ref.threadId] ?? [],
    mode: modes[ref.threadId],
    sources: sources[ref.threadId] ?? [],
    manuscript: panel.surfaces.some((surface) => surface.kind === "manuscript")
      ? draftPath(ref)
      : null,
  });
}

/** Opens a source at a quote, beside the manuscript. */
export function openPassage(ref: ScopedThreadRef, passage: OpenPassage | undefined) {
  if (passage) useRightPanelStore.getState().open(ref, "manuscript");
  useChatMaterial.setState(({ passages }) => ({
    passages: { ...passages, [ref.threadId]: passage },
  }));
}

/** Opens the manuscript and asks the AI of the chat about it. */
export function askWithManuscript(ref: ScopedThreadRef, text: string) {
  useRightPanelStore.getState().open(ref, "manuscript");
  useChatMaterial.setState(({ asking }) => ({
    // Several requests can come in while the manuscript opens.
    asking: {
      ...asking,
      [ref.threadId]: [asking[ref.threadId], text].filter(Boolean).join("\n\n"),
    },
  }));
}

/** A reply without what only a chat shows. */
const asText = (answer: string) => withoutChanges(answer).replaceAll(/`([^`\n]+)`/gu, "$1");

/** Puts a reply at the end of the manuscript. Returns the way back, or null when it was not saved. */
export async function addToManuscript(project: EnvironmentProject, answer: string) {
  const file = studyFile(project, draftFile);
  const value = await file.opened();
  if (!value) return null;
  const body = applyChange(value.body, { before: "", after: asText(answer) });
  if (body === null) return null;
  if (!(await file.save({ ...value, body }, true))) return null;
  return () => {
    const now = file.getSnapshot().value;
    // Anything written since stays.
    if (now.body === body) void file.save({ ...now, body: value.body }, true);
  };
}
