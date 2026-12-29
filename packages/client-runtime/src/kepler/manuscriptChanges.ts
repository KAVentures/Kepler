import { type CitationStyle, isCitationStyle } from "./citationStyles.ts";
import { isLatex } from "./latex.ts";
import { type OwnCitations, ownCitations } from "./ownCitations.ts";

export interface ManuscriptChange {
  /** Whole lines as they are now. Empty when the text belongs at the end. */
  readonly before: string;
  readonly after: string;
}
export interface ManuscriptComment {
  /** The exact words the comment is about. */
  readonly quote: string;
  readonly text: string;
}
/** A paper a reply wants to cite that is not among the sources yet. */
export interface ProposedSource {
  /** How the changes of the same reply cite it, such as new1. */
  readonly id: string;
  readonly title: string;
  readonly authors: readonly string[];
  readonly year: string;
  readonly journal: string;
  readonly doi: string;
  readonly url: string;
}
/** How a manuscript looks. Sizes are in points and margins in centimetres. */
export interface ManuscriptLook {
  readonly font: string;
  readonly headingFont?: string | undefined;
  readonly size: number;
  readonly lineSpacing: number;
  readonly paragraphGap: number;
  readonly margin: number;
  readonly columns: 1 | 2;
  readonly justified: boolean;
  readonly paper: "a4" | "letter";
  readonly citations?: CitationStyle | OwnCitations | undefined;
}

// The app hides everything from here on, so sent messages are recognized by these exact words.
const START = '\n\nMy manuscript is open beside this chat.\n- Its text is the "body" field in ';
export const ownDraft = "Kepler/data/draft.json";

/** `draft` is where the manuscript is, when it belongs to another project than the chat. */
export const withManuscript = (text: string, draft = ownDraft) =>
  withoutManuscript(text) +
  START +
  draft +
  `. If that file is missing, the manuscript is empty. Read it when my message is about the manuscript.
- Never edit files in the Kepler folder. I decide on every change myself, in the document.
- When you propose wording, add one fenced code block for each change and open it with \`\`\`diff manuscript. Start each line to remove with "-" and each line to add with "+". A paragraph is one line. Copy the lines you remove whole and exactly from the "body" field. To add text at the end, use only "+" lines. To add text in the middle, repeat the paragraph before it as a "-" line and again as a "+" line, then add the new "+" lines.
- To add a figure, save it as a PNG or JPEG file outside the Kepler folder. Then put ![short description](full path of the file) on a "+" line of its own, and its caption on the next "+" line. An image I attached can be used by its own path. In a LaTeX manuscript, use \\includegraphics instead. The "body" field leaves out the figures the document already has.
- When you only want to comment, for example in a review, add one block for each comment and open it with \`\`\`comment manuscript. Start with one line "> " and a few exact words from the text, then write the comment below. It appears in the margin.
- When I ask you to change how the document looks, add one block that opens with \`\`\`json manuscript look and holds an object with "font", "headingFont", "size" (points), "lineSpacing" (1 is single), "paragraphGap" (points), "margin" (cm), "columns" (1 or 2), "justified", "paper" ("a4" or "letter") and "citations" (apa, vancouver, ama, nature, ieee, harvard, chicago or mla). Leave out what should stay as it is.
- Explain your changes briefly outside the blocks.
- The document shows citations in the style I chose, but the "body" field holds them as markers such as [S1]. Keep the markers as they are. Never write a citation such as (Smith, 2020) or a reference list yourself: the document makes both from the markers.
- You can cite every source in ${draft.replace(/draft\.json$/u, "sources.json")}. The one with "ref": 3 is [S3]. To cite or add a paper that is not there, add one block that opens with \`\`\`json manuscript sources and holds a list such as [{"id": "new1", "title": "", "authors": ["Family, Given"], "year": "", "journal": "", "doi": "", "url": ""}], and cite it as [new1] in your changes. Kepler looks it up, adds it to my sources and writes the reference. Only use papers you found or were given, and never invent one.
- When a change adds or rewrites a sentence that cites a source, add one block that opens with \`\`\`json manuscript quotes and holds a list such as [{"sentence": "", "source": "S3", "quote": ""}], with one entry for each such sentence and source. "sentence" is the sentence as you propose it. "quote" is the passage of the source it rests on, copied word for word from its "text" in the sources file, from the saved pages under "data/papers" next to it ("data/papers.json" lists their titles), or from the paper itself. Kepler opens the paper there for me. Leave "quote" empty when you could not open the text, and never fill it in from memory.
- When I ask you to check my citations, go through every sentence that cites something, with a marker such as [S3] or as plain text such as (Smith, 2020). Decide whether that source really is about this and says what my sentence says, for the same people, measure, size and direction. Look for the sentence in it that says the same: in its "text" in the sources file, in the saved pages under "data/papers" next to it ("data/papers.json" lists their titles), or by opening the paper. Then add one block that opens with \`\`\`json manuscript matches and holds a list such as [{"sentence": "", "source": "S3", "quote": "", "match": "yes", "why": ""}], with one entry for each sentence and source. Copy the sentence and the quote word for word. For a citation in plain text, "source" is its whole entry in my reference list, word for word. "match" is "yes" when the quote supports the sentence, "partly" when it says less or something slightly different, "no" when the source says otherwise or is about something else, and "unread" when you could not open the text. Unless it is "yes", say why in one short sentence. Never fill in a quote from memory. Kepler itself looks up whether each source exists and whether each quote is in my saved sources. Outside the block, say only what needs my attention, including claims that cite nothing.`;

