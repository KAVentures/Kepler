import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { isLatex } from "@t3tools/client-runtime/research-room";
import { fileContentRevision } from "@t3tools/shared/fileContentRevision";
import { exportLatex } from "./latexExport";
import { type Draft, draftJson } from "./manuscriptWorkflow";
import { isDraft, versionsFile, wordCount, type Version } from "./studyData";
import { readStudyFile, studyFile, studyFolderName, writeStudyFile } from "./studyFiles";
import { base64Of, readWordFile } from "./largeFiles";
import { mainPath, wordOfDraft } from "./manuscriptFile";
import { markdownFromWord } from "./wordFile";

const versionData = (number: number) => `${studyFolderName}/data/versions/${number}.json`;
export const fileName = (name: string) =>
  name
    // Windows refuses control characters in file names.
    .replaceAll(/[<>:"/\\|?*\u0000-\u001f]/gu, " ")
    .replaceAll(/\s+/gu, " ")
    .trim()
    .slice(0, 60)
    .replace(/[. ]+$/u, "");

export type MainState = "none" | "current" | "edited" | "large" | "unreadable";

export async function readVersion(study: EnvironmentProject, number: number) {
  const file = await readStudyFile(study, versionData(number));
  if (!file || file.revision === null || file.truncated) return null;
  try {
    const data: unknown = JSON.parse(file.contents);
    return isDraft(data) ? data : null;
  } catch {
    return null;
  }
}

/** Adds a numbered Word or LaTeX copy. Existing files are never written over. Null when it did not save. */
export async function saveVersion(
  study: EnvironmentProject,
  draft: Draft,
  name: string,
  word?: string,
): Promise<Version | null> {
  const index = studyFile(study, versionsFile);
  await index.load();
  const { value, status, problem } = index.getSnapshot();
  if (status !== "ready" || problem) return null;
  let number = Math.max(0, ...value.items.map((item) => item.number)) + 1;
  const latex = !word && isLatex(draft.body);
  const main = latex || word ? null : await readWordFile(study, mainPath);
  const path = () =>
    `${studyFolderName}/Versions/${["v" + String(number).padStart(3, "0"), fileName(name)].filter(Boolean).join(" ")}${latex ? ".tex" : ".docx"}`;
  // The list can be missing versions whose files are still in the folder.
  for (let tries = 0; tries < 50; tries++) {
    const [copy, data] = await Promise.all([
      readStudyFile(study, path(), "base64"),
      readStudyFile(study, versionData(number)),
    ]);
    if (!copy || !data) return null;
    if (copy.revision === null && data.revision === null) break;
    number++;
    if (tries === 49) return null;
  }
  const version: Version = {
    number,
    name: name.trim(),
    at: new Date().toISOString(),
    words: wordCount(draft.body),
    file: path(),
  };
  const contents = latex
    ? exportLatex(draft).tex
    : (word ??
      base64Of(
        await wordOfDraft(
          study,
          draft,
          main && !main.truncated ? main.contents || null : null,
        ).catch(() => wordOfDraft(study, draft, null)),
      ));
  if (!latex) version.revision = fileContentRevision(contents);
  const written = await writeStudyFile(
    study,
    version.file,
    contents,
    null,
    latex ? undefined : "base64",
  );
  if (written !== "saved") return null;
  const data = draftJson(draft, 2) + "\n";
  if ((await writeStudyFile(study, versionData(number), data, null)) !== "saved") return null;
  const latest = index.getSnapshot().value;
  return (await index.save({ ...latest, items: [version, ...latest.items] }, true))
    ? version
    : null;
}

/** A copy of the Word file as it is, unless the newest version already is one. */
export async function keepPages(
  study: EnvironmentProject,
  draft: Draft,
  name: string,
  bytes: Uint8Array,
) {
  const contents = base64Of(bytes);
  const index = studyFile(study, versionsFile);
  await index.load();
  const latest = index.getSnapshot().value.items[0];
  if (latest?.revision === fileContentRevision(contents)) return latest;
  return saveVersion(study, draft, name, contents);
}

/** The newest version when it already holds this draft, otherwise a new one. */
export async function keepDraft(study: EnvironmentProject, draft: Draft, name: string) {
  const index = studyFile(study, versionsFile);
  await index.load();
  if (index.getSnapshot().problem) return null;
  const latest = index.getSnapshot().value.items[0];
  const saved = latest && (await readVersion(study, latest.number));
  if (latest && saved && draftJson(saved) === draftJson(draft)) return latest;
  return saveVersion(study, draft, name);
}

export async function mainState(study: EnvironmentProject): Promise<MainState> {
  const index = studyFile(study, versionsFile);
  const file = await readWordFile(study, mainPath);
  if (!file) return "unreadable";
  if (file.revision === null) return "none";
  if (file.revision === index.getSnapshot().value.main?.revision) return "current";
  return file.truncated ? "large" : "edited";
}

/** Writes Main.docx, unless Word or anyone else changed it since Kepler last wrote or read it. */
export async function updateMain(
  study: EnvironmentProject,
  draft: Draft,
  name: string,
): Promise<"saved" | "edited" | "failed"> {
  const version = await keepDraft(study, draft, name);
  const index = studyFile(study, versionsFile);
  const existing = await readWordFile(study, mainPath);
  if (!version || !existing) return "failed";
  const { main } = index.getSnapshot().value;
  if (existing.revision !== null && !main) return "edited";
  if (existing.truncated) return "failed";
  const contents = base64Of(await wordOfDraft(study, draft, existing.contents || null));
  const outcome = await writeStudyFile(
    study,
    mainPath,
    contents,
    existing.revision === null ? null : [main!.revision],
    "base64",
  );
  if (outcome === "changed") return "edited";
  if (outcome !== "saved") return "failed";
  const latest = index.getSnapshot().value;
  const saved = await index.save(
    { ...latest, main: { number: version.number, revision: fileContentRevision(contents) } },
    true,
  );
  return saved ? "saved" : "failed";
}

/**
 * Takes the text of a Main.docx that was edited in Word. The draft it replaces and the Word file
 * itself, with its pictures, comments and layout, are both kept as versions first.
 */
export async function takeWordEdits(
  study: EnvironmentProject,
  draft: Draft,
  names: { before: string; edits: string },
  /** What the researcher chose from the Word text they saw. */
  chosen?: { seen: string; body: string },
): Promise<Draft | null> {
  const file = await readWordFile(study, mainPath);
  if (!file?.revision || file.truncated) return null;
  const next = { ...draft, body: await markdownFromWord(file.contents) };
  if (chosen && chosen.seen !== next.body) return null;
  if (draft.body.trim() && !(await keepDraft(study, draft, names.before))) return null;
  const version = await saveVersion(study, next, names.edits, file.contents);
  if (!version) return null;
  const index = studyFile(study, versionsFile);
  const latest = index.getSnapshot().value;
  const main = { number: version.number, revision: file.revision };
  return (await index.save({ ...latest, main }, true))
    ? { ...next, body: chosen?.body ?? next.body }
    : null;
}
