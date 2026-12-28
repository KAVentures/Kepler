import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import {
  citedKeys,
  joinLatex,
  latexTitle,
  numberCitations,
  sourceId,
} from "@t3tools/client-runtime/research-room";
import { newMessageId } from "../lib/utils";
import type { StudioSource } from "./manuscriptWorkflow";
import { appendReferences, parseLibrary, possibleDuplicates } from "./referenceExchange";
import type { Citation } from "./researchPlatforms";
import { shelfFile, type Shelf } from "./studyData";
import { studyFile } from "./studyFiles";

const sameTitle = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

async function texts(files: readonly File[]) {
  const found = new Map<string, string>();
  for (const file of files) {
    if (!/\.zip$/iu.test(file.name)) {
      if (file.size > 10_000_000) throw new Error("LaTeX file too large");
      found.set(file.name, await file.text());
      continue;
    }
    const { boundedZip, ARCHIVE_MAX_BYTES, ARCHIVE_ENTRY_MAX_BYTES } =
      await import("@t3tools/client-runtime/zip/bounded-zip");
    if (file.size > ARCHIVE_MAX_BYTES) throw new Error("LaTeX project too large");
    const entries = await boundedZip(await file.arrayBuffer(), ARCHIVE_ENTRY_MAX_BYTES);
    for (const [name, entry] of entries)
      if (!entry.directory && /\.(?:tex|bib)$/iu.test(name))
        found.set(name, new TextDecoder().decode(entry.bytes));
  }
  return found;
}

/** Adds the cited records to the library, unless it has them, and numbers the citations. */
export function linkCitations(text: string, bibliography: readonly Citation[], shelf: Shelf) {
  const records = new Map(bibliography.map((record) => [record.key, record]));
  const cited = citedKeys(text);
  const known = cited.flatMap((key) => records.get(key) ?? []);
  const had = possibleDuplicates(shelf, known);
  const matches = (item: StudioSource, record: Citation) =>
    (record.doi !== "" && item.record?.doi.toLowerCase() === record.doi.toLowerCase()) ||
    sameTitle(item.record?.title ?? item.title, record.title);
  const next = appendReferences(
    shelf,
    known.filter((_, i) => !had[i]),
    () => newMessageId(),
  );
  const ids = new Map<string, string>();
  const sources = new Map<string, StudioSource>();
  for (const record of known) {
    const at = next.items.findIndex((item) => matches(item, record));
    const item = next.items[at];
    if (!item) continue;
    ids.set(record.key!, sourceId(item, at));
    // The key belongs to this manuscript, so only the draft's copy of the source holds it.
    if (!sources.has(item.id))
      sources.set(item.id, { ...item, record: { ...(item.record ?? record), key: record.key! } });
  }
  return {
    text: numberCitations(text, ids),
    sources: [...sources.values()],
    shelf: next,
    added: next.items.length - shelf.items.length,
    unknown: cited.filter((key) => !ids.has(key)),
  };
}

export async function readLatex(project: EnvironmentProject, files: readonly File[]) {
  const found = await texts(files);
  const joined = joinLatex(found);
  if (!joined) throw new Error("No main LaTeX file");
  const library = studyFile(project, shelfFile);
  await library.load();
  const { value, status, problem } = library.getSnapshot();
  if (status !== "ready" || problem) throw new Error("Library unavailable");
  const bibliography: Citation[] = [];
  const unreadable: string[] = [];
  for (const [name, contents] of found) {
    if (!/\.bib$/iu.test(name) || !contents.trim()) continue;
    try {
      bibliography.push(...parseLibrary(contents, new Date().toISOString(), 20_000).records);
    } catch {
      unreadable.push(name);
    }
  }
  return {
    ...linkCitations(joined.text, bibliography, value),
    base: value,
    title: latexTitle(joined.text),
    main: joined.main,
    others: joined.others,
    missing: joined.missing,
    unreadable,
  };
}