export function withoutManuscript(text: string) {
  const at = text.lastIndexOf(START);
  return at < 0 ? text : text.slice(0, at);
}

const blocks = (kind: string) =>
  new RegExp("^(`{3,})" + kind + " manuscript([^\\n]*)\\n([\\s\\S]*?)\\n?^\\1[^\\S\\n]*$", "gmu");
const every = [blocks("diff"), blocks("comment"), blocks("json")];
const found = (answer: string, kind: string) =>
  Array.from(
    answer.replaceAll("\r\n", "\n").matchAll(blocks(kind)),
    ([, , name = "", text = ""]) => ({
      name: name.trim(),
      text,
    }),
  );
const contents = (answer: string, kind: string) => found(answer, kind).map(({ text }) => text);

/** The changes a reply proposes. A block that is still being written is not read yet. */
export const proposedChanges = (answer: string): ManuscriptChange[] =>
  contents(answer, "diff").flatMap((block) => {
    const before: string[] = [];
    const after: string[] = [];
    for (const line of block.split("\n")) {
      if (/^(@@|--- |\+\+\+ )/u.test(line)) continue;
      const text = /^[-+ ]/u.test(line) ? line.slice(1) : line;
      if (!line.startsWith("+")) before.push(text);
      if (!line.startsWith("-")) after.push(text);
    }
    const change = { before: before.join("\n").trim(), after: after.join("\n").trim() };
    return change.before === change.after ? [] : [change];
  });

/** The margin comments of a reply. */
export const proposedComments = (answer: string): ManuscriptComment[] =>
  contents(answer, "comment").flatMap((block) => {
    const [, quoted = "", rest = ""] = /^((?:\s*>[^\n]*\n?)*)([\s\S]*)$/u.exec(block) ?? [];
    const quote = quoted
      .split("\n")
      .map((line) => line.replace(/^\s*>\s?/u, ""))
      .join(" ")
      .trim()
      .replaceAll(/^["“]|["”]$/gu, "");
    const text = rest.trim();
    return quote && text ? [{ quote, text }] : [];
  });

/** A sentence of the manuscript beside the passage of its source it rests on. */
export interface SourceQuote {
  readonly sentence: string;
  /** The source as the manuscript cites it, such as S3, or its whole entry when that is plain text. */
  readonly source: string;
  readonly quote: string;
}
export interface SourceMatch extends SourceQuote {
  readonly why: string;
  readonly match: "yes" | "partly" | "no" | "unread";
}
const matchKinds = ["yes", "partly", "no", "unread"] as const;

/** Sentences with their sources, as a block of this name lists them. */
function quoted(answer: string, name: string) {
  const block = found(answer, "json").findLast((one) => one.name === name)?.text;
  if (block === undefined) return [];
  try {
    const parsed: unknown = JSON.parse(block);
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((entry: Record<string, unknown> | null) => {
      const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
      const sentence = text(entry?.sentence);
      const cited = text(entry?.source);
      const source = /^\[?(S\d+)\]?$/iu.exec(cited)?.[1]!.toUpperCase() ?? cited;
      const match = matchKinds.find((kind) => kind === entry?.match);
      return sentence && source
        ? [{ sentence, source, quote: text(entry?.quote), match, why: text(entry?.why) }]
        : [];
    });
  } catch {
    return [];
  }
}

/** The sentences a reply checked. Null when it checked none. */
export function sourceMatches(answer: string): SourceMatch[] | null {
  const rows = quoted(answer, "matches").flatMap(({ match, ...row }) =>
    match ? [{ ...row, match }] : [],
  );
  return rows.length ? rows : null;
}

