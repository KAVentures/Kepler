import type { OwnCitations } from "./ownCitations.ts";

export const citationStyles = {
  apa: "APA",
  vancouver: "Vancouver",
  ama: "AMA",
  nature: "Nature",
  ieee: "IEEE",
  harvard: "Harvard",
  chicago: "Chicago (author-date)",
  mla: "MLA",
} as const;
export type CitationStyle = keyof typeof citationStyles;
export const isCitationStyle = (value: unknown): value is CitationStyle =>
  typeof value === "string" && Object.hasOwn(citationStyles, value);

export interface CitedWork {
  readonly title: string;
  readonly authors: readonly string[];
  readonly date: string;
  readonly journal?: string | undefined;
  readonly volume?: string | undefined;
  readonly issue?: string | undefined;
  readonly pages?: string | undefined;
  readonly doi?: string | undefined;
  readonly url?: string | undefined;
}
export type StyledText = { text: string; italic?: boolean; bold?: boolean; raised?: boolean };

type Name = { family: string; given: string };

const particles = /^(?:van|von|de|der|den|del|della|di|da|dos|du|la|le|ten|ter|al|el|bin|ibn)$/iu;

/**
 * Some records hold names in capitals, such as LAHL and VAN DER BERG. Two letters can be initials
 * or a name such as Li, so those stay as they are.
 */
export const plainName = (name: string) =>
  /\p{Lu}{3}/u.test(name) && !/\p{Ll}/u.test(name)
    ? name
        .toLowerCase()
        .split(" ")
        .map((word) =>
          particles.test(word)
            ? word
            : word.replaceAll(/(?:^mc|^|[-'’])\p{Ll}/gu, (start) =>
                start.startsWith("mc") && start.length > 2
                  ? "Mc" + start.at(-1)!.toUpperCase()
                  : start.toUpperCase(),
              ),
        )
        .join(" ")
    : name;

/** "Smith, Jane", "Jane Smith" and "Smith J" all name the same person. */
function personName(raw: string): Name {
  const name = nameParts(raw);
  const family = name.given ? plainName(name.family) : name.family;
  // With its family name in capitals, OLAF is a name and not four initials.
  return family === name.family ? name : { family, given: plainName(name.given) };
}
function nameParts(raw: string): Name {
  const text = raw.replaceAll(/\s+/gu, " ").trim();
  const comma = text.indexOf(",");
  if (comma > 0)
    return { family: text.slice(0, comma).trim(), given: text.slice(comma + 1).trim() };
  const words = text.split(" ");
  if (words.length < 2) return { family: text, given: "" };
  const last = words.at(-1)!;
  if (
    /^(?:\p{Lu}\.?-?){1,4}$/u.test(last) &&
    (/\p{Ll}/u.test(words[0]!) || /^\p{Lu}\.?$/u.test(last))
  )
    return { family: words.slice(0, -1).join(" "), given: last };
  let start = words.length - 1;
  while (start > 1 && particles.test(words[start - 1]!)) start--;
  return { family: words.slice(start).join(" "), given: words.slice(0, start).join(" ") };
}

function initials(given: string, dot: string, gap: string) {
  const parts = given
    .replaceAll(".", " ")
    .split(/\s+/u)
    .filter(Boolean)
    // "JA" is two initials, "Jo" is one name.
    .flatMap((part) => (/^\p{Lu}{2,4}$/u.test(part) ? [...part] : [part]));
  return parts
    .map((part) =>
      part
        .split("-")
        .filter(Boolean)
        .map((half) => [...half][0]!.toUpperCase() + dot)
        .join(dot ? "-" : ""),
    )
    .join(gap);
}

const yearOf = (work: CitedWork) => /\b(?:1[5-9]|20)\d\d\b/u.exec(work.date)?.[0] ?? "";
const doiOf = (work: CitedWork) =>
  (work.doi ?? "").replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/iu, "").trim();
const linkOf = (work: CitedWork) =>
  doiOf(work) ? "https://doi.org/" + doiOf(work) : (work.url ?? "");
const pagesOf = (work: CitedWork) => (work.pages ?? "").replaceAll(/\s*[-–—]+\s*/gu, "–");
const ended = (text: string) => (/[.?!]$/u.test(text) ? text : text + ".");

function joined(names: readonly string[], word: string, comma: boolean) {
  if (names.length < 2) return names.join("");
  const last = names.at(-1)!;
  const rest = names.slice(0, -1);
  return rest.join(", ") + (comma ? ", " : " ") + word + " " + last;
}

const numeric = { vancouver: true, ama: true, nature: true, ieee: true } as const;
const isNumeric = (style: CitationStyle) => Object.hasOwn(numeric, style);

/** The words a text uses for a work: its authors, or the start of its title when it has none. */
function shortAuthors(style: CitationStyle, work: CitedWork) {
  const names = work.authors.filter((name) => name.trim()).map((name) => personName(name).family);
  if (!names.length) {
    const words = work.title.split(/\s+/u);
    const title = words.slice(0, 4).join(" ") + (words.length > 4 ? "…" : "");
    return "“" + title + "”";
  }
  const most = style === "harvard" ? 3 : 2;
  if (names.length > most) return names[0]! + " et al.";
  return joined(names, style === "apa" ? "&" : "and", false);
}

/** 1, 2, 3 and 5 become 1–3 and 5. */
function ranges(numbers: readonly number[], separator: string) {
  const sorted = [...new Set(numbers)].sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const from = i;
    while (sorted[i + 1] === sorted[i]! + 1) i++;
    if (i - from >= 2) parts.push(sorted[from]! + "–" + sorted[i]!);
    else for (let at = from; at <= i; at++) parts.push(String(sorted[at]));
  }
  return parts.join(separator);
}

