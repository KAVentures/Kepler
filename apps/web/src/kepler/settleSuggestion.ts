import {
  applyChange,
  isLatex,
  type ManuscriptChange,
  type ProposedSource,
  withSourceNumbers,
} from "@t3tools/client-runtime/research-room";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { Lost } from "./lostReason";
import { manuscriptSession } from "./manuscriptSession";
import { chatFolders } from "./manuscriptTarget";
import { withSettled } from "./manuscriptWorkflow";
import { addNewSources } from "./newSources";
import { draftFile } from "./studyData";
import { studyFile } from "./studyFiles";

/** Settles a suggestion from its box in the chat, whether or not the manuscript is open. */
export async function settleSuggestion(
  study: EnvironmentProject,
  threadRef: ScopedThreadRef,
  { id, change, sources }: Settling,
  keep: boolean,
): Promise<Lost | null> {
  const file = studyFile(study, draftFile);
  const session = manuscriptSession(study);
  await session.placed();
  if (file.getSnapshot().status !== "ready" && !(await file.opened())) return "failed";
  const now = () => file.getSnapshot().value;
  const { decided = [], settled = {} } = now();
  const latex = isLatex(now().body);
  const mark = settled[id]?.mark;
  const placed = decided.includes(id);
  // From here on an open manuscript no longer puts this suggestion on its pages.
  void file.save({ ...now(), ...withSettled(now(), id, {}) });
  // The pages load while someone looks at them, and this counts as looking.
  const stop = latex ? () => {} : session.subscribe(() => {});
  const act = async (): Promise<Lost | null> => {
    if (mark !== undefined) return session.settle(mark, !change, keep);
    if (!change || !keep) return null;
    let { after } = change;
    if (sources.length) {
      const added = await addNewSources(study, sources);
      if (!added) return "failed";
      after = withSourceNumbers(after, added.numbers);
    }
    if (latex) {
      const body = applyChange(now().body, { ...change, after });
      if (body === null) return "text";
      return (await file.save({ ...now(), body }, true)) ? null : "failed";
    }
    const done = await session.suggest({ ...change, after }, null, chatFolders(threadRef));
    return "why" in done ? done.why : null;
  };
  const why = await act().catch(() => "failed" as const);
  stop();
  if (why === null)
    void file.save({ ...now(), ...withSettled(now(), id, { done: keep ? "kept" : "dropped" }) });
  else if (why === "gone") {
    // Settled in Word or with the editor's own buttons, so nobody here knows how.
    const others = Object.entries(now().settled ?? {}).filter(([other]) => other !== id);
    void file.save({ ...now(), settled: Object.fromEntries(others) });
  } else if (!placed)
    void file.save({ ...now(), decided: (now().decided ?? []).filter((other) => other !== id) });
  return why;
}

export type Settling = {
  id: string;
  /** Null for a comment, which can only be closed. */
  change: ManuscriptChange | null;
  /** The papers its reply wants to add. */
  sources: readonly ProposedSource[];
};