/** What the sentences a reply proposes rest on. */
export const proposedQuotes = (answer: string): SourceQuote[] =>
  quoted(answer, "quotes").map(({ sentence, source, quote }) => ({ sentence, source, quote }));

const between = (value: unknown, least: number, most: number) =>
  typeof value === "number" && value >= least && value <= most ? value : undefined;
const fontName = (value: unknown) =>
  typeof value === "string" && /^[\p{L}\p{N} .&-]{2,60}$/u.test(value.trim())
    ? value.trim()
    : undefined;

/** The look a reply proposes, without anything Word could not use. */
export function proposedLook(answer: string): Partial<ManuscriptLook> | null {
  const block = found(answer, "json").findLast(
    ({ name }) => !["sources", "matches", "quotes"].includes(name),
  )?.text;
  if (block === undefined) return null;
  let data: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(block);
    if (typeof parsed !== "object" || parsed === null) return null;
    data = parsed as Record<string, unknown>;
  } catch {
    return null;
  }
  const look = {
    font: fontName(data.font),
    headingFont: fontName(data.headingFont),
    size: between(data.size, 6, 24),
    lineSpacing: between(data.lineSpacing, 0.8, 3),
    paragraphGap: between(data.paragraphGap, 0, 36),
    margin: between(data.margin, 0.5, 6),
    columns: data.columns === 1 || data.columns === 2 ? data.columns : undefined,
    justified: typeof data.justified === "boolean" ? data.justified : undefined,
    paper: data.paper === "a4" || data.paper === "letter" ? data.paper : undefined,
    citations: isCitationStyle(data.citations)
      ? data.citations
      : (ownCitations(data.citations) ?? undefined),
  };
  const known = Object.entries(look).filter(([, value]) => value !== undefined);
  return known.length ? (Object.fromEntries(known) as Partial<ManuscriptLook>) : null;
}

const newId = /^new-?\d+$/iu;

/** The papers a reply wants to add to the sources. */
export function proposedSources(answer: string): ProposedSource[] {
  const sources = new Map<string, ProposedSource>();
  for (const { name, text } of found(answer, "json")) {
    if (name !== "sources") continue;
    let rows: unknown;
    try {
      rows = JSON.parse(text);
    } catch {
      continue;
    }
    for (const row of Array.isArray(rows) ? rows.slice(0, 50) : [rows]) {
      if (typeof row !== "object" || row === null) continue;
      const fields = row as Record<string, unknown>;
      const line = (value: unknown) =>
        typeof value === "string" || typeof value === "number"
          ? String(value).replaceAll(/\s+/gu, " ").trim().slice(0, 1000)
          : "";
      const title = line(fields.title);
      if (!title) continue;
      const id = line(fields.id).toLowerCase();
      const authors = Array.isArray(fields.authors) ? fields.authors : [fields.authors];
      sources.set(newId.test(id) ? id : title, {
        id: newId.test(id) ? id : "",
        title,
        authors: authors.map(line).filter(Boolean).slice(0, 100),
        year: line(fields.year),
        journal: line(fields.journal),
        doi: line(fields.doi).replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/iu, ""),
        url: /^https?:\/\/\S+$/iu.test(line(fields.url)) ? line(fields.url) : "",
      });
    }
  }
  return [...sources.values()];
}

const newMarkers = /\[\s*(?:S\d+|new-?\d+)(?:[\s,;]*(?:S\d+|new-?\d+))*\s*\]/giu;
/** Puts the permanent numbers of added sources, such as S7, in place of new1 and so on. */
export const withSourceNumbers = (text: string, numbers: Readonly<Record<string, string>>) =>
  text.replaceAll(newMarkers, (marker) =>
    marker.replaceAll(/new-?\d+/giu, (id) => numbers[id.toLowerCase()] ?? id),
  );

/** A reply as text for the manuscript, without what it proposes elsewhere. */
export const withoutChanges = (answer: string) =>
  every.reduce((text, block) => text.replace(block, ""), answer.replaceAll("\r\n", "\n")).trim();

const referenceList =
  /(?:^|\n)#{1,6}\s+(?:\d+\.?\s*)?(?:references|bibliography|works cited|literature cited)\s*$/iu;

/** Adds text at the end, before the line that closes a LaTeX file and before the references. */
function append(body: string, after: string) {
  const end = body.lastIndexOf("\\end{document}");
  const at = end < 0 ? (referenceList.exec(body)?.index ?? body.length) : end;
  const rest = body.slice(at).replace(/^\s+/u, "");
  return [body.slice(0, at).trimEnd(), after, rest].filter(Boolean).join("\n\n");
}

