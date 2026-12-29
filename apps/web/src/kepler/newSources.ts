import { type ProposedSource, sourceId } from "@t3tools/client-runtime/research-room";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { newMessageId } from "../lib/utils";
import type { StudioSource } from "./manuscriptWorkflow";
import { appendReferences } from "./referenceExchange";
import { searchPapers } from "./researchPapers";
import { type Citation, importRecords } from "./researchPlatforms";
import { draftFile, shelfFile } from "./studyData";
import { studyFile } from "./studyFiles";

const wordsOf = (text: string) =>
  text
    .normalize("NFKD")
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu) ?? [];
/** Which part of the shorter title is in the other one. Subtitles are often left out. */
function shared(a: string, b: string) {
  const [first, second] = [new Set(wordsOf(a)), new Set(wordsOf(b))];
  const size = Math.min(first.size, second.size);
  return size ? [...first].filter((word) => second.has(word)).length / size : 0;
}
const sameTitle = (a: string, b: string) =>
  wordsOf(a).join(" ") === wordsOf(b).join(" ") ||
  (Math.min(wordsOf(a).length, wordsOf(b).length) >= 4 && shared(a, b) >= 0.9);
const familyOf = (name = "") =>
  wordsOf(name.includes(",") ? name.split(",")[0]! : name.trim().split(/\s+/u).at(-1)!).join(" ");

/** The published record of a paper an AI named, or null when Crossref and arXiv do not know it. */
async function publishedRecord(paper: ProposedSource): Promise<Citation | null> {
  if (paper.doi) {
    const arxiv = /^10\.48550\/arxiv\.(.+)$/iu.exec(paper.doi)?.[1];
    const [record] = await importRecords(arxiv ? "arXiv" : "Crossref", arxiv ?? paper.doi).catch(
      () => [],
    );
    // An AI can put the DOI of one paper beside the title of another.
    if (record && shared(record.title, paper.title) >= 0.6)
      return { ...record, doi: record.doi || paper.doi };
  }
  const author = paper.authors[0] ?? "";
  const found = await searchPapers(
    [paper.title, author].filter(Boolean).join(" "),
    "crossref",
    AbortSignal.timeout(12_000),
  ).catch(() => []);
  const match = found.find(
    ({ record }) =>
      record &&
      sameTitle(record.title, paper.title) &&
      (!author ||
        !record.authors.length ||
        record.authors.some((name) => familyOf(name) === familyOf(author))),
  );
  return match?.record ? { ...match.record, abstract: match.text } : null;
}

export type NewSources = {
  /** The permanent number of each paper, such as S7 for new1. */
  numbers: Record<string, string>;
  added: string[];
  /** Added as the AI wrote them, because no record of them was found. */
  unsure: string[];
};

/** Adds the papers a reply wants to cite to the sources. Null when they could not be saved. */
export async function addNewSources(
  study: EnvironmentProject,
  papers: readonly ProposedSource[],
): Promise<NewSources | null> {
  const known = (items: readonly StudioSource[], title: string, doi: string) => {
    const at = items.findIndex(
      ({ record, title: shown }) =>
        (doi !== "" && record?.doi.toLowerCase() === doi.toLowerCase()) ||
        wordsOf(record?.title ?? shown.split(" · ")[0]!).join(" ") === wordsOf(title).join(" "),
    );
    return at < 0 ? null : sourceId(items[at]!, at);
  };
  const [shelf, drafts] = [studyFile(study, shelfFile), studyFile(study, draftFile)];
  if (!(await shelf.opened())) return null;
  const saved = (title: string, doi: string) =>
    known(shelf.getSnapshot().value.items, title, doi) ??
    known(drafts.getSnapshot().value.sources, title, doi);
  const records = await Promise.all(
    papers.map(async (paper) =>
      saved(paper.title, paper.doi) ? null : await publishedRecord(paper),
    ),
  );
  const result: NewSources = { numbers: {}, added: [], unsure: [] };
  let next = shelf.getSnapshot().value;
  for (const [i, paper] of papers.entries()) {
    const record = records[i];
    let number =
      saved(paper.title, paper.doi) ??
      known(next.items, record?.title ?? paper.title, record?.doi ?? "");
    if (!number) {
      number = "S" + String(next.next);
      const citation: Citation = record
        ? { ...record, imported: new Date().toISOString(), via: "Suggested by an AI" }
        : {
            platform: "CSL JSON",
            identifier: paper.url,
            url: paper.url,
            title: paper.title,
            authors: [...paper.authors],
            date: paper.year,
            // Without a matching record this DOI may belong to another paper.
            doi: "",
            journal: paper.journal,
            version: "",
            files: [],
            abstract: "",
            imported: new Date().toISOString(),
            via: "Suggested by an AI, not found in Crossref",
          };
      next = appendReferences(next, [citation], newMessageId);
      (record ? result.added : result.unsure).push(citation.title);
    }
    if (paper.id) result.numbers[paper.id] = number;
  }
  if (next !== shelf.getSnapshot().value && !(await shelf.save(next, true))) return null;
  return result;
}
