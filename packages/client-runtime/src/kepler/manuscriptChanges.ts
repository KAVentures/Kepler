import { type CitationStyle, isCitationStyle } from "./citationStyles.ts";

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
  readonly citations?: CitationStyle | undefined;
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
- When you only want to comment, for example in a review, add one block for each comment and open it with \`\`\`comment manuscript. Start with one line "> " and a few exact words from the text, then write the comment below. It appears in the margin.
- When I ask you to change how the document looks, add one block that opens with \`\`\`json manuscript look and holds an object with "font", "headingFont", "size" (points), "lineSpacing" (1 is single), "paragraphGap" (points), "margin" (cm), "columns" (1 or 2), "justified", "paper" ("a4" or "letter") and "citations" (apa, vancouver, ama, nature, ieee, harvard, chicago or mla). Leave out what should stay as it is.
- Explain your changes briefly outside the blocks.
- The document shows citations in the style I chose, but the "body" field holds them as markers such as [S1]. Keep the markers as they are, use only markers of sources you were given, and never invent a reference. I write no reference list myself: the document makes it from the markers.`;

export function withoutManuscript(text: string) {
  const at = text.lastIndexOf(START);
  return at < 0 ? text : text.slice(0, at);
}

const blocks = (kind: string) =>
  new RegExp("^(`{3,})" + kind + " manuscript([^\\n]*)\\n([\\s\\S]*?)\\n?^\\1[^\\S\\n]*$", "gmu");
const every = [blocks("diff"), blocks("comment"), blocks("json")];
const contents = (answer: string, kind: string) =>
  Array.from(answer.replaceAll("\r\n", "\n").matchAll(blocks(kind)), ([, , , text = ""]) => text);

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

const between = (value: unknown, least: number, most: number) =>
  typeof value === "number" && value >= least && value <= most ? value : undefined;
const fontName = (value: unknown) =>
  typeof value === "string" && /^[\p{L}\p{N} .&-]{2,60}$/u.test(value.trim())
    ? value.trim()
    : undefined;

/** The look a reply proposes, without anything Word could not use. */
export function proposedLook(answer: string): Partial<ManuscriptLook> | null {
  const block = contents(answer, "json").at(-1);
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
    citations: isCitationStyle(data.citations) ? data.citations : undefined,
  };
  const known = Object.entries(look).filter(([, value]) => value !== undefined);
  return known.length ? (Object.fromEntries(known) as Partial<ManuscriptLook>) : null;
}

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

/** The manuscript with one change made, or null when its place cannot be told for certain. */
export function applyChange(body: string, { before, after }: ManuscriptChange): string | null {
  if (!before) return append(body, after);
  const start = body.indexOf(before);
  if (start < 0 || body.includes(before, start + 1)) return null;
  return body.slice(0, start) + after + body.slice(start + before.length);
}

const headingLine = /^(#{1,6})\s+(.+?)\s*#*$/u;

/** The headings of a manuscript, without the ones inside a code block. */
export const sectionsOf = (body: string) =>
  body.split("\n").flatMap((line) => {
    const found = headingLine.exec(line);
    return found ? [found[2]!.replaceAll(/[*_]/gu, "")] : [];
  });