const figure = /!\[([^\]]*)\]\(((?:[^()]|\([^()]*\))+)\)/gu;
/** The figures of a text, which stand on a line of their own. */
export const figuresIn = (text: string) =>
  text.split("\n").flatMap((line) => {
    const [match] = line.trim().matchAll(figure);
    return match && match[0] === line.trim()
      ? [
          {
            line: match[0],
            description: match[1]!,
            path: match[2]!.trim().replace(/^<(.*)>$/u, "$1"),
          },
        ]
      : [];
  });

const listLine = /^\s*(?:[-*+]|\d+[.)])\s/u;
/** An AI writes one paragraph on each line. In a manuscript an empty line keeps them apart. */
function apart(text: string) {
  let html = 0;
  let last = "";
  const lines: string[] = [];
  for (const line of text
    .replaceAll('\\"', '"')
    .split("\n")
    .flatMap((whole) =>
      /^\s*(?:\||<)/u.test(whole) ? [whole] : whole.replaceAll(figure, "\n$&\n").trim().split("\n"),
    )) {
    const together =
      html > 0 ||
      (listLine.test(line) && (listLine.test(last) || /^\s/u.test(line))) ||
      (line.includes("|") && last.includes("|"));
    if (line.trim() && last.trim() && !together) lines.push("");
    lines.push(line);
    html += (line.match(/<table[\s>]/gu) ?? []).length - (line.match(/<\/table>/gu) ?? []).length;
    last = line;
  }
  return lines.join("\n");
}

const wordsOf = (line: string) =>
  line
    .normalize("NFKC")
    .toLowerCase()
    .replaceAll(figure, "")
    .replaceAll(/<[^>]*>/gu, " ")
    .match(/[\p{L}\p{N}]+/gu) ?? [];
function likeness(a: readonly string[], b: readonly string[]) {
  const left = new Map<string, number>();
  for (const word of a) left.set(word, (left.get(word) ?? 0) + 1);
  let shared = 0;
  for (const word of b) {
    const count = left.get(word) ?? 0;
    if (count) shared++;
    left.set(word, count - 1);
  }
  return (2 * shared) / (a.length + b.length);
}

/**
 * Finds paragraphs an AI did not copy letter by letter. They count only when no other place in the
 * manuscript reads nearly the same. Lines that stay keep the manuscript's own letters.
 */
function applyLoosely(body: string, before: string, after: string): string | null {
  const wanted = before
    .replaceAll('\\"', '"')
    .split("\n")
    .filter((line) => wordsOf(line).length);
  const lines = Array.from(body.matchAll(/[^\n]+/gu), ({ index, 0: text }) => ({
    index,
    text,
    words: wordsOf(text),
  })).filter(({ words }) => words.length);
  const words = wanted.map(wordsOf);
  if (!wanted.length) return null;
  const places = lines.flatMap((_, at) => {
    if (at + wanted.length > lines.length) return [];
    const score = Math.min(...words.map((line, i) => likeness(line, lines[at + i]!.words)));
    return score >= 0.9 ? [{ at, score }] : [];
  });
  const best = places.filter(({ score }) => score === 1);
  const [place, other] = best.length ? best : places;
  if (!place || other) return null;
  const found = lines.slice(place.at, place.at + wanted.length);
  const kept = new Map(wanted.map((line, i) => [line.trim(), found[i]!.text]));
  const next = after
    .split("\n")
    .map((line) => kept.get(line.trim()) ?? line)
    .join("\n");
  const last = found.at(-1)!;
  return body.slice(0, found[0]!.index) + next + body.slice(last.index + last.text.length);
}

/** The manuscript with one change made, or null when its place cannot be told for certain. */
export function applyChange(body: string, { before, after }: ManuscriptChange): string | null {
  const latex = isLatex(body);
  const next = latex ? after : apart(after);
  if (!before) return append(body, next);
  const start = body.indexOf(before);
  const end = start + before.length;
  const certain = start >= 0 && !body.includes(before, start + 1);
  // The marks of a bold line are part of it, also when an AI leaves them out.
  const beside = /[^\n]*$/u.exec(body.slice(0, start))![0] + /^[^\n]*/u.exec(body.slice(end))![0];
  const loose =
    latex || (certain && !/^[*_]+$/u.test(beside)) ? null : applyLoosely(body, before, next);
  return loose ?? (certain ? body.slice(0, start) + next + body.slice(end) : null);
}

const headingLine = /^(#{1,6})\s+(.+?)\s*#*$/u;

/** The headings of a manuscript, without the ones inside a code block. */
export const sectionsOf = (body: string) =>
  body.split("\n").flatMap((line) => {
    const found = headingLine.exec(line);
    return found ? [found[2]!.replaceAll(/[*_]/gu, "")] : [];
  });
