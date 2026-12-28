import {
  type CitationStyle,
  type CitedWork,
  isLatex,
  sourceId,
} from "@t3tools/client-runtime/research-room";
import { executeAtomQuery } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { fileContentRevision } from "@t3tools/shared/fileContentRevision";
import { resolveAssetUrl } from "../assets/assetUrls";
import { base64Bytes } from "../lib/base64";
import { appAtomRegistry } from "../rpc/atomRegistry";
import { assetEnvironment } from "../state/assets";
import { readPreparedConnection } from "../state/session";
import type { Draft, StudioSource } from "./manuscriptWorkflow";
import { draftFile, shelfFile, versionsFile } from "./studyData";
import { readStudyFile, studyFile, studyFolderName, writeStudyFile } from "./studyFiles";
import { wordFromMarkdown } from "./wordFile";
import { WordPages } from "./wordPages";

export const mainPath = studyFolderName + "/Main.docx";
/** The host compares at most 8 MiB before it writes, so a larger file could never be saved. */
const maxWordBytes = 8 * 1024 * 1024;

export const base64Of = (bytes: Uint8Array) => {
  let text = "";
  for (let at = 0; at < bytes.length; at += 32768)
    text += String.fromCharCode(...bytes.subarray(at, at + 32768));
  return btoa(text);
};

/** A Word file of any size the editor can save. The usual read stops at 1 MiB, less than one figure. */
export async function readWordFile(study: EnvironmentProject, relativePath: string) {
  const file = await readStudyFile(study, relativePath, "base64");
  if (!file?.truncated) return file;
  const url = await executeAtomQuery(
    appAtomRegistry,
    assetEnvironment.createUrl({
      environmentId: study.environmentId,
      input: {
        resource: {
          _tag: "draft-workspace-file",
          cwd: study.workspaceRoot,
          path: relativePath,
          disposition: "attachment",
        },
      },
    }),
    { label: "Open Word file", reportFailure: false, refresh: true },
  );
  const base = readPreparedConnection(study.environmentId)?.httpBaseUrl;
  if (url._tag === "Failure" || !base) return file;
  const address = resolveAssetUrl(base, url.value.relativeUrl);
  const response = address ? await fetch(address).catch(() => null) : null;
  if (!response?.ok || Number(response.headers.get("content-length")) > maxWordBytes) return file;
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length > maxWordBytes) return file;
  const contents = base64Of(bytes);
  return { contents, revision: fileContentRevision(contents), truncated: false };
}

/** Search results kept before Kepler stored full records only have "Title · Authors · Year · link". */
function workOf(source: StudioSource): CitedWork {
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
export const styleOf = (draft: Draft): CitationStyle => draft.citations ?? "apa";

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
    await pages.write(draft.body);
    pages.cite(styleOf(draft), await worksOf(study, draft));
    return pages.save();
  };
  // A file the engine reads differently than expected still gets its words, in the plain look.
  const kept = existing && (await build(existing).catch(() => null));
  return kept || build(await wordFromMarkdown(draft.body));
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
