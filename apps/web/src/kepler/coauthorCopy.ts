import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { isLatex } from "@t3tools/client-runtime/research-room";
import { base64Bytes } from "../lib/base64";
import { exportHistory, fresh } from "./exportHistory";
import { exportScreening } from "./exportScreening";
import { exportLatex } from "./latexExport";
import type { Draft, StudioSource } from "./manuscriptWorkflow";
import { draftFile, reviewFile, reviewsFile, shelfFile } from "./studyData";
import { studyFolderName } from "./studyFiles";
import { fileName } from "./versions";
import { wordFromMarkdown } from "./wordFile";

export type CopyPart = "passages" | "notes" | "analysis" | "screening" | "reviews";

/** Every field is named here, so something added to a study later stays out until someone adds it. */
const cleanSource = (
  { id, ref, title, text, record }: StudioSource,
  passages: boolean,
): StudioSource => ({
  id,
  title,
  text: passages ? text : "",
  ...(ref !== undefined && { ref }),
  ...(record && {
    record: {
      platform: record.platform,
      identifier: record.identifier,
      url: record.url,
      title: record.title,
      authors: record.authors,
      date: record.date,
      doi: record.doi,
      version: record.version,
      files: record.files,
      abstract: passages ? record.abstract : "",
      imported: record.imported,
      via: record.via,
      ...(record.key !== undefined && { key: record.key }),
      ...(record.journal !== undefined && { journal: record.journal }),
      ...(record.volume !== undefined && { volume: record.volume }),
      ...(record.pages !== undefined && { pages: record.pages }),
      ...(record.issue !== undefined && { issue: record.issue }),
    },
  }),
});
const cleanDraft = (draft: Draft, has: (part: CopyPart) => boolean): Draft => ({
  title: draft.title,
  body: draft.body,
  template: draft.template,
  guide: draft.guide,
  ...(draft.citations && { citations: draft.citations }),
  notes: has("notes") ? draft.notes : "",
  artifact: has("analysis") ? draft.artifact : "",
  filename: has("analysis") ? draft.filename : "",
  sources: draft.sources.map((source) => cleanSource(source, has("passages"))),
});

/**
 * A study folder with only the chosen parts, plus the manuscript as a Word file. A review holds
 * what its reviewers saw, so choosing reviews also includes the notes, passages and analysis.
 * Null when any chosen part cannot be read, so a copy is never silently incomplete.
 */
export async function coauthorCopy(
  project: EnvironmentProject,
  parts: readonly CopyPart[],
  readMe: string,
) {
  const has = (part: CopyPart) =>
    parts.includes(part) || (parts.includes("reviews") && part !== "screening");
  const [draft, shelf, index, screening] = await Promise.all([
    fresh(project, draftFile),
    fresh(project, shelfFile),
    has("reviews") ? fresh(project, reviewsFile) : null,
    has("screening") ? exportScreening(project) : {},
  ]);
  if (!draft || !shelf || !screening || (has("reviews") && !index)) return null;
  const history = index ? await exportHistory(project, index.items) : [];
  if (!history) return null;
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  const save = (name: string, data: unknown) =>
    zip.file(
      studyFolderName + "/data/" + name,
      typeof data === "string" ? data : JSON.stringify(data, null, 2) + "\n",
    );
  zip.file("READ ME.txt", readMe);
  const latex = isLatex(draft.body) ? exportLatex(draft) : null;
  if (latex) {
    zip.file((fileName(draft.title) || "Manuscript") + ".tex", latex.tex);
    if (latex.bib) zip.file(latex.bibName, latex.bib);
  } else if (draft.body.trim())
    zip.file(
      (fileName(draft.title) || "Manuscript") + ".docx",
      base64Bytes(await wordFromMarkdown(draft.body)),
    );
  save(draftFile.name, cleanDraft(draft, has));
  const attached = new Set(draft.sources.map((source) => source.id));
  save(shelfFile.name, {
    next: shelf.next,
    // A source without a public record was typed by hand and may be a private note.
    items: shelf.items
      .filter((item) => has("passages") || item.record || attached.has(item.id))
      .map((item) => cleanSource(item, has("passages"))),
  });
  if (index) save(reviewsFile.name, index);
  for (const review of history) save(reviewFile(review.id).name, review);
  for (const [name, data] of Object.entries(screening)) save(name, data);
  return zip.generateAsync({ type: "blob", compression: "DEFLATE" });
}
