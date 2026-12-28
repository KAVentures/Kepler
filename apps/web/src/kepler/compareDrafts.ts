import { citationMarkers } from "@t3tools/client-runtime/research-room";
import { FILE_HEADERS_ONLY, formatPatch, structuredPatch } from "diff";
import { getDiffLineStat, getRenderablePatch } from "../lib/diffRendering";
import { inputChanges } from "./evidenceRecord";
import type { Draft } from "./manuscriptWorkflow";
import { wordCount } from "./studyData";

export type Revision = { body: string; snapshot: Draft | null };

function citationCounts(text: string) {
  const counts = new Map<string, number>();
  for (const { id } of citationMarkers(text)) counts.set(id, (counts.get(id) ?? 0) + 1);
  return counts;
}

function changes(before: string, after: string) {
  if (before === after) return { kind: "same" } as const;
  // Most pasted drafts omit the final newline. Suppress the code viewer's
  // warning only when both sides agree, without creating lines in empty drafts.
  const terminate = !before.endsWith("\n") && !after.endsWith("\n");
  // Use the same bounded patch generation as the T3 tool-call preview.
  const patch = structuredPatch(
    "manuscript.md",
    "manuscript.md",
    terminate && before ? before + "\n" : before,
    terminate && after ? after + "\n" : after,
    undefined,
    undefined,
    {
      context: 3,
      maxEditLength: 1000,
      timeout: 250,
    },
  );
  const result = patch
    ? getRenderablePatch(formatPatch(patch, FILE_HEADERS_ONLY), "kepler-manuscript")
    : null;
  if (result?.kind !== "files" || result.files.length !== 1 || !result.files[0]?.hunks.length)
    return { kind: "separate" } as const;
  return { kind: "diff", file: result.files[0], ...getDiffLineStat(result.files) } as const;
}

export function compareDrafts(before: Revision, after: Revision) {
  const oldCitations = citationCounts(before.body);
  const newCitations = citationCounts(after.body);
  const ids = new Set([...oldCitations.keys(), ...newCitations.keys()]);
  const citations = [...ids].flatMap((id) => {
    const from = oldCitations.get(id) ?? 0;
    const to = newCitations.get(id) ?? 0;
    return from === to ? [] : [{ id, from, to }];
  });
  return {
    beforeWords: wordCount(before.body),
    afterWords: wordCount(after.body),
    citations,
    inputs:
      before.snapshot && after.snapshot ? inputChanges(before.snapshot, after.snapshot) : null,
    text: changes(before.body, after.body),
  };
}
