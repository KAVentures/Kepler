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

// The same pages are searched for every quote of a reply.
const known = new WeakMap<object, string>();
function wordsOf(place: { readonly text: string }) {
  const text = known.get(place) ?? words(place.text);
  known.set(place, text);
  return text;
}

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
    const text = wordsOf(place);
    let from = 0;
    return parts.every((part) => {
      const at = text.indexOf(part, from);
      from = at + part.length - 1;
      return at >= 0;
    });
  });
}

/** The pieces of a page, as a PDF or a line break splits it, that hold a quote. */
export function quotePieces(pieces: readonly string[], quote: string): [number, number] | null {
  const holds = (from: number, to: number) =>
    findQuote(quote, [{ text: pieces.slice(from, to).join(" ") }]) !== undefined;
  if (!holds(0, pieces.length)) return null;
  /** The first count for which this is true, when it stays true from there on. */
  const first = (from: number, to: number, test: (at: number) => boolean) => {
    let [low, high] = [from, to];
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (test(middle)) high = middle;
      else low = middle + 1;
    }
    return low;
  };
  const end = first(0, pieces.length, (at) => holds(0, at));
  return [first(0, end, (at) => !holds(at + 1, end)), end];
}

const letters = (text: string) => text.normalize("NFKC").toLowerCase().replaceAll(/\P{L}/gu, "");

/** Whether a text holds this sentence, however its citations are shown there. */
export function hasSentence(text: string, sentence: string) {
  const all = letters(text);
  const parts = sentence.split(/\[[^\]]*\d\]|~?\\cite\w*(?:\[[^\]]*\])*\{[^}]*\}/u).map(letters);
  let from = 0;
  return (
    parts.join("").length > 11 &&
    parts.every((part) => {
      const at = all.indexOf(part, from);
      from = at + part.length;
      return at >= 0;
    })
  );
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
