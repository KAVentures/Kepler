import {
  citationMarkers,
  type CitedWork,
  findQuote,
  sourceId,
  type SourceMatch,
  uncheckedClaims,
} from "@t3tools/client-runtime/research-room";
import { workOf } from "./manuscriptFile";
import { openPaper } from "./paperFiles";
import { checkReferences, type ReferenceCheck } from "./publishedRecords";
import type { Citation } from "./researchPlatforms";
import { draftFile, papersFile, shelfFile } from "./studyData";
import { studyFile } from "./studyFiles";

type Study = Parameters<typeof openPaper>[0];
/** Where a quote stands in what is saved. */
export type Place = { text: string; source?: string; paper?: string; page?: number };
export type CheckedRow = { row: SourceMatch; place: Place | undefined; settled: boolean };
export type CheckedSource = {
  /** Such as S3, or the whole entry of a reference typed as plain text. */
  id: string;
  /** Null when the manuscript cites a number that is not among the sources. */
  title: string | null;
  reference: ReferenceCheck | "waiting" | null;
  rows: CheckedRow[];
};
export type CheckedCitations = { sources: CheckedSource[]; left: string[] };

const numbered = (id: string) => /^S\d+$/u.test(id);

/** Nothing about this source or what it is cited for needs a decision. */
const settled = ({ reference, rows }: CheckedSource) =>
  (reference === "waiting" || (reference?.status === "real" && !reference.wrong.length)) &&
  rows.every((row) => row.settled);

/**
 * Looks up every cited source and every quote, so that an AI cannot vouch for itself. Shows what it
 * has each time a source is found. False when the saved sources could not be opened.
 */
export async function checkCitations(
  study: Study,
  rows: readonly SourceMatch[],
  show: (checked: CheckedCitations) => void,
): Promise<boolean> {
  const [shelf, papers, draft] = await Promise.all([
    studyFile(study, shelfFile).opened(),
    studyFile(study, papersFile).opened(),
    studyFile(study, draftFile).opened(),
  ]);
  if (!shelf || !papers || !draft) return false;
  const works = new Map<string, CitedWork>();
  const saved: Place[] = [];
  for (const items of [shelf.items, draft.sources])
    for (const [i, item] of items.entries()) {
      works.set(sourceId(item, i), workOf(item));
      saved.push({ text: item.text, source: sourceId(item, i) });
    }
  const cited = new Set([
    ...Array.from(citationMarkers(draft.body), ({ id }) => id),
    ...rows.map(({ source }) => source),
  ]);
  const references = new Map<string, CitedWork | string>();
  for (const id of cited) {
    const reference = numbered(id) ? works.get(id) : id;
    if (reference) references.set(id, reference);
  }
  const pages: Place[] = [];
  for (const item of papers.items) {
    const paper = await openPaper(study, item);
    paper?.pages.forEach((text, i) => pages.push({ text, paper: item.title, page: i + 1 }));
  }
  let sources = [...cited].map((id): CheckedSource => ({
    id,
    title: numbered(id) ? (works.get(id)?.title ?? null) : id,
    reference: references.has(id) ? "waiting" : null,
    rows: rows
      .filter(({ source }) => source === id)
      .map((row): CheckedRow => {
        const place = findQuote(row.quote, [
          ...saved.filter(({ source }) => source === id),
          ...pages,
          ...saved,
        ]);
        const placed =
          place !== undefined && (!numbered(id) || !place.source || place.source === id);
        return { row, place, settled: row.match === "yes" && placed };
      }),
  }));
  const left = uncheckedClaims(draft.body, rows);
  // What needs a decision comes first.
  const first = () =>
    sources.toSorted((one, other) => Number(settled(one)) - Number(settled(other)));
  sources = first();
  show({ sources, left });
  await checkReferences(references, (id, reference) => {
    sources = sources.map((source) => (source.id === id ? { ...source, reference } : source));
    show({ sources, left });
  });
  show({ sources: first(), left });
  return true;
}

/** Puts the published details in place of those of a source, also in the reference list. */
export async function correctReference(study: Study, id: string, record: Citation) {
  const [shelf, draft] = [studyFile(study, shelfFile), studyFile(study, draftFile)];
  if (!(await shelf.opened()) || !(await draft.opened())) return false;
  const corrected = <S extends Parameters<typeof workOf>[0]>(items: readonly S[]) =>
    items.map((item, i) =>
      sourceId(item, i) === id
        ? {
            ...item,
            record: { ...item.record, ...record, abstract: record.abstract || item.text },
            title: [record.title, record.date, record.doi || record.url]
              .filter(Boolean)
              .join(" · "),
          }
        : item,
    );
  const sources = shelf.getSnapshot().value;
  if (!(await shelf.save({ ...sources, items: corrected(sources.items) }, true))) return false;
  const now = draft.getSnapshot().value;
  if (!(await draft.save({ ...now, sources: corrected(now.sources) }, true))) return false;
  const { manuscriptSession } = await import("./manuscriptSession");
  const session = manuscriptSession(study);
  // The pages may not be open yet.
  if (!(await session.cite())) {
    await session.load();
    await session.cite();
  }
  return true;
}
