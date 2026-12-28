import { normalizeSearchText } from "@t3tools/shared/searchRanking";
import { sourceId } from "./researchEvidence.ts";
import type { RoomExcerpt } from "./researchRoom.ts";

type LibrarySource = RoomExcerpt & {
  readonly id: string;
  readonly record?: {
    readonly authors: readonly string[];
    readonly journal?: string;
    readonly identifier: string;
    readonly doi: string;
    readonly date: string;
    readonly platform: string;
    readonly url: string;
    readonly version: string;
  };
};

// Older shelves only guaranteed an id, title and excerpt. Don't require a
// complete citation or index internal ids, file paths and private annotations.
export function indexSources<S extends LibrarySource>(sources: readonly S[]) {
  return sources.map((source, i) => {
    const r = source.record;
    const authors = Array.isArray(r?.authors) ? r.authors.filter((a) => typeof a === "string") : [];
    const fields = [
      source.title,
      source.text,
      ...authors,
      r?.journal,
      r?.identifier,
      r?.doi,
      r?.date,
      r?.platform,
      r?.url,
      r?.version,
    ];
    return {
      source,
      label: sourceId(source, i),
      authors,
      text: normalizeSearchText(fields.filter((f) => typeof f === "string").join(" ")),
    };
  });
}

// Keep stable source order. [S1] must not match [S10] or a mention in another
// paper. Unlike keyword search, quote matching uses the original excerpt only.
export function searchSources<S extends LibrarySource>(
  index: ReturnType<typeof indexSources<S>>,
  query: string,
  quote = "",
) {
  const tokens = normalizeSearchText(query).split(" ").filter(Boolean);
  const terms = tokens.map((token) => {
    const ref = /^(?:s([1-9]\d*)|\[s([1-9]\d*)\])$/u.exec(token);
    if (ref) return { label: "S" + (ref[1] ?? ref[2]) };
    return { word: token.replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:)(?=10\.\d+\/)/u, "") };
  });
  return index.filter(
    (row) =>
      (!quote || row.source.text.includes(quote)) &&
      terms.every((term) =>
        term.label !== undefined ? row.label === term.label : row.text.includes(term.word),
      ),
  );
}
