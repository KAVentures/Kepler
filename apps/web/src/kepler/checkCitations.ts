import {
  citationMarkers,
  type CitedWork,
  sourceId,
  type SourceMatch,
  uncheckedClaims,
} from "@t3tools/client-runtime/research-room";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { workOf } from "./manuscriptFile";
import { checkReferences, type ReferenceCheck } from "./publishedRecords";
import type { Citation } from "./researchPlatforms";
import { numbered, type Place, placed, savedPlaces } from "./savedPlaces";
import { draftFile, shelfFile } from "./studyData";
import { studyFile } from "./studyFiles";

type Study = EnvironmentProject;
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
  const places = await savedPlaces(study);
  if (!places) return false;
  const { draft, works } = places;
  const cited = new Set([
    ...Array.from(citationMarkers(draft.body), ({ id }) => id),
    ...rows.map(({ source }) => source),
  ]);
  const references = new Map<string, CitedWork | string>();
  for (const id of cited) {
    const reference = numbered(id) ? works.get(id) : id;
    if (reference) references.set(id, reference);
  }
  let sources = [...cited].map((id): CheckedSource => ({
    id,
    title: numbered(id) ? (works.get(id)?.title ?? null) : id,
    reference: references.has(id) ? "waiting" : null,
    rows: rows
      .filter(({ source }) => source === id)
      .map((row): CheckedRow => {
        const place = places.find(row.quote, id);
        return { row, place, settled: row.match === "yes" && placed(place, id) };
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
