import type { Citation } from "./researchPlatforms";
import type { Shelf } from "./studyData";

type Format = "RIS" | "CSL JSON" | "BibTeX" | "PubMed";
type Fields = Record<string, string[]>;
const line = (value: unknown) =>
  typeof value === "string" || typeof value === "number"
    ? String(value)
        .replace(/[\s\u0000]+/gu, " ")
        .trim()
    : "";
const doi = (value: string) =>
  line(value).replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/iu, "");
const titleKey = (title: string) => line(title).normalize("NFKC").toLowerCase();
const year = (value: string) => value.match(/\b\d{4}\b/u)?.[0] ?? "";
const publicUrl = (value: string) => (/^https?:\/\/[^\s]+$/iu.test(value) ? value : "");
const object = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

function fromFields(format: Format, fields: Fields, at: string): Citation | undefined {
  const get = (...tags: string[]) => tags.map((key) => line(fields[key]?.[0])).find(Boolean) ?? "";
  const title = get("TI", "T1", "CT", "title");
  if (!title) return;
  const identifier = doi(get("DO", "doi"));
  const authors = fields.AU ?? fields.A1 ?? fields.author ?? [];
  return {
    platform: format,
    identifier: identifier || get("ID", "id"),
    doi: identifier,
    title,
    authors: authors.map(line).filter(Boolean),
    date: get("PY", "Y1", "DA", "year", "date"),
    abstract: get("AB", "N2", "abstract"),
    url: publicUrl(get("UR", "url")),
    journal: get("JF", "JO", "T2", "journal", "journaltitle", "booktitle"),
    volume: get("VL", "volume"),
    issue: get("IS", "number"),
    pages: get("pages") || [get("SP"), get("EP")].filter(Boolean).join("-"),
    version: get("version"),
    files: [],
    via: format,
    imported: at,
    ...(format === "BibTeX" && fields.id?.[0] && { key: fields.id[0] }),
  };
}

function fromCsl(input: unknown, at: string) {
  const item = object(input);
  const authors = Array.isArray(item.author)
    ? item.author.map((value) => {
        const a = object(value);
        return line(a.literal) || [line(a.family), line(a.given)].filter(Boolean).join(", ");
      })
    : [];
  const dates = object(item.issued)["date-parts"];
  const date = Array.isArray(dates) && Array.isArray(dates[0]) ? line(dates[0][0]) : "";
  return fromFields(
    "CSL JSON",
    {
      id: [line(item.id)],
      title: [line(item.title)],
      author: authors,
      doi: [line(item.DOI)],
      year: [date],
      abstract: [line(item.abstract)],
      url: [line(item.URL)],
      journal: [line(item["container-title"])],
      volume: [line(item.volume)],
      number: [line(item.issue)],
      pages: [line(item.page)],
      version: [line(item.version)],
    },
    at,
  );
}

function risRecords(raw: string) {
  const items: Fields[] = [];
  let fields: Fields | undefined;
  let key = "";
  for (const row of raw.split(/\r\n?|\n/u)) {
    const tag = /^([A-Z0-9]{2})\s{1,2}-\s?(.*)$/u.exec(row);
    if (!tag) {
      if (fields && key && row.trim()) {
        const values = fields[key]!;
        values[values.length - 1] += " " + row.trim();
      }
      continue;
    }
    key = tag[1]!;
    if (key === "TY") {
      if (fields) throw new Error("Unterminated RIS record");
      fields = {};
    }
    if (!fields) throw new Error("Missing RIS start");
    if (key === "ER") {
      items.push(fields);
      fields = undefined;
      continue;
    }
    (fields[key] ??= []).push(tag[2]!);
  }
  if (fields) throw new Error("Missing RIS terminator");
  return items;
}

