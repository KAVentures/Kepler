import type { TogetherMode } from "@t3tools/client-runtime/research-room";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useGT } from "gt-react";
import { useRightPanelStore } from "../rightPanelStore";
import { setTogetherMode, useChatMaterial } from "./chatMaterial";

/** Puts a request in the message box, before what is already typed there. */
export type WriteRequest = (next: (typed: string) => string) => void;

/** The ready-made requests. Each opens what goes with it, and sends nothing. */
export function useResearchTasks(
  threadRef: ScopedThreadRef,
  write: WriteRequest,
  /** Whether there is another AI to ask. */
  several: boolean,
) {
  const gt = useGT();
  const requests = {
    literature: gt`Help me with a literature review. My question is:`,
    review: gt`Review my manuscript like a careful peer reviewer. Start with the most important problems and suggest exact changes.`,
    find: gt`Find sources for my manuscript. Look for claims that need a source or a better one, search for papers that really support them, and suggest where to cite each one.`,
    check: gt`Check my manuscript against its sources. For each sentence that cites a source, find the sentence in that source that says the same, and show me where they do not match.`,
  };
  const start = (
    task: keyof typeof requests,
    panel: "manuscript" | "sources",
    mode?: TogetherMode,
  ) => {
    useRightPanelStore.getState().open(threadRef, panel);
    write((typed) => {
      const old = Object.values(requests).find((request) => typed.startsWith(request));
      const own = typed.slice(old?.length ?? 0).trim();
      const request = requests[task];
      return request.endsWith(":") ? request + " " + own : own ? request + "\n\n" + own : request;
    });
    const together = several ? mode : undefined;
    setTogetherMode(threadRef.threadId, together);
    useChatMaterial.setState({ choosing: together ? threadRef.threadId : null });
  };
  return {
    literature: {
      label: gt`Literature review`,
      hint: gt`Find and weigh the studies on a question.`,
      start: () => start("literature", "sources", "synthesize"),
    },
    review: {
      label: gt`Review my work`,
      hint: gt`Have your manuscript read as a peer reviewer would.`,
      start: () => start("review", "manuscript", "review"),
    },
    find: {
      label: gt`Find new sources`,
      hint: gt`Look for papers that support what you wrote.`,
      start: () => start("find", "manuscript"),
    },
    check: {
      label: gt`Check every sentence`,
      hint: gt`Put each cited sentence next to the one in its source that says the same.`,
      start: () => start("check", "manuscript"),
    },
  };
}