/** Fills the fields of a style's own pattern in, with *italics* and **bold**. */
function filled(pattern: string, fields: Readonly<Record<string, string>>): StyledText[] {
  let [italic, bold] = [false, false];
  let parts: StyledText[] = [];
  const add = (text: string) => {
    const before = parts.at(-1)?.text ?? "";
    // A title can end with the mark that the pattern puts after it.
    const words = /[.?!]$/u.test(before) ? text.replace(/^\./u, "") : text;
    if (words) parts.push({ text: words, ...(italic && { italic }), ...(bold && { bold }) });
  };
  const write = (some: string) => {
    for (const [token, field] of some.matchAll(/\*\*|\*|\{(\w+)\}|[^*{]+|\{/gu)) {
      if (token === "**") bold = !bold;
      else if (token === "*") italic = !italic;
      else add(field === undefined ? token : (fields[field] ?? ""));
    }
  };
  for (const [part, inside] of pattern.matchAll(/\[([^[\]]*)\]|[^[]+|\[/gu)) {
    const used = Array.from((inside ?? "").matchAll(/\{(\w+)\}/gu), ([, field]) => field!);
    if (inside === undefined || !used.length) write(part);
    else if (used.every((field) => fields[field])) write(inside);
  }
  // Nothing before a missing author leaves its punctuation behind.
  while (parts[0]) {
    const start = parts[0].text.replace(/^[\s.,;:]+/u, "");
    if (start) {
      parts = [{ ...parts[0], text: start }, ...parts.slice(1)];
      break;
    }
    parts = parts.slice(1);
  }
  return parts;
}
const plain = (parts: readonly StyledText[]) => parts.map(({ text }) => text).join("");

function ownEntry(
  { authors: how, reference, noYear }: OwnCitations,
  work: CitedWork,
  letter: string,
) {
  const [dot, gap] = {
    "J. A.": [".", " "],
    "J.A.": [".", ""],
    "J A": ["", " "],
    JA: ["", ""],
    full: ["", ""],
  }[how.given] as [string, string];
  const names = work.authors
    .filter((name) => name.trim())
    .map(personName)
    .map(({ family, given }, i) => {
      const short = how.given === "full" ? given : initials(given, dot, gap);
      if (!short) return family;
      return (i ? how.others : how.first) === "family"
        ? family + how.comma + short
        : short + " " + family;
    });
  const authors =
    names.length > how.most
      ? names.slice(0, how.shown).join(how.between) + how.rest
      : names.length > 1
        ? names.slice(0, -1).join(how.between) + how.last + names.at(-1)!
        : names.join("");
  // Without a year, an optional part goes, and a fixed one says so.
  const pattern = yearOf(work) ? reference : reference.replaceAll(/\{year\}(?![^[]*\])/gu, noYear);
  const parts = filled(pattern, {
    authors,
    year: yearOf(work) && yearOf(work) + letter,
    title: work.title.replace(/[\s.]+$/u, ""),
    journal: work.journal ?? "",
    volume: work.volume ?? "",
    issue: work.issue ?? "",
    pages: pagesOf(work),
    doi: doiOf(work),
    link: linkOf(work),
  });
  const last = parts.at(-1);
  if (last) last.text = last.text.trimEnd();
  return parts;
}

/** A letter for works that share authors and year, such as 2020a and 2020b. */
function suffixes(short: (work: CitedWork) => string, works: ReadonlyMap<string, CitedWork>) {
  const same = new Map<string, string[]>();
  for (const [id, work] of works) {
    const key = short(work) + "|" + yearOf(work);
    same.set(key, [...(same.get(key) ?? []), id]);
  }
  const letters = new Map<string, string>();
  for (const ids of same.values())
    if (ids.length > 1)
      ids
        .sort((a, b) => works.get(a)!.title.localeCompare(works.get(b)!.title))
        .forEach((id, i) => letters.set(id, String.fromCharCode(97 + (i % 26))));
  return letters;
}

function entry(style: CitationStyle, work: CitedWork, letter: string): StyledText[] {
  const names = work.authors.filter((name) => name.trim()).map(personName);
  const parts: StyledText[] = [];
  const add = (text: string, look: Omit<StyledText, "text"> = {}) => {
    if (text) parts.push({ text, ...look });
  };
  const { volume = "", issue = "", journal = "" } = work;
  const year = yearOf(work) && yearOf(work) + letter;
  const pages = pagesOf(work);
  const title = work.title.replace(/[\s.]+$/u, "");
  const doi = doiOf(work);
  const link = linkOf(work);

  if (style === "vancouver" || style === "ama") {
    const all = names.map(({ family, given }) => (family + " " + initials(given, "", "")).trim());
    const shown = all.length > 6 ? all.slice(0, style === "ama" ? 3 : 6) : all;
    add([...shown, ...(all.length > 6 ? ["et al"] : [])].join(", ") + (all.length ? ". " : ""));
    add(ended(title) + " ");
    if (journal) add(journal, { italic: style === "ama" });
    if (journal) add(". ");
    const place = (volume && ";" + volume) + (issue && "(" + issue + ")") + (pages && ":" + pages);
    add(year + place && year + place + ".");
    add(doi ? " doi:" + doi : link && " " + link);
  } else if (style === "nature") {
    const all = names.map(({ family, given }) =>
      [family, initials(given, ".", " ")].filter(Boolean).join(", "),
    );
    if (all.length > 5) {
      add(all[0]! + " ");
      add("et al.", { italic: true });
      add(" ");
    } else add(all.length ? ended(joined(all, "&", false)) + " " : "");
    add(ended(title) + " ");
    add(journal, { italic: true });
    if (journal) add(" ");
    add(volume, { bold: true });
    add((volume && pages ? ", " : "") + pages + (volume || pages ? " " : ""));
    add(year && "(" + year + ").");
    if (!journal) add(link && " " + link);
  } else if (style === "ieee") {
    const all = names.map(({ family, given }) =>
      [initials(given, ".", " "), family].filter(Boolean).join(" "),
    );
    if (all.length > 6) {
      add(all[0]! + " ");
      add("et al.", { italic: true });
      add(", ");
    } else add(all.length ? joined(all, "and", all.length > 2) + ", " : "");
    add("“" + title + ",” ");
    add(journal, { italic: true });
    const rest = [
      volume && "vol. " + volume,
      issue && "no. " + issue,
      pages && (pages.includes("–") ? "pp. " : "p. ") + pages,
      year,
      doi ? "doi: " + doi : link,
    ].filter(Boolean);
    add((journal && rest.length ? ", " : "") + rest.join(", ") + ".");
  } else if (style === "apa") {
    const all = names.map(({ family, given }) =>
      [family, initials(given, ".", " ")].filter(Boolean).join(", "),
    );
    const authors =
      all.length > 20
        ? all.slice(0, 19).join(", ") + ", … " + all.at(-1)!
        : joined(all, "&", all.length > 1);
    const when = "(" + (year || "n.d." + (letter && "-" + letter)) + "). ";
    if (authors) add(ended(authors) + " " + when);
    add(ended(title) + " ");
    if (!authors) add(when);
    add(journal, { italic: true });
    if (journal && (volume || pages)) add(", ");
    add(volume, { italic: true });
    add((issue && "(" + issue + ")") + (volume && pages ? ", " : "") + pages);
    if (journal || volume || pages) add(". ");
    add(link);
  } else if (style === "harvard") {
    const all = names.map(({ family, given }) =>
      [family, initials(given, ".", "")].filter(Boolean).join(", "),
    );
    if (all.length > 3) {
      add(all[0]! + " ");
      add("et al.", { italic: true });
      add(" ");
    } else add(all.length ? joined(all, "and", false) + " " : "");
    if (all.length) add("(" + (year || "no date") + ") ");
    add("‘" + title + "’" + (all.length ? ", " : " "));
    if (!all.length) add("(" + (year || "no date") + ") ");
    add(journal, { italic: true });
    const rest = [
      volume + (issue && "(" + issue + ")"),
      pages && (pages.includes("–") ? "pp. " : "p. ") + pages,
    ].filter(Boolean);
    add((journal && rest.length ? ", " : "") + rest.join(", "));
    if (journal || rest.length) add(". ");
    add(link && "Available at: " + link + ".");
  } else {
    const all = names.map(({ family, given }, i) =>
      i === 0
        ? [family, given].filter(Boolean).join(", ")
        : [given, family].filter(Boolean).join(" "),
    );
    const authors =
      style === "mla"
        ? all.length > 2
          ? all[0]! + ", et al."
          : joined(all, "and", true)
        : all.length > 6
          ? all.slice(0, 3).join(", ") + ", et al."
          : joined(all, "and", true);
    add(authors && ended(authors) + " ");
    if (style === "chicago") add((year || "n.d.") + ". ");
    add("“" + ended(title) + "” ");
    add(journal, { italic: true });
    if (style === "chicago") {
      add((journal && volume ? " " : "") + volume + (issue && " (" + issue + ")"));
      add(pages && ": " + pages);
      if (journal || volume || pages) add(". ");
      add(link && link + ".");
    } else {
      const rest = [
        volume && "vol. " + volume,
        issue && "no. " + issue,
        year,
        pages && (pages.includes("–") ? "pp. " : "p. ") + pages,
        link,
      ].filter(Boolean);
      add((journal && rest.length ? ", " : "") + rest.join(", ") + ".");
    }
  }
  const last = parts.at(-1);
  if (last) last.text = last.text.trimEnd();
  return parts;
}

function byName(
  ids: string[],
  works: ReadonlyMap<string, CitedWork>,
  letters: ReadonlyMap<string, string>,
) {
  const order = (id: string) => {
    const work = works.get(id)!;
    const families = work.authors.map((name) => personName(name).family).join(" ");
    return (families || work.title) + " " + yearOf(work) + (letters.get(id) ?? "");
  };
  ids.sort((a, b) => order(a).localeCompare(order(b)));
}

function formatOwn(
  style: OwnCitations,
  groups: readonly (readonly string[])[],
  works: ReadonlyMap<string, CitedWork>,
) {
  const { open, close, item, between, raised, and, most } = style.cite;
  const short = (work: CitedWork) => {
    const names = work.authors.filter((name) => name.trim()).map((name) => personName(name).family);
    if (!names.length) return shortAuthors("apa", work);
    return names.length > most
      ? names[0]! + " et al."
      : names.length > 1
        ? names.slice(0, -1).join(", ") + and + names.at(-1)!
        : names[0]!;
  };
  const numbered = item.includes("{number}");
  const letters = numbered ? new Map<string, string>() : suffixes(short, works);
  const ids = [...works.keys()];
  if (style.order === "name") byName(ids, works, letters);
  const numbers = new Map(ids.map((id, i) => [id, i + 1]));
  const one = (number: number, id = ids[number - 1]!) => {
    const work = works.get(id)!;
    return plain(
      filled(item, {
        number: String(number),
        names: short(work),
        year: (yearOf(work) || style.noYear) + (letters.get(id) ?? ""),
      }),
    );
  };
  return {
    groups: groups.map((group): StyledText => {
      const cited = group.flatMap((id) => numbers.get(id) ?? []);
      const text = numbered
        ? ranges(cited, "\n")
            .split("\n")
            .map((range) => range.replaceAll(/\d+/gu, (number) => one(Number(number))))
        : cited.map((number) => one(number));
      return { text: open + text.join(between) + close, ...(raised && { raised }) };
    }),
    references: ids.map((id) => {
      const text = ownEntry(style, works.get(id)!, letters.get(id) ?? "");
      const label = style.label.replaceAll("{number}", String(numbers.get(id)));
      return { id, text: label ? [{ text: label }, ...text] : text };
    }),
  };
}

/**
 * Formats every citation of one text. `groups` lists the source ids of each place that cites,
 * in the order they appear.
 */
export function formatCitations(
  style: CitationStyle | OwnCitations,
  groups: readonly (readonly string[])[],
  known: ReadonlyMap<string, CitedWork>,
) {
  const works = new Map<string, CitedWork>();
  for (const id of groups.flat()) {
    const work = known.get(id);
    if (work) works.set(id, work);
  }
  if (typeof style === "object") return formatOwn(style, groups, works);
  const numbers = new Map([...works.keys()].map((id, i) => [id, i + 1]));
  const letters =
    isNumeric(style) || style === "mla"
      ? new Map<string, string>()
      : suffixes((work) => shortAuthors(style, work), works);
  const cite = (ids: readonly string[]): StyledText => {
    const found = ids.filter((id) => works.has(id));
    if (isNumeric(style)) {
      const cited = found.map((id) => numbers.get(id)!);
      if (style === "ieee")
        return { text: ranges(cited, ", ").replaceAll(/\d+/gu, (number) => "[" + number + "]") };
      if (style === "vancouver") return { text: "(" + ranges(cited, ",") + ")" };
      return { text: ranges(cited, ","), raised: true };
    }
    const parts = found.map((id) => {
      const work = works.get(id)!;
      const names = shortAuthors(style, work);
      if (style === "mla") return names;
      const year =
        (yearOf(work) || (style === "harvard" ? "no date" : "n.d.")) + (letters.get(id) ?? "");
      return names + (style === "chicago" ? " " : ", ") + year;
    });
    if (style === "apa") parts.sort((a, b) => a.localeCompare(b));
    return { text: "(" + parts.join("; ") + ")" };
  };
  const ids = [...works.keys()];
  if (!isNumeric(style)) byName(ids, works, letters);
  const references = ids.map((id) => {
    const text = entry(style, works.get(id)!, letters.get(id) ?? "");
    const number = numbers.get(id)!;
    const label = style === "ieee" ? "[" + number + "] " : isNumeric(style) ? number + ". " : "";
    return { id, text: label ? [{ text: label }, ...text] : text };
  });
  return { groups: groups.map(cite), references };
}
