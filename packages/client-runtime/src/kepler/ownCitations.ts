/** A citation style that is not in the list, as an AI describes it and the pages apply it. */
export interface OwnCitations {
  readonly name: string;
  /** A citation in the text. `item` can hold {number}, {names} and {year}. */
  readonly cite: {
    readonly open: string;
    readonly close: string;
    readonly item: string;
    readonly between: string;
    readonly raised: boolean;
    readonly and: string;
    readonly most: number;
  };
  /** Before each entry of the list, such as "{number}. ". */
  readonly label: string;
  /** One entry of the list. A part in [ ] is left out when a field in it is missing. */
  readonly reference: string;
  readonly authors: {
    readonly first: "family" | "given";
    readonly others: "family" | "given";
    readonly given: (typeof givenNames)[number];
    readonly comma: string;
    readonly between: string;
    readonly last: string;
    /** More authors than `most` are cut to `shown`, and `rest` follows. */
    readonly most: number;
    readonly shown: number;
    readonly rest: string;
  };
  readonly order: "cited" | "name";
  readonly noYear: string;
}
const givenNames = ["J. A.", "J.A.", "J A", "JA", "full"] as const;

const START = "\n\nHow Kepler takes a citation style:\n";
/** Goes along with a request for another style. The app does not show it in the chat. */
export const withStyleGuide = (question: string) =>
  withoutStyleGuide(question) +
  START +
  `- Do not change the text of the manuscript or its markers. Describe the style instead, and Kepler formats every citation and the reference list with it.
- Look up the rules of the style if you are not certain of them, for example in the author guidelines of the journal. If you cannot find it, say so and do not guess.
- If it is the same as apa, vancouver, ama, nature, ieee, harvard, chicago or mla, add one block that opens with \`\`\`json manuscript look and holds {"citations": "vancouver"}.
- Otherwise that block holds an object like this one, which describes numbers in square brackets:
{"citations": {"name": "Name of the style", "cite": {"open": "[", "close": "]", "item": "{number}", "between": ", ", "raised": false, "and": " and ", "most": 2}, "label": "{number}. ", "reference": "{authors}[ ({year})]. {title}.[ *{journal}*][ **{volume}**][({issue})][, {pages}].[ https://doi.org/{doi}]", "authors": {"first": "family", "others": "family", "given": "J.A.", "comma": ", ", "between": ", ", "last": ", and ", "most": 10, "shown": 10, "rest": ", et al."}, "order": "cited", "noYear": "n.d."}}
- "item" is one citation in the text and can hold {number}, or {names} and {year}. "between" separates several. "and" joins two names in the text, and more names than "most" become the first one with et al. "raised" is superscript.
- "reference" is one entry of the list. It can hold {authors}, {year}, {title}, {journal}, {volume}, {issue}, {pages}, {doi} and {link}. Put *stars* around italics and **two** around bold. A part in [ ] is left out when a field in it is missing. "label" stands before each entry and is empty in a style without numbers.
- In "authors", "first" and "others" say whether the family or the given name comes first. "given" is one of "J. A.", "J.A.", "J A", "JA" or "full". "comma" stands between a family name and the given name after it. "last" stands before the last author. More authors than "most" are cut to "shown", followed by "rest".
- "order" is "cited" for the order in the text or "name" for the alphabet.
- Say in one or two sentences what the style looks like and where you found its rules.`;
export function withoutStyleGuide(text: string) {
  const at = text.lastIndexOf(START);
  return at < 0 ? text : text.slice(0, at);
}

type Loose = Record<string, unknown>;
const object = (value: unknown): Loose =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Loose) : {};
const text = (value: unknown, otherwise: string, most = 40) =>
  typeof value === "string" ? value.replaceAll(/\s+/gu, " ").slice(0, most) : otherwise;
const count = (value: unknown, otherwise: number) =>
  typeof value === "number" && value >= 1 ? Math.min(Math.floor(value), 100) : otherwise;

/** Reads a style someone else wrote. Null when it cannot format a citation and a reference. */
export function ownCitations(value: unknown): OwnCitations | null {
  const style = object(value);
  const [cite, authors] = [object(style.cite), object(style.authors)];
  const name = text(style.name, "", 60).trim();
  const item = text(cite.item, "", 100);
  const reference = text(style.reference, "", 500);
  if (!name || !/\{(?:number|names)\}/u.test(item) || !reference.includes("{title}")) return null;
  const numbered = item.includes("{number}");
  const most = count(authors.most, 100);
  return {
    name,
    cite: {
      open: text(cite.open, ""),
      close: text(cite.close, ""),
      item,
      between: text(cite.between, numbered ? "," : "; "),
      raised: cite.raised === true,
      and: text(cite.and, " and "),
      most: count(cite.most, 2),
    },
    label: numbered ? text(style.label, "{number}. ") : text(style.label, ""),
    reference,
    authors: {
      first: authors.first === "given" ? "given" : "family",
      others: authors.others === "given" ? "given" : "family",
      given: givenNames.find((form) => form === authors.given) ?? "J. A.",
      comma: text(authors.comma, ", "),
      between: text(authors.between, ", "),
      last: text(authors.last, " and "),
      most,
      shown: Math.min(count(authors.shown, most), most),
      rest: text(authors.rest, " et al."),
    },
    order:
      style.order === "name" || style.order === "cited" ? style.order : numbered ? "cited" : "name",
    noYear: text(style.noYear, "n.d."),
  };
}
