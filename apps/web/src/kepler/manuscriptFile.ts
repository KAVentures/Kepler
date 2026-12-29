import {
  type CitationStyle,
  isCitationStyle,
  type OwnCitations,
  ownCitations,
  type CitedWork,
  isLatex,
  sourceId,
} from "@t3tools/client-runtime/research-room";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { fileContentRevision } from "@t3tools/shared/fileContentRevision";
import { base64Bytes } from "../lib/base64";
import type { Draft, StudioSource } from "./manuscriptWorkflow";
import { draftFile, shelfFile, versionsFile } from "./studyData";
import { studyFile, studyFolderName, writeStudyFile } from "./studyFiles";
import { base64Of, maxWordBytes, readWordFile } from "./largeFiles";
import { wordFromMarkdown } from "./wordFile";
import { WordPages } from "./wordPages";
import { picturesOf } from "./wordPictures";

export const mainPath = studyFolderName + "/Main.docx";

/** Search results kept before Kepler stored full records only have "Title · Authors · Year · link". */
export function workOf(source: StudioSource): CitedWork {
  if (source.record) return source.record;
  const parts = source.title.split(" · ");
  const url = parts.length > 1 && /^https?:\/\//u.test(parts.at(-1)!) ? parts.pop()! : "";
  const date = parts.length > 1 && /^\d{4}$/u.test(parts.at(-1)!) ? parts.pop()! : "";
  const authors = parts.length > 1 ? parts.pop()!.split(/,\s*/u) : [];
  return { title: parts.join(" · "), authors, date, url };
}

/** Every source the text can cite, by its number. */
function citedWorks(draft: Draft, shelf: readonly StudioSource[]) {
  const works = new Map<string, CitedWork>();
  for (const items of [shelf, draft.sources])
    for (const [i, source] of items.entries()) works.set(sourceId(source, i), workOf(source));
  return works;
}
export const styleOf = ({ citations }: Draft): CitationStyle | OwnCitations =>
  isCitationStyle(citations) ? citations : (ownCitations(citations) ?? "apa");

export async function worksOf(study: EnvironmentProject, draft: Draft) {
  const shelf = studyFile(study, shelfFile);
  return citedWorks(draft, (await shelf.opened())?.items ?? []);
}

/** This draft as a Word file. The look of an existing file stays. */
export async function wordOfDraft(
  study: EnvironmentProject,
  draft: Draft,
  existing: Uint8Array | string | null,
) {
  const build = async (from: Uint8Array | string) => {
    const pages = await WordPages.open(from);
    await pages.write(draft.body, undefined, (await picturesOf([study], draft.body)).pictures);
    pages.cite(styleOf(draft), await worksOf(study, draft));
    return pages.save();
  };
  // Never the plain look in place of a file: that would drop its pictures and tables.
  return build(existing || (await wordFromMarkdown(draft.body)));
}

export type OpenManuscript = {
  bytes: Uint8Array;
  /** What the next save may replace. Null while there is no file. */
  revision: string | null;
  /** The text of the file, so a change made elsewhere can be told from one made on the pages. */
  body: string;
  /** Someone edited Main.docx in Word since Kepler last saved it. */
  outside: boolean;
};

/** Opens the manuscript as pages. Null when its file cannot be read, so nothing is written over. */
export async function openManuscript(
  study: EnvironmentProject,
  keepBefore: (draft: Draft) => Promise<unknown>,
): Promise<OpenManuscript | null> {
  const drafts = studyFile(study, draftFile);
  const versions = studyFile(study, versionsFile);
  const [draft, saved] = await Promise.all([drafts.opened(), versions.opened()]);
  if (!draft || !saved) return null;
  const file = await readWordFile(study, mainPath);
  if (!file || file.truncated) return null;
  if (file.revision === null) {
    const bytes = await wordOfDraft(study, draft, null);
    const open = { bytes, revision: null, body: draft.body, outside: false };
    // An AI copies from the draft, so the draft and the pages have to agree word for word.
    const kept = draft.body.trim() ? await savePages(study, bytes, open) : open;
    return typeof kept === "string" ? open : kept;
  }
  const { revision } = file;
  const bytes = base64Bytes(file.contents);
  const text = await (await WordPages.open(bytes)).text();
  const outside = saved.main?.revision !== revision;
  if (outside && text !== draft.body) {
    if (draft.body.trim() && !(await keepBefore(draft))) return null;
    await drafts.save({ ...drafts.getSnapshot().value, body: text }, true);
  }
  if (outside) await rememberMain(study, revision);
  if (!outside && text !== draft.body && !isLatex(draft.body)) {
    const next = await wordOfDraft(study, draft, bytes);
    return { bytes: next, revision, body: draft.body, outside: false };
  }
  return { bytes, revision, body: text, outside: outside && text !== draft.body };
}

async function rememberMain(study: EnvironmentProject, revision: string) {
  const versions = studyFile(study, versionsFile);
  const { value } = versions.getSnapshot();
  // No version holds what is being edited, so none is marked as the main one.
  return versions.save({ ...value, main: { number: 0, revision } }, true);
}

/** Saves the pages to Main.docx and their text to the draft. */
export async function savePages(
  study: EnvironmentProject,
  bytes: Uint8Array,
  open: OpenManuscript,
  /** The draft these pages were made from, when that is not the text of the last save. */
  from = open.body,
): Promise<OpenManuscript | "changed" | "large" | "failed"> {
  if (bytes.length > maxWordBytes) return "large";
  const contents = base64Of(bytes);
  const outcome = await writeStudyFile(
    study,
    mainPath,
    contents,
    open.revision === null ? null : [open.revision],
    "base64",
  );
  if (outcome === "changed") return "changed";
  if (outcome !== "saved") return "failed";
  const revision = fileContentRevision(contents);
  await rememberMain(study, revision);
  const body = await (await WordPages.open(bytes)).text();
  const drafts = studyFile(study, draftFile);
  const { value } = drafts.getSnapshot();
  // Text added elsewhere while this was saving is merged into the pages next, not lost here.
  if (value.body === from && body !== value.body) await drafts.save({ ...value, body }, true);
  return { bytes, revision, body, outside: false };
}
