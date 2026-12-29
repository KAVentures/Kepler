import type { CitedWork } from "@t3tools/client-runtime/research-room";
import { searchPapers } from "./researchPapers";
import { type Citation, importRecords } from "./researchPlatforms";

export const wordsOf = (text: string) =>
  text
    .normalize("NFKD")
    .replaceAll(/\p{M}/gu, "")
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
const wrote = (author: string, { authors }: Citation) =>
  authors.some((name) => familyOf(name) === familyOf(author));

let last: Promise<unknown> = Promise.resolve();
const pause = () => new Promise((resolve) => setTimeout(resolve, 1000));
/** Crossref refuses anything beyond one request at a time and one a second. */
function inTurn<T>(request: () => Promise<T>): Promise<T> {
  const next = last.then(request);
  last = next.catch(() => undefined).then(pause);
  return next;
}

async function recordOfDoi(doi: string): Promise<Citation | undefined> {
  const arxiv = /^10\.48550\/arxiv\.(.+)$/iu.exec(doi)?.[1];
  const zenodo = /^10\.5281\/zenodo\.(\d+)$/iu.exec(doi)?.[1];
  const [record] = await inTurn(() =>
    importRecords(arxiv ? "arXiv" : zenodo ? "Zenodo" : "Crossref", arxiv ?? zenodo ?? doi),
  ).catch(() => []);
  return record && { ...record, doi: record.doi || doi };
}
type Fits = (record: Citation) => boolean;
/** The records that fit. Europe PMC answers at once, and Crossref knows papers from every field. */
async function search(query: string, fits: Fits): Promise<Citation[]> {
  const look = async (words: string, source: "pmc" | "crossref") =>
    (await searchPapers(words, source, AbortSignal.timeout(20_000)))
      .map(({ record, text }) => ({ ...record, abstract: text }))
      .filter(fits);
  const quick = await look(wordsOf(query).join(" "), "pmc").catch(() => []);
  if (quick.length) return quick;
  const slow = () => inTurn(() => look(query, "crossref"));
  return slow().catch(slow).catch(slow);
}

type Named = { title: string; authors: readonly string[]; doi: string };

/** The published record of a paper, or null when Crossref and arXiv do not know it. */
export async function publishedRecord({ title, authors, doi }: Named): Promise<Citation | null> {
  if (doi) {
    const record = await recordOfDoi(doi);
    // An AI can put the DOI of one paper beside the title of another.
    if (record && shared(record.title, title) >= 0.6) return record;
  }
  const author = authors[0] ?? "";
  const [found] = await search(
    [title, author].filter(Boolean).join(" "),
    (record) =>
      sameTitle(record.title, title) &&
      (!author || !record.authors.length || wrote(author, record)),
  );
  return found ?? null;
}

type Detail = "title" | "authors" | "year" | "doi";
/** What the published records say about a reference. */
export type ReferenceCheck =
  | { status: "real"; record: Citation; wrong: readonly Detail[] }
  /** Its DOI belongs to this other paper, and nothing is known under its own title. */
  | { status: "other"; record: Citation }
  | { status: "missing" }
  /** The records could not be reached, which says nothing about the reference. */
  | { status: "offline" };

const yearOf = (text: string) => Number(/\b(?:1[5-9]|20)\d{2}\b/u.exec(text)?.[0] ?? 0);
/** A paper often comes out online in one year and in print in the next. */
const otherYear = (years: readonly number[], record: Citation) => {
  const published = yearOf(record.date);
  return published > 0 && years.length > 0 && years.every((year) => Math.abs(year - published) > 1);
};

async function checkWork(work: CitedWork): Promise<ReferenceCheck> {
  const { title, authors, date } = work;
  const doi = work.doi ?? "";
  const author = authors[0] ?? "";
  const byDoi = doi ? await recordOfDoi(doi) : undefined;
  let record = byDoi && shared(byDoi.title, title) >= 0.6 ? byDoi : undefined;
  if (!record) {
    const alike = await search([title, author].filter(Boolean).join(" "), (found) =>
      sameTitle(found.title, title),
    );
    // The right title with the wrong authors is a common slip, and worth showing as one.
    record =
      alike.find((found) => !author || wrote(author, found)) ??
      alike.find((found) => wordsOf(found.title).length >= 4);
  }
  if (!record) return byDoi ? { status: "other", record: byDoi } : { status: "missing" };
  const year = yearOf(date);
  const wrong: Detail[] = [];
  if (!sameTitle(record.title, title)) wrong.push("title");
  if (author && record.authors.length && !wrote(author, record)) wrong.push("authors");
  if (otherYear(year ? [year] : [], record)) wrong.push("year");
  if (doi && record.doi && record.doi.toLowerCase() !== doi.toLowerCase()) wrong.push("doi");
  return { status: "real", record, wrong };
}

/** The same for a reference typed as plain text, where only the record tells title from authors. */
async function checkText(text: string): Promise<ReferenceCheck> {
  const has = (part: string) => ` ${wordsOf(text).join(" ")} `.includes(` ${part} `);
  const named = ({ title }: Citation) => {
    const [whole, main] = [wordsOf(title), wordsOf(title.split(/[:?]/u)[0]!)];
    return has(whole.join(" ")) || (main.length >= 4 && has(main.join(" ")));
  };
  const doi = /10\.\d{4,9}\/[^\s"<>]+/u.exec(text)?.[0].replace(/[.,;)\]]+$/u, "") ?? "";
  const byDoi = doi ? await recordOfDoi(doi) : undefined;
  const alike = byDoi && named(byDoi) ? [byDoi] : await search(text.slice(0, 500), named);
  const wrote = ({ authors }: Citation) => !authors.length || has(familyOf(authors[0]));
  const record = alike.find(wrote) ?? alike.find(({ title }) => wordsOf(title).length >= 4);
  if (!record) return byDoi ? { status: "other", record: byDoi } : { status: "missing" };
  const years = (text.replace(doi, "").match(/\b(?:1[5-9]|20)\d{2}\b/gu) ?? []).map(Number);
  const wrong: Detail[] = [];
  if (!wrote(record)) wrong.push("authors");
  if (otherYear(years, record)) wrong.push("year");
  if (doi && record !== byDoi) wrong.push("doi");
  return { status: "real", record, wrong };
}

const known = new Map<string, ReferenceCheck>();

/** Looks each reference up in the published records, and tells each result as it comes. */
export async function checkReferences(
  references: ReadonlyMap<string, CitedWork | string>,
  tell: (id: string, check: ReferenceCheck) => void,
) {
  for (const [id, reference] of references) {
    const key = JSON.stringify(reference);
    const check =
      known.get(key) ??
      (await (typeof reference === "string" ? checkText(reference) : checkWork(reference)).catch(
        (): ReferenceCheck => ({ status: "offline" }),
      ));
    if (check.status !== "offline") known.set(key, check);
    tell(id, check);
  }
}
