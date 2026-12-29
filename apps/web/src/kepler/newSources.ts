import { type ProposedSource, sourceId } from "@t3tools/client-runtime/research-room";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { newMessageId } from "../lib/utils";
import type { StudioSource } from "./manuscriptWorkflow";
import { appendReferences } from "./referenceExchange";
import { publishedRecord, wordsOf } from "./publishedRecords";
import type { Citation } from "./researchPlatforms";
import { draftFile, shelfFile } from "./studyData";
import { studyFile } from "./studyFiles";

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
      saved(paper.title, paper.doi) ? null : await publishedRecord(paper).catch(() => null),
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
