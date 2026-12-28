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
import type { StudioSource as Source } from "./manuscriptWorkflow";
import { draftFile } from "./studyData";
import { studyFile } from "./studyFiles";

/** What goes with the next message of each chat. A draft keeps its thread id once sent. */
export const useChatMaterial = create<{
  readonly models: Record<string, readonly AskedModel[]>;
  /** How the AIs of each chat work together. Absent while only its own AI answers. */
  readonly modes: Record<string, TogetherMode | undefined>;
  readonly sources: Record<string, readonly Source[]>;
  /** The chat whose list of AIs is open. */
  readonly choosing: string | null;
}>(() => ({ models: {}, modes: {}, sources: {}, choosing: null }));

export const setAskedModels = (threadId: string, models: readonly AskedModel[]) =>
  useChatMaterial.setState((state) => ({ models: { ...state.models, [threadId]: models } }));
export const setTogetherMode = (threadId: string, mode: TogetherMode | undefined) =>
  useChatMaterial.setState((state) => ({ modes: { ...state.modes, [threadId]: mode } }));
export const setChatSources = (threadId: string, sources: readonly Source[]) =>
  useChatMaterial.setState((state) => ({ sources: { ...state.sources, [threadId]: sources } }));

export function withChatMaterial(ref: ScopedThreadRef, text: string) {
  const { models, modes, sources } = useChatMaterial.getState();
  const panel = selectThreadRightPanelState(useRightPanelStore.getState().byThreadKey, ref);
  return researchMessage(text, {
    models: models[ref.threadId] ?? [],
    mode: modes[ref.threadId],
    sources: sources[ref.threadId] ?? [],
    manuscript: panel.surfaces.some((surface) => surface.kind === "manuscript"),
  });
}

/** Puts a reply at the end of the manuscript. Returns the way back, or null when it was not saved. */
export async function addToManuscript(project: EnvironmentProject, answer: string) {
  const file = studyFile(project, draftFile);
  if (file.getSnapshot().status === "loading") await file.load();
  const { status, value } = file.getSnapshot();
  const body = applyChange(value.body, { before: "", after: withoutChanges(answer) });
  if (status !== "ready" || body === null) return null;
  if (!(await file.save({ ...value, body }, true))) return null;
  return () => {
    const now = file.getSnapshot().value;
    // Anything written since stays.
    if (now.body === body) void file.save({ ...now, body: value.body }, true);
  };
}
