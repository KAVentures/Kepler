import type { SourceMatch } from "./manuscriptChanges.ts";
import { auditCitations } from "./researchEvidence.ts";

/** Text as its words and numbers, so line breaks, ligatures and quotation marks do not matter. */
const words = (text: string) =>
  ` ${text
    .normalize("NFKC")
    .replaceAll("\u00AD", "")
    .replaceAll(/(\p{L})[-\u2010]\s*\n\s*(\p{L})/gu, "$1$2")
    .replaceAll("\u2212", "-")
    .toLowerCase()
    .replaceAll(/(?<=^|[\s(])-(?=\d)/gu, "minus")
    .replaceAll(/[^\p{L}\p{M}\p{N}<>=%\u00B1]+/gu, " ")
    .trim()} `;

/** Where a quote stands word for word. A quote may leave words out where it says so with "...". */
export function findQuote<P extends { readonly text: string }>(
  quote: string,
  places: readonly P[],
): P | undefined {
  const parts = quote.split(/\[?(?:\.{3}|\u2026)\]?/u).flatMap((part) => {
    const text = words(part);
    return text.trim() ? [text] : [];
  });
  // Three words or fewer stand in almost any paper.
  if (parts.join("").trim().split(/\s+/u).length < 4) return undefined;
  return places.find((place) => {
    const text = words(place.text);
    let from = 0;
    return parts.every((part) => {
      const at = text.indexOf(part, from);
      from = at + part.length - 1;
      return at >= 0;
    });
  });
}

/** Sentences of the manuscript that cite a source and are not among the checked ones. */
export function uncheckedClaims(body: string, matches: readonly SourceMatch[]): string[] {
  const checked = matches.map(({ sentence, source }) => ({
    source,
    text: words(sentence.replaceAll(/\[S\d+(?:\s*[,;]\s*S\d+)*\]/giu, "")),
  }));
  const left = auditCitations(body, []).filter(({ id, claim }) => {
    const text = words(claim.replaceAll(/\[S\d+(?:\s*[,;]\s*S\d+)*\]/giu, ""));
    return (
      text.trim() &&
      !checked.some(
        (row) => row.source === id && (row.text.includes(text) || text.includes(row.text)),
      )
    );
  });
  return [...new Set(left.map(({ claim }) => claim))];
}
