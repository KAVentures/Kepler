import { askTogether, type AskedModel } from "@t3tools/client-runtime/research-room";
import { create } from "zustand";

/** The AIs picked in each chat. A draft keeps its thread id once sent, so the choice stays with it. */
export const useAskedModels = create<{ readonly byThread: Record<string, readonly AskedModel[]> }>(
  () => ({ byThread: {} }),
);

export const setAskedModels = (threadId: string, models: readonly AskedModel[]) =>
  useAskedModels.setState(({ byThread }) => ({ byThread: { ...byThread, [threadId]: models } }));

/** One AI on its own is an ordinary message, and commands such as /compact are not questions. */
export function withAskedModels(threadId: string, text: string) {
  const models = useAskedModels.getState().byThread[threadId] ?? [];
  return models.length < 2 || /^\/\w+(\s|$)/u.test(text) ? text : askTogether(text, models);
}