const accents: Record<string, string> = {
  "`": "\u0300",
  "'": "\u0301",
  "^": "\u0302",
  "~": "\u0303",
  "=": "\u0304",
  u: "\u0306",
  ".": "\u0307",
  '"': "\u0308",
  r: "\u030a",
  H: "\u030b",
  v: "\u030c",
  c: "\u0327",
  k: "\u0328",
};
const letters: Record<string, string> = {
  ss: "ß",
  o: "ø",
  O: "Ø",
  l: "ł",
  L: "Ł",
  ae: "æ",
  AE: "Æ",
  oe: "œ",
  OE: "Œ",
  aa: "å",
  AA: "Å",
  i: "ı",
};
// Accents, escapes and case braces become plain text. Math and other commands stay as written.
function plainTex(value: string) {
  const text = value
    .replace(
      /\\(?:([`'^~=."])\s*|([uvHckr])(?=[\s{])\s*)(?:\{\\?(\p{L})\}|\\?(\p{L})(?!\p{L}{2,}\{))/gu,
      (_, sign, word, braced, bare) => (braced ?? bare) + accents[sign ?? word],
    )
    .replace(
      /\\(ss|ae|AE|oe|OE|aa|AA|o|O|l|L|i)(?:\{\}|(?![A-Za-z])\s?)/gu,
      (_, name) => letters[name]!,
    )
    .normalize("NFC");
  return text.includes("$")
    ? text
    : text.replace(/\\([&%#_])/gu, "$1").replace(/(?<!\\[A-Za-z]*)[{}]/gu, "");
}

const bibFields = new Set([
  "title",
  "doi",
  "author",
  "year",
  "date",
  "abstract",
  "journal",
  "journaltitle",
  "volume",
  "number",
  "pages",
  "url",
  "booktitle",
  "version",
]);
// A shorthand is replaced only when the file defines it. An undefined one in a field that Kepler
// keeps rejects the file rather than guessing bibliographic text. No TeX commands are evaluated.
function bibRecords(raw: string) {
  const items: Fields[] = [];
  const shorthands = new Map<string, string>();
  let i = 0;
  function spaces() {
    while (i < raw.length) {
      if (raw[i] === "%") {
        while (i < raw.length && raw[i] !== "\n") i++;
      } else if (/\s/u.test(raw[i]!)) i++;
      else break;
    }
  }
  function take(char: string) {
    spaces();
    if (raw[i++] !== char) throw new Error("Invalid BibTeX delimiter");
  }
  function token() {
    spaces();
    const start = i;
    while (i < raw.length && /[a-z0-9_:.+-]/iu.test(raw[i]!)) i++;
    if (i === start) throw new Error("Expected BibTeX identifier");
    return raw.slice(start, i).toLowerCase();
  }
  function part(keep: boolean) {
    spaces();
    const opening = raw[i];
    if (opening !== "{" && opening !== '"') {
      const value = token();
      if (/^\d+$/u.test(value)) return value;
      const known = shorthands.get(value);
      if (known === undefined && keep) throw new Error("Undefined BibTeX shorthand");
      return known ?? "";
    }
    const end = opening === "{" ? "}" : '"';
    const start = ++i;
    let depth = 0;
    while (i < raw.length) {
      const ch = raw[i++];
      if (ch === "\\") {
        i++;
        continue;
      }
      if (ch === end && !depth) return raw.slice(start, i - 1);
      if (ch === "{") depth++;
      if (ch === "}" && --depth < 0) throw new Error("Unmatched brace");
    }
    throw new Error("Unterminated BibTeX literal");
  }
  function literal(keep: boolean) {
    let value = part(keep);
    for (spaces(); raw[i] === "#"; spaces()) {
      i++;
      value += part(keep);
    }
    return value;
  }
  // Text between entries is a comment in BibTeX, such as the note Mendeley writes at the top.
  const next = () => {
    const entry = /^[ \t]*@/gmu;
    entry.lastIndex = i;
    const found = entry.exec(raw);
    i = found ? entry.lastIndex - 1 : raw.length;
  };
  for (next(); i < raw.length; next()) {
    take("@");
    const kind = token();
    if (kind === "comment") continue;
    spaces();
    const close = raw[i] === "(" ? ")" : "}";
    take(close === ")" ? "(" : "{");
    if (kind === "preamble") {
      literal(false);
      take(close);
      continue;
    }
    if (kind === "string") {
      const name = token();
      take("=");
      shorthands.set(name, literal(true));
      take(close);
      continue;
    }
    const start = i;
    while (i < raw.length && !/[,{}()]/u.test(raw[i]!)) i++;
    const fields: Fields = { id: [line(raw.slice(start, i))] };
    take(",");
    spaces();
    while (raw[i] !== close) {
      const tag = token();
      take("=");
      const keep = bibFields.has(tag);
      const value = literal(keep);
      if (keep) {
        const values = tag === "author" ? value.split(/\s+and\s+/iu) : [value];
        fields[tag] = tag === "url" || tag === "doi" ? values : values.map(plainTex);
      }
      spaces();
      if (raw[i] !== close) take(",");
      spaces();
    }
    take(close);
    items.push(fields);
  }
  return items;
}

// PubMed's own export. Its tags run to four letters and long values wrap onto indented lines.
function pubmedRecords(raw: string) {
  return raw.split(/\r?\n(?=PMID- )/u).map((entry): Fields => {
    const tags: Fields = {};
    let last: string[] | undefined;
    for (const row of entry.split(/\r?\n/u)) {
      const tag = /^([A-Z]{2,4}) *- (.*)$/u.exec(row);
      if (tag) (last = tags[tag[1]!] ??= []).push(tag[2]!);
      else if (last && /^\s+\S/u.test(row)) last[last.length - 1] += " " + row.trim();
    }
    const [doi] = [...(tags.LID ?? []), ...(tags.AID ?? [])].flatMap(
      (value) => /^(\S+) \[doi\]$/u.exec(value.trim())?.[1] ?? [],
    );
    const [pmid = ""] = tags.PMID ?? [];
    return {
      ID: [pmid],
      TI: tags.TI ?? tags.BTI ?? [],
      AU: tags.FAU ?? tags.AU ?? [],
      AB: tags.AB ?? [],
      PY: tags.DP ?? [],
      JF: tags.JT ?? tags.TA ?? [],
      VL: tags.VI ?? [],
      IS: tags.IP ?? [],
      pages: tags.PG ?? [],
      DO: doi ? [doi] : [],
      UR: /^\d+$/u.test(pmid) ? ["https://pubmed.ncbi.nlm.nih.gov/" + pmid + "/"] : [],
    };
  });
}

export function parseLibrary(raw: string, at: string, limit = 1000) {
  const text = raw.replace(/^\uFEFF/u, "").trim();
  const items = text.startsWith("[")
    ? parseCsl(text, at)
    : /^PMID- /u.test(text)
      ? pubmedRecords(text).map((row) => fromFields("PubMed", row, at))
      : /^TY\s{1,2}-/mu.test(text)
        ? risRecords(text.slice(text.search(/^TY\s{1,2}-/mu))).map((row) =>
            fromFields("RIS", row, at),
          )
        : bibRecords(text).map((row) => fromFields("BibTeX", row, at));
  if (!items.length || items.length > limit) throw new Error("Unsupported reference count");
  const records = items.filter((value): value is Citation => value !== undefined);
  return { records, skipped: items.length - records.length };
}
function parseCsl(text: string, at: string) {
  const values: unknown = JSON.parse(text);
  if (!Array.isArray(values)) throw new Error("Expected CSL JSON array");
  return values.map((item) => fromCsl(item, at));
}

export function possibleDuplicates(shelf: Shelf, records: readonly Citation[]) {
  const seenDoi = new Set<string>();
  const seenTitle = new Set<string>();
  function remember(title: string, identifier: string) {
    const key = doi(identifier).toLowerCase();
    const normalized = titleKey(title);
    const duplicate = (key !== "" && seenDoi.has(key)) || seenTitle.has(normalized);
    if (key) seenDoi.add(key);
    if (normalized) seenTitle.add(normalized);
    return duplicate;
  }
  for (const item of shelf.items)
    remember(item.record?.title ?? item.title, item.record?.doi ?? "");
  return records.map((item) => remember(item.title, item.doi));
}

export function appendReferences(
  shelf: Shelf,
  records: readonly Citation[],
  newId: () => string,
): Shelf {
  const added = records.map((record, i) => ({
    id: newId(),
    ref: shelf.next + i,
    record,
    title: [record.title, record.date, record.doi || record.url].filter(Boolean).join(" · "),
    text: record.abstract,
  }));
  return { next: shelf.next + added.length, items: [...shelf.items, ...added] };
}

export function asRis(records: readonly Citation[]) {
  return (
    records
      .map((item) => {
        const field = (tag: string, value: unknown) =>
          line(value) ? [tag + "  - " + line(value)] : [];
        const pages = line(item.pages).split(/\s*(?:--?|–)\s*/u);
        return [
          "TY  - GEN",
          ...field("TI", item.title),
          ...item.authors.flatMap((author) => field("AU", author)),
          ...field("PY", item.date),
          ...field("DO", item.doi),
          ...field("UR", publicUrl(item.url)),
          ...field("JF", item.journal),
          ...field("VL", item.volume),
          ...field("IS", item.issue),
          ...field("SP", pages[0]),
          ...field("EP", pages.slice(1).join("-")),
          ...field("AB", item.abstract),
          "ER  - ",
        ].join("\r\n");
      })
      .join("\r\n\r\n") + "\r\n"
  );
}

export function asCsl(records: readonly Citation[]) {
  return (
    JSON.stringify(
      records.map((item, i) => {
        const issued = year(line(item.date));
        return {
          id: "kepler-" + (i + 1),
          type: "document",
          title: item.title,
          author: item.authors.map((literal) => ({ literal })),
          ...(issued ? { issued: { "date-parts": [[Number(issued)]] } } : {}),
          DOI: item.doi || undefined,
          URL: publicUrl(item.url) || undefined,
          abstract: item.abstract || undefined,
          "container-title": item.journal,
          volume: item.volume,
          issue: item.issue,
          page: item.pages,
          version: item.version || undefined,
        };
      }),
      null,
      2,
    ) + "\n"
  );
}

// Bibliography fields are untrusted text. Escape TeX control characters on export.
function escapeTex(value: string) {
  const replacements: Record<string, string> = {
    "\\": "\\textbackslash{}",
    "~": "\\textasciitilde{}",
    "^": "\\textasciicircum{}",
  };
  return line(value).replace(/[\\{}$%&#_^~]/gu, (c) => replacements[c] ?? "\\" + c);
}
export function asBib(records: readonly Citation[], keys?: readonly string[]) {
  return (
    records
      .map((item, i) => {
        const fields = [
          ["title", item.title],
          ["author", item.authors.map(escapeTex).join(" and ")],
          ["year", year(line(item.date))],
          ["doi", item.doi],
          ["url", publicUrl(item.url)],
          ["journal", item.journal],
          ["volume", item.volume],
          ["number", item.issue],
          ["pages", item.pages],
          ["abstract", item.abstract],
        ] as const;
        return (
          (keys && item.journal ? "@article{" : "@misc{") +
          (keys?.[i] ?? "kepler" + (i + 1)) +
          ",\n" +
          fields
            .filter(([, value]) => value)
            .map(
              ([name, value]) =>
                "  " + name + " = {" + (name === "author" ? value : escapeTex(value ?? "")) + "}",
            )
            .join(",\n") +
          "\n}"
        );
      })
      .join("\n\n") + "\n"
  );
}

export const downloadText = (name: string, contents: string) =>
  downloadBlob(name, new Blob([contents], { type: "text/plain;charset=utf-8" }));
export function downloadBlob(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
