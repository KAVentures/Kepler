import { type CitedWork, findQuote, sourceId } from "@t3tools/client-runtime/research-room";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { workOf } from "./manuscriptFile";
import { openPaper } from "./paperFiles";
import { wordsOf } from "./publishedRecords";
import { draftFile, papersFile, type SavedPaper, shelfFile } from "./studyData";
import { studyFile } from "./studyFiles";

/** A text a quote can stand in: what is saved of a source, or one page of a PDF. */
export type Place = {
  text: string;
  /** Such as S3. Unknown for a PDF whose first page names none of the sources, or several. */
  source?: string;
  paper?: SavedPaper;
  page?: number;
};
export const numbered = (id: string) => /^S\d+$/u.test(id);

/** Everything a quote can be looked up in. Null when the saved sources could not be opened. */
export async function savedPlaces(study: EnvironmentProject) {
  const [shelf, papers, draft] = await Promise.all([
    studyFile(study, shelfFile).opened(),
    studyFile(study, papersFile).opened(),
    studyFile(study, draftFile).opened(),
  ]);
  if (!shelf || !papers || !draft) return null;
  const works = new Map<string, CitedWork>();
  const saved: Place[] = [];
  for (const items of [shelf.items, draft.sources])
    for (const [i, item] of items.entries()) {
      works.set(sourceId(item, i), workOf(item));
      saved.push({ text: item.text, source: sourceId(item, i) });
    }
  const pages: Place[] = [];
  for (const item of papers.items) {
    const paper = await openPaper(study, item);
    if (!paper) continue;
    const front = [{ text: paper.pages[0] ?? "" }];
    const named = [...works].filter(([, { title }]) => findQuote(title, front));
    const source = named.length === 1 ? { source: named[0]![0] } : {};
    for (const [i, text] of paper.pages.entries())
      pages.push({ text, paper: item, page: i + 1, ...source });
  }
  return {
    draft,
    works,
    /** The number a paper got when it was added, or the id as it is when it is not among the sources. */
    numberOf(id: string, paper: { title: string; doi: string } | undefined) {
      const same = (a: string, b: string) =>
        wordsOf(a).length > 0 && wordsOf(a).join(" ") === wordsOf(b).join(" ");
      const found = [...works].find(
        ([, work]) => paper && (same(work.doi ?? "", paper.doi) || same(work.title, paper.title)),
      );
      return found?.[0] ?? id;
    },
    /** Where a quote stands, first in the source it is said to come from. */
    find(quote: string, id: string) {
      const own = ({ source }: Place) => source === id;
      return findQuote(quote, [
        // A page can be opened, so it comes before an abstract.
        ...pages.filter(own),
        ...saved.filter(own),
        ...pages.filter(({ source }) => source === undefined),
        ...pages,
        ...saved,
      ]);
    },
  };
}

/** Whether a quote stands where it is said to. A PDF that names no source gets the benefit of the doubt. */
export const placed = (place: Place | undefined, id: string) =>
  place !== undefined && (!numbered(id) || !place.source || place.source === id);
