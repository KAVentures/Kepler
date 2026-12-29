import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useGT } from "gt-react";
import { toastManager } from "../components/ui/toast";
import { useRightPanelStore } from "../rightPanelStore";
import { readProject } from "../state/entities";
import { draftProject } from "./manuscriptTarget";

// Loaded when needed. The React Compiler skips components that import inside themselves.
const loadManuscripts = () => import("./attachedManuscript");

const readable = /\.(?:docx|pdf|md|txt|tex|bib|zip)$/iu;

/**
 * Also saves a manuscript that someone attaches to a message as the manuscript of the study. It
 * asks first when there is one already, or when the file could be a paper by someone else.
 */
export function useAttachedManuscript(
  threadRef: ScopedThreadRef,
  projectId: EnvironmentProject["id"] | null | undefined,
) {
  const gt = useGT();
  const open = () => useRightPanelStore.getState().open(threadRef, "manuscript");
  return async (files: readonly File[]) => {
    const project =
      draftProject(threadRef) ??
      (projectId ? readProject(scopeProjectRef(threadRef.environmentId, projectId)) : null);
    if (!project || !files.some(({ name }) => readable.test(name))) return;
    const { manuscriptAmong, saveAsManuscript } = await loadManuscripts();
    const attached = await manuscriptAmong(project, files);
    if (!attached) return;
    const { file, found, replaces, sure } = attached;
    const save = async () => {
      const saved = await saveAsManuscript(project, file, found).catch(() => false);
      toastManager.add(
        saved
          ? {
              type: "success",
              title: gt`Saved as your manuscript`,
              description: file.name,
              actionProps: { children: gt`Open manuscript`, onClick: open },
            }
          : {
              type: "error",
              title: gt`Not saved as your manuscript`,
              description: gt`The file is still attached to your message. To try again, choose Open in Manuscript.`,
            },
      );
    };
    if (sure && !replaces) return save();
    const question = toastManager.add({
      type: "info",
      title: replaces ? gt`Replace your manuscript with this file?` : gt`Is this your manuscript?`,
      description: replaces
        ? gt`${{ file: file.name }}. The one you have now is kept as a version.`
        : gt`${{ file: file.name }}. Kepler can also save its text as your manuscript.`,
      timeout: 20_000,
      actionProps: {
        children: replaces ? gt`Replace` : gt`Save as manuscript`,
        onClick: () => {
          toastManager.close(question);
          void save();
        },
      },
    });
  };
}
