import {
  type CitationStyle,
  type OwnCitations,
  type CitedWork,
  figuresIn,
  type ManuscriptLook,
  formatCitations,
  type StyledText,
} from "@t3tools/client-runtime/research-room";
import { diffArrays } from "diff";
import type JSZip from "jszip";
import { base64Bytes } from "../lib/base64";
import { textChanges } from "./textChanges";
import {
  markdownFromWord,
  plainMarkdown,
  type WordBlock,
  wordBlocks,
  wordNumbering,
  wordStyles,
} from "./wordFile";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const W14 = "http://schemas.microsoft.com/office/word/2010/wordml";
const W15 = "http://schemas.microsoft.com/office/word/2012/wordml";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const M = "http://schemas.openxmlformats.org/officeDocument/2006/math";
const main = "word/document.xml";
const citationTag = "kepler:";
/** Lines of the reference list. Kepler writes them, so they are never part of the text. */
const referenceStyle = "KeplerReference";
const markers = /\[S\d+(?:\s*[,;]\s*S\d+)*\](?:\s?\[S\d+(?:\s*[,;]\s*S\d+)*\])*/giu;
const referencesHeading =
  /^(?:\d+\.?\s*)?(?:references|bibliography|works cited|literature cited|literaturverzeichnis|literatur|referencias|bibliografía|références|bibliographie|referências|referenser|literatura|bibliografia|список литературы|参考文献|참고문헌)$/iu;

/** A picture file for a figure in the text. */
export type Picture = { bytes: Uint8Array; kind: "png" | "jpeg"; width: number; height: number };
export type Pictures = ReadonlyMap<string, Picture>;

/** Who proposes a change. Without it the change is made at once. */
export type Proposer = { author: string; at: string };

const isW = (node: Node | null, ...names: string[]): node is Element =>
  node instanceof Element && node.namespaceURI === W && names.includes(node.localName);
const kids = (node: Element, ...names: string[]) =>
  [...node.children].filter((child) => isW(child, ...names));
const kid = (node: Element | undefined, name: string) => (node ? kids(node, name)[0] : undefined);
const val = (node: Element | undefined) => node?.getAttributeNS(W, "val") ?? "";
const all = (node: Element | Document, name: string) => [...node.getElementsByTagNameNS(W, name)];

function make(doc: Document, name: string, values: Record<string, string> = {}) {
  const node = doc.createElementNS(W, "w:" + name);
  for (const [key, value] of Object.entries(values)) node.setAttributeNS(W, "w:" + key, value);
  return node;
}
function parse(xml: string) {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw new Error("Unreadable Word file");
  return doc;
}
const parts = (doc: Document, xml: string) =>
  [...parse(`<w:body xmlns:w="${W}">${xml}</w:body>`).documentElement.children].map(
    (node) => doc.importNode(node, true) as Element,
  );
const unwrap = (node: Element) => node.replaceWith(...node.childNodes);

/** Undoes every tracked change that nobody has decided on yet. */
function withoutProposals(root: Element) {
  for (const row of all(root, "tr")) if (kid(kid(row, "trPr"), "ins")) row.remove();
  for (const name of ["ins", "moveTo"])
    for (const node of all(root, name)) if (!isW(node.parentNode, "rPr", "trPr")) node.remove();
  for (const name of ["del", "moveFrom"])
    for (const node of all(root, name)) if (!isW(node.parentNode, "rPr", "trPr")) unwrap(node);
  for (const old of all(root, "delText")) {
    const text = make(old.ownerDocument, "t");
    text.setAttribute("xml:space", "preserve");
    text.textContent = old.textContent;
    old.replaceWith(text);
  }
  for (const name of ["ins", "del", "rPrChange", "pPrChange"])
    for (const node of all(root, name))
      if (isW(node.parentNode, "rPr", "pPr", "trPr")) node.remove();
}
const proposedParagraph = (node: Element) =>
  isW(node, "p") && !!kid(kid(kid(node, "pPr"), "rPr"), "ins");
const proposedTable = (node: Element) =>
  isW(node, "tbl") && kids(node, "tr").every((row) => kid(kid(row, "trPr"), "ins"));

const citedIn = (control: Element) => {
  const tag = val(kid(kid(control, "sdtPr"), "tag"));
  return tag.startsWith(citationTag) ? tag.slice(citationTag.length).split(",") : null;
};
const markerText = (ids: readonly string[]) => ids.map((id) => "[" + id + "]").join("");
const idsIn = (text: string) => [
  ...new Set(Array.from(text.matchAll(/S\d+/giu), ([id]) => id.toUpperCase())),
];

function textRun(doc: Document, text: string, look?: Element) {
  const run = make(doc, "r");
  if (look) run.append(look.cloneNode(true));
  const node = make(doc, "t");
  node.setAttribute("xml:space", "preserve");
  node.textContent = text;
  run.append(node);
  return run;
}

type Atom = { text: string; node: Element; run: Element };

/** The words of a paragraph with the place of each. Pictures, notes and comments stay out of it. */
function atomsOf(paragraph: Element) {
  const atoms: Atom[] = [];
  const visit = (parent: Element) => {
    for (const node of parent.children) {
      if (node.namespaceURI === M && /^oMath/u.test(node.localName)) {
        // An equation is one thing, so its text only says which one it is.
        const parts = [...node.getElementsByTagNameNS(M, "t")].map((part) => part.textContent);
        atoms.push({ text: "$" + parts.join("") + "$", node, run: node });
      } else if (isW(node, "sdt")) {
        const ids = citedIn(node);
        if (ids) atoms.push({ text: markerText(ids), node, run: node });
        else visit(node);
      } else if (isW(node, "r"))
        for (const piece of (node as Element).children) {
          if (isW(piece, "t"))
            atoms.push({ text: piece.textContent ?? "", node: piece, run: node });
          else if (isW(piece, "tab", "br")) atoms.push({ text: " ", node: piece, run: node });
        }
      else if (isW(node, "hyperlink", "sdtContent", "smartTag", "ins")) visit(node);
    }
  };
  visit(paragraph);
  return atoms;
}

/** Makes a run that starts at this place in the paragraph's text, and returns what follows it. */
function splitAt(paragraph: Element, at: number): Element | null {
  let start = 0;
  for (const { text, node, run } of atomsOf(paragraph)) {
    const end = start + text.length;
    if (at < end || (at === start && text)) {
      if (at === start && (run === node || !previousContent(node))) return run;
      if (run === node) return run;
      const rest = run.cloneNode(false) as Element;
      const look = kid(run, "rPr");
      if (look) rest.append(look.cloneNode(true));
      if (at > start) {
        const tail = node.cloneNode(false) as Element;
        tail.setAttribute("xml:space", "preserve");
        node.setAttribute("xml:space", "preserve");
        tail.textContent = text.slice(at - start);
        node.textContent = text.slice(0, at - start);
        rest.append(tail);
        while (node.nextSibling) rest.append(node.nextSibling);
      } else {
        let next: ChildNode | null = node;
        while (next) {
          const after: ChildNode | null = next.nextSibling;
          rest.append(next);
          next = after;
        }
      }
      run.after(rest);
      return rest;
    }
    start = end;
  }
  return null;
}
const previousContent = (node: Element) => {
  const before = node.previousElementSibling;
  return before !== null && !isW(before, "rPr");
};

type Letter = { char: string; bold: boolean; italic: boolean };

/** Markdown of one paragraph as letters with their look. */
function lettersOf(markdown: string): Letter[] {
  const letters: Letter[] = [];
  const add = (text: string, bold: boolean, italic: boolean) => {
    for (const char of text.split(""))
      letters.push({ char: char === "\t" ? " " : char, bold, italic });
  };
  const inline =
    /\\([\\`*_{}[\]()#+\-.!|<>~&])|!\[[^\]]*\]\([^)]*\)|\[\^[^\]]+\]|\[([^\]]+)\]\((?:[^()]|\([^()]*\))*\)|<br\s*\/?>|<\/?[a-z][^>]*>|\*\*(?=\S)(.+?)(?<=\S)\*\*|\*(?=[^\s*])([^*]*[^\s*])\*/giu;
  const read = (text: string, bold: boolean, italic: boolean) => {
    let at = 0;
    for (const match of text.matchAll(inline)) {
      add(text.slice(at, match.index), bold, italic);
      at = match.index + match[0].length;
      if (match[1] !== undefined) add(match[1], bold, italic);
      else if (match[2] !== undefined) read(match[2], bold, italic);
      else if (match[3] !== undefined) read(match[3], true, italic);
      else if (match[4] !== undefined) read(match[4], bold, true);
      else if (/^<br/iu.test(match[0])) add(" ", bold, italic);
    }
    add(text.slice(at), bold, italic);
  };
  read(markdown, false, false);
  return letters;
}

const isHtmlTable = (text: string) => text.startsWith("<table");
const kindOf = (text: string) => {
  if (!text) return "empty";
  if (figuresIn(text).length) return "figure";
  if (isHtmlTable(text)) return "table";
  const heading = /^#{1,6} /u.exec(text)?.[0];
  if (heading) return heading;
  if (/^\s*[-*+] /u.test(text)) return "bullet";
  if (/^\s*\d+[.)] /u.test(text)) return "number";
  if (/^\s*>/u.test(text)) return "quote";
  return text.includes("\n") && text.includes("|") ? "table" : "text";
};
const wordsOf = (text: string) =>
  text.replace(/^\s*(?:#{1,6} |[-*+] |\d+[.)] |>\s?)/u, "").replaceAll("\n", " ");
const plain = (markdown: string) =>
  lettersOf(markdown)
    .map(({ char }) => char)
    .join("");
/** Two blocks with the same key read the same, however their markdown was written. */
const keyOf = (text: string): string => {
  const kind = kindOf(text);
  if (kind === "figure") return text;
  if (isHtmlTable(text)) return "table " + plain(text.replaceAll(/<[^>]*>|\s+/gu, "  ")).trim();
  if (kind === "table")
    return (
      "table " +
      text
        .split("\n")
        .filter((_, i) => i !== 1)
        .map(plain)
        .join("\n")
        .replaceAll(/[\s|]+/gu, " ")
    );
  return kind + " " + plain(wordsOf(text)).replaceAll(/\s+/gu, " ").trim();
};
function alike(a: string, b: string) {
  const words = (text: string) =>
    new Set(
      plain(text)
        .toLowerCase()
        .match(/[\p{L}\p{N}]+/gu),
    );
  const [first, second] = [words(a), words(b)];
  let shared = 0;
  for (const word of first) if (second.has(word)) shared++;
  return shared / Math.max(1, Math.min(first.size, second.size));
}

const oneSpace = (text: string) => text.replaceAll(/\s+/gu, " ").trim();
const wordsIn = (node: Element) =>
  atomsOf(node)
    .map(({ text }) => text)
    .join("");
/** Only words count as text. Pictures and empty lines have none, so no change of the text reaches them. */
const hasWords = (text: string) =>
  kindOf(text) === "table" || oneSpace(plain(wordsOf(text))) !== "";
const escaped = (text: string) => text.replaceAll(/[\\`*[\]<>]/gu, "\\$&");
/** The cells of a table that has merged cells or more than one paragraph in a cell. */
const htmlCells = (text: string) => {
  const table = new DOMParser().parseFromString(text, "text/html").querySelector("table");
  return [...(table?.rows ?? [])].map((row) =>
    [...row.cells].map((cell) =>
      cell.querySelector("table")
        ? null
        : [...cell.children].map((part) => escaped(part.textContent)),
    ),
  );
};

type PageBlock = { node: Element; text: string };

/** One Word file, opened to read its text or change it while everything else stays as it is. */
export class WordPages {
  private nextId: number;
  private constructor(
    private readonly zip: JSZip,
    private readonly doc: Document,
    private readonly styles: Document,
  ) {
    this.nextId =
      Math.max(
        0,
        ...["ins", "del", "id"].flatMap((name) =>
          all(doc, name).map(
            (node) => Number(node.getAttributeNS(W, name === "id" ? "val" : "id")) || 0,
          ),
        ),
      ) + 1;
  }

  static async open(file: Uint8Array | string) {
    const { default: Zip } = await import("jszip");
    const zip = await Zip.loadAsync(typeof file === "string" ? base64Bytes(file) : file);
    const read = async (path: string) => zip.file(path)?.async("string");
    const xml = await read(main);
    if (!xml) throw new Error("Not a Word file");
    return new WordPages(zip, parse(xml), parse((await read("word/styles.xml")) ?? wordStyles));
  }

  async save() {
    const write = new XMLSerializer();
    const declared = (doc: Document) => {
      const xml = write.serializeToString(doc);
      return xml.startsWith("<?xml")
        ? xml
        : '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + xml;
    };
    this.zip.file(main, declared(this.doc));
    this.zip.file("word/styles.xml", declared(this.styles));
    return this.zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
  }

  private get body() {
    return kid(this.doc.documentElement, "body")!;
  }

  /** Paragraphs and tables in reading order, also those inside a content control. */
  private nodes(body: Element) {
    const found: Element[] = [];
    const visit = (parent: Element) => {
      for (const node of parent.children)
        if (isW(node, "p", "tbl")) found.push(node);
        else if (isW(node, "sdt", "sdtContent")) visit(node);
    };
    visit(body);
    return found;
  }

  /**
   * The text of every block, with citations as [S1] and undecided changes left out. The markdown
   * comes from the same Word engine as an import, so a text reads the same either way.
   */
  private async blocks(): Promise<PageBlock[]> {
    const copy = this.doc.cloneNode(true) as Document;
    const originals = this.nodes(this.body);
    const copies = this.nodes(kid(copy.documentElement, "body")!);
    const kept: { node: Element; words: string | null }[] = [];
    for (const [i, node] of copies.entries()) {
      const original = originals[i]!;
      const generated = val(kid(kid(original, "pPr"), "pStyle")) === referenceStyle;
      if (generated || proposedParagraph(original) || proposedTable(original)) {
        node.remove();
        continue;
      }
      withoutProposals(node);
      for (const control of all(node, "sdt")) {
        const ids = citedIn(control);
        if (ids) control.replaceWith(textRun(copy, markerText(ids)));
      }
      const first = isW(node, "p") ? node : all(node, "p")[0];
      kept.push({ node: original, words: first === node ? wordsIn(node) : null });
      const place = textRun(copy, "\uE001" + String(kept.length - 1) + "\uE002");
      const properties = first && kid(first, "pPr");
      if (properties) properties.after(place);
      else first?.prepend(place);
    }
    const { default: Zip } = await import("jszip");
    const zip = new Zip();
    for (const [path, file] of Object.entries(this.zip.files))
      if (!file.dir && !/^word\/media\//u.test(path))
        zip.file(path, await file.async("uint8array"));
    zip.file(main, new XMLSerializer().serializeToString(copy));
    const { exportDocxMarkdown } = await import("@betteroffice/docx");
    const { markdown, truncated } = await exportDocxMarkdown(
      await zip.generateAsync({ type: "uint8array" }),
      { revisionView: "accepted", stories: ["body"], maxBytes: 1024 * 1024 },
    );
    if (truncated) throw new Error("Word file too long");
    // One paragraph can become several blocks, for example around a page break.
    const texts = new Map<number, string>();
    let last = -1;
    for (const part of markdown.split(/^<!-- docx-export:\d+ -->\n?/mu).slice(1)) {
      const found = /\uE001(\d+)\uE002/u.exec(part);
      if (found) last = Number(found[1]);
      const text = plainMarkdown(part.replaceAll(/\uE001\d+\uE002/gu, ""))
        .replace(/^\n+/u, "")
        .trimEnd();
      const before = texts.get(last);
      texts.set(last, before && text ? before + " " + text : before || text);
    }
    return kept.map(({ node, words }, i) => {
      let text = texts.get(i) ?? "";
      if (words !== null) {
        text = text.replaceAll(/\\?\n/gu, " ");
        // What the engine writes for equations and text boxes is not in the words that can change.
        if (oneSpace(plain(wordsOf(text))) !== oneSpace(words))
          text =
            (/^\s*(?:#{1,6} |[-*+] |\d+[.)] |>\s?)/u.exec(text)?.[0] ?? "") +
            plainMarkdown(escaped(words)).trim();
      }
      return { node, text: hasWords(text) ? text : "" };
    });
  }

  /** The text an AI, the checks and the versions work with. */
  async text() {
    let text = "";
    let last = "";
    for (const block of await this.blocks()) {
      if (!block.text) continue;
      const kind = kindOf(block.text);
      const list = kind === "bullet" || kind === "number";
      text += (text && (list && kind === last ? "\n" : "\n\n")) + block.text;
      last = kind;
    }
    return text;
  }

  /**
   * The whole text for another file format, with undecided changes left out. Each picture becomes
   * a file in `figures`. Citations read as on the page, or as [S1] without the reference list.
   */
  async forExport(numbered: boolean) {
    const copy = this.doc.cloneNode(true) as Document;
    const body = kid(copy.documentElement, "body")!;
    for (const node of this.nodes(body))
      if (
        proposedParagraph(node) ||
        proposedTable(node) ||
        (numbered && val(kid(kid(node, "pPr"), "pStyle")) === referenceStyle)
      )
        node.remove();
    withoutProposals(body);
    if (numbered)
      for (const control of all(body, "sdt")) {
        const ids = citedIn(control);
        if (ids) control.replaceWith(textRun(copy, markerText(ids)));
      }
    const links = parse(
      (await this.zip.file("word/_rels/document.xml.rels")?.async("string")) ?? "<none/>",
    );
    const targets = new Map(
      [...links.getElementsByTagName("Relationship")].map((link) => [
        link.getAttribute("Id") ?? "",
        link.getAttribute("Target") ?? "",
      ]),
    );
    const pictures = new Map<string, Uint8Array>();
    const places: { path: string; description: string }[] = [];
    for (const run of all(body, "r"))
      for (const holder of run.children) {
        const tokens: string[] = [];
        const drawings = [...holder.getElementsByTagName("*")];
        // The same picture is there a second time for old versions of Word.
        const modern = drawings.filter(({ localName }) => localName === "blip");
        for (const blip of modern.length
          ? modern
          : drawings.filter(({ localName }) => localName === "imagedata")) {
          const id = blip.getAttributeNS(R, "embed") || blip.getAttributeNS(R, "id") || "";
          const target = targets.get(id)?.replace(/^\/word\//u, "") ?? "";
          const file = this.zip.file("word/" + target);
          if (!file) continue;
          const path = "figures/" + target.split("/").at(-1);
          pictures.set(path, await file.async("uint8array"));
          const named = drawings.find(({ localName }) => localName === "docPr");
          places.push({ path, description: named?.getAttribute("descr") ?? "" });
          tokens.push(`\uE003${places.length - 1}\uE004`);
        }
        if (!tokens.length) continue;
        const text = make(copy, "t");
        text.textContent = tokens.join("");
        holder.replaceWith(text);
      }
    const { default: Zip } = await import("jszip");
    const zip = new Zip();
    for (const [path, file] of Object.entries(this.zip.files))
      if (!file.dir && !/^word\/media\//u.test(path))
        zip.file(path, await file.async("uint8array"));
    zip.file(main, new XMLSerializer().serializeToString(copy));
    const text = await markdownFromWord(await zip.generateAsync({ type: "uint8array" }));
    const markdown = text.replaceAll(/\uE003(\d+)\uE004/gu, (_, at: string) => {
      const { path, description } = places[Number(at)]!;
      return `![${description.replaceAll(/[[\]\\\n]/gu, " ")}](${path})`;
    });
    return { markdown, pictures };
  }

  private id() {
    return String(this.nextId++);
  }
  /** Settles one tracked change, named as `markOf` does. False when it is not open any more. */
  settle(mark: string, keep: boolean) {
    const mine = (node: Element | undefined) =>
      !!node &&
      node.getAttributeNS(W, "author") +
        "\n" +
        String(Date.parse(node.getAttributeNS(W, "date") ?? "")) ===
        mark;
    const marks = (name: string) => all(this.doc, name).filter(mine);
    const [gone, stays] = keep ? ["del", "ins"] : ["ins", "del"];
    if (!marks(gone!).length && !marks(stays!).length) return false;
    for (const row of all(this.doc, "tr")) {
      if (!mine(kid(kid(row, "trPr"), gone!))) continue;
      const table = row.parentElement;
      row.remove();
      if (table && !kids(table, "tr").length) table.remove();
    }
    const inText = (node: Element) => !isW(node.parentNode, "rPr", "trPr");
    for (const node of marks(gone!)) if (inText(node)) node.remove();
    for (const paragraph of all(this.doc, "p"))
      if (
        mine(kid(kid(kid(paragraph, "pPr"), "rPr"), gone!)) &&
        !kids(paragraph, "r", "sdt", "hyperlink", "ins", "del").length
      )
        this.remove(paragraph);
    for (const node of marks(stays!)) {
      if (!inText(node)) continue;
      for (const old of all(node, "delText")) this.livingText(old);
      unwrap(node);
    }
    for (const name of ["ins", "del"]) for (const node of marks(name)) node.remove();
    return true;
  }
  private livingText(old: Element) {
    const text = make(this.doc, "t");
    text.setAttribute("xml:space", "preserve");
    text.textContent = old.textContent;
    old.replaceWith(text);
  }

  /** Marks a margin comment as resolved, as Word does. False when it is not open any more. */
  async resolve(mark: string) {
    const read = async (path: string) => {
      const xml = await this.zip.file(path)?.async("string");
      return xml ? parse(xml) : null;
    };
    const path = "word/commentsExtended.xml";
    const [comments, threads] = [await read("word/comments.xml"), await read(path)];
    if (!comments || !threads) return false;
    const bare = (text: string) => text.replaceAll(/\s+/gu, "");
    for (const comment of all(comments, "comment")) {
      const words = all(comment, "t").map(({ textContent }) => textContent);
      if (bare(comment.getAttributeNS(W, "author") + words.join("")) !== bare(mark)) continue;
      const id = all(comment, "p").at(-1)?.getAttributeNS(W14, "paraId");
      const thread = [...threads.getElementsByTagNameNS(W15, "commentEx")].find(
        (one) => id && one.getAttributeNS(W15, "paraId") === id,
      );
      if (!thread || thread.getAttributeNS(W15, "done") === "1") continue;
      thread.setAttributeNS(W15, "w15:done", "1");
      this.zip.file(path, new XMLSerializer().serializeToString(threads));
      return true;
    }
    return false;
  }

  private mark(name: "ins" | "del", by: Proposer) {
    return make(this.doc, name, { id: this.id(), author: by.author, date: by.at });
  }

  /**
   * Changes the file so that it reads as `next`. Only the words that differ are touched, so
   * formatting, pictures and comments stay. Figures of `next` are added from `pictures`. Returns
   * false when nothing differed.
   */
  async write(next: string, by?: Proposer, pictures: Pictures = new Map()) {
    const old = (await this.blocks()).filter((block) => block.text);
    const { blocks: wanted, starts } = wordBlocks(next);
    const figures = new Map<WordBlock, string>();
    for (const block of wanted) {
      const [figure] = figuresIn(block.text);
      const picture = figure && pictures.get(figure.path);
      if (picture) figures.set(block, await this.picture(picture, figure.description));
    }
    const fresh = wanted.filter((block) => figures.has(block) || hasWords(block.text));
    const found = diffArrays(
      old.map((b) => keyOf(b.text)),
      fresh.map((b) => keyOf(b.text)),
    );
    if (found.every((part) => !part.added && !part.removed)) return false;
    const known = new Set(old.map((block) => keyOf(block.text)));
    const listed = fresh.some(
      ({ text }) => /^(?:bullet|number)$/u.test(kindOf(text)) && !known.has(keyOf(text)),
    );
    const lists = listed ? await this.numbering(starts) : new Map<string, string>();
    let after: Element | null = null;
    let o = 0;
    let n = 0;
    const place = (xml: string) => {
      // What was suggested here before comes first, so suggestions keep their order.
      while (by && after && isW(after.nextElementSibling, "p", "tbl")) {
        const next: Element = after.nextElementSibling;
        if (!proposedParagraph(next) && !proposedTable(next)) break;
        after = next;
      }
      for (const node of parts(this.doc, xml)) {
        this.adapt(node, lists);
        if (by) this.propose(node, "ins", by);
        if (after) after.after(node);
        else this.body.prepend(node);
        after = node;
        if (isW(node, "tbl")) {
          const gap = make(this.doc, "p");
          node.after(gap);
          after = gap;
        }
      }
    };
    for (let at = 0; at < found.length; at++) {
      const part = found[at]!;
      if (!part.added && !part.removed) {
        o += part.count;
        n += part.count;
        after = old[o - 1]!.node;
        continue;
      }
      const other = found[at + 1]?.added || found[at + 1]?.removed ? found[++at] : undefined;
      const removed = part.removed ? part.count : (other?.count ?? 0);
      const added = part.added ? part.count : (other?.count ?? 0);
      const olds = old.slice(o, (o += removed));
      let left = 0;
      for (const block of fresh.slice(n, (n += added))) {
        const match = olds.findIndex(
          (candidate, i) =>
            i >= left &&
            kindOf(candidate.text) === kindOf(block.text) &&
            alike(candidate.text, block.text) >= 0.3 &&
            this.rewrite(candidate, block.text, by),
        );
        if (match < 0) {
          place(figures.get(block) ?? block.xml);
          continue;
        }
        for (const gone of olds.slice(left, match)) this.remove(gone.node, by);
        after = olds[match]!.node;
        left = match + 1;
      }
      for (const gone of olds.slice(left)) {
        this.remove(gone.node, by);
        if (by) after = gone.node;
      }
    }
    return true;
  }

  private remove(node: Element, by?: Proposer) {
    if (by) this.propose(node, "del", by);
    // Word needs a paragraph at the end of every cell and story.
    else if (node.parentElement && kids(node.parentElement, "p", "tbl").length > 1) node.remove();
    else for (const run of kids(node, "r", "sdt", "hyperlink")) run.remove();
  }

  /** Marks a whole paragraph or table as added or removed. */
  private propose(node: Element, name: "ins" | "del", by: Proposer) {
    withoutProposals(node);
    if (isW(node, "tbl"))
      for (const row of kids(node, "tr")) {
        let properties = kid(row, "trPr");
        if (!properties) row.prepend((properties = make(this.doc, "trPr")));
        properties.append(this.mark(name, by));
      }
    for (const paragraph of isW(node, "p") ? [node] : all(node, "p")) {
      let properties = kid(paragraph, "pPr");
      if (!properties) paragraph.prepend((properties = make(this.doc, "pPr")));
      let look = kid(properties, "rPr");
      if (!look) {
        look = make(this.doc, "rPr");
        const later = kids(properties, "sectPr", "pPrChange")[0];
        if (later) later.before(look);
        else properties.append(look);
      }
      look.prepend(this.mark(name, by));
      for (const run of kids(paragraph, "r", "sdt")) this.wrap(run, name, by);
    }
  }
  private wrap(run: Element, name: "ins" | "del", by: Proposer) {
    const mark = this.mark(name, by);
    run.replaceWith(mark);
    mark.append(run);
    if (name === "del")
      for (const text of all(run, "t")) {
        const gone = make(this.doc, "delText");
        gone.setAttribute("xml:space", "preserve");
        gone.textContent = text.textContent;
        text.replaceWith(gone);
      }
  }

  /** Changes the words of one block. Returns false when it has to be replaced as a whole. */
  private rewrite({ node, text: before }: PageBlock, text: string, by?: Proposer): boolean {
    if (isHtmlTable(before) || isHtmlTable(text)) {
      const [was, next] = [htmlCells(before), htmlCells(text)];
      const old = kids(node, "tr").map((row) =>
        kids(row, "tc").filter((cell) => {
          const merged = kid(kid(cell, "tcPr"), "vMerge");
          return !merged || val(merged) === "restart";
        }),
      );
      const same = <T>(a: readonly T[], b: readonly unknown[]) => a.length === b.length;
      const fits =
        same(old, next) &&
        same(was, next) &&
        old.every(
          (row, r) =>
            same(row, next[r]!) &&
            same(was[r]!, next[r]!) &&
            row.every((cell, c) => {
              const [a, b] = [was[r]![c]!, next[r]![c]!];
              return a === null ? b === null : b !== null && same(a, b) && same(kids(cell, "p"), b);
            }),
        );
      if (!fits) return false;
      for (const [r, row] of old.entries())
        for (const [c, cell] of row.entries())
          for (const [i, paragraph] of kids(cell, "p").entries()) {
            const words = next[r]![c]?.[i];
            if (words !== undefined && words !== was[r]![c]![i])
              this.rewriteWords(paragraph, words, by);
          }
      return true;
    }
    if (isW(node, "tbl")) {
      const [was, cells] = [before, text].map((table) =>
        table
          .split("\n")
          .filter((_, i) => i !== 1)
          .map((row) =>
            row
              .trim()
              .replace(/^\||(?<!\\)\|$/gu, "")
              .split(/(?<!\\)\|/u),
          ),
      ) as [string[][], string[][]];
      const old = kids(node, "tr").map((row) => kids(row, "tc"));
      const same =
        old.length === cells.length &&
        old.every(
          (row, r) =>
            row.length === cells[r]!.length &&
            row.every((cell) => kids(cell, "p").length === 1 && !kid(cell, "tbl")),
        );
      if (!same) return false;
      for (const [r, row] of old.entries())
        for (const [c, cell] of row.entries()) {
          const words = cells[r]![c]!.trim();
          if (words !== was[r]?.[c]?.trim()) this.rewriteWords(kid(cell, "p")!, words, by);
        }
      return true;
    }
    return this.rewriteWords(node, wordsOf(text), by);
  }

  private rewriteWords(node: Element, markdown: string, by?: Proposer) {
    withoutProposals(node);
    const before = atomsOf(node)
      .map(({ text }) => text)
      .join("");
    const letters = lettersOf(markdown);
    const after = letters.map(({ char }) => char).join("");
    const pieces = textChanges(before, after);
    if (!pieces) return false;
    const edits: { from: number; to: number; at: number; end: number }[] = [];
    let from = 0;
    let at = 0;
    for (const piece of pieces) {
      const to = from + piece.before.length;
      const end = at + piece.after.length;
      if (piece.change !== undefined) edits.push({ from, to, at, end });
      from = to;
      at = end;
    }
    for (const edit of edits.toReversed()) {
      // A citation is one thing, so a change inside it replaces all of it.
      let start = 0;
      for (const atom of atomsOf(node)) {
        const stop = start + atom.text.length;
        if (atom.run === atom.node && start < edit.to && stop > edit.from) {
          const [lead, trail] = [Math.max(0, edit.from - start), Math.max(0, stop - edit.to)];
          edit.from -= lead;
          edit.at -= lead;
          edit.to += trail;
          edit.end += trail;
        }
        start = stop;
      }
      this.replace(node, edit.from, edit.to, letters.slice(edit.at, edit.end), by);
    }
    return true;
  }

  private replace(node: Element, from: number, to: number, letters: Letter[], by?: Proposer) {
    const next = splitAt(node, to);
    const first = to > from ? splitAt(node, from) : next;
    let start = 0;
    const covered = atomsOf(node).filter(({ text }) => {
      const inside = start >= from && start + text.length <= to && text !== "";
      start += text.length;
      return inside;
    });
    const beside =
      covered[0]?.run ??
      atomsOf(node).findLast(({ run }) => next === null || run.compareDocumentPosition(next) & 4)
        ?.run ??
      first;
    const look = beside ? kid(beside, "rPr") : undefined;
    const added: Element[] = [];
    for (let i = 0; i < letters.length;) {
      const { bold, italic } = letters[i]!;
      let text = "";
      for (; i < letters.length && letters[i]!.bold === bold && letters[i]!.italic === italic; i++)
        text += letters[i]!.char;
      const own = (look?.cloneNode(true) as Element | undefined) ?? make(this.doc, "rPr");
      for (const name of ["b", "bCs", "i", "iCs", "vertAlign"]) kid(own, name)?.remove();
      const at = kids(own, "rStyle", "rFonts").at(-1);
      const marks = [bold && "b", italic && "i"].flatMap((name) =>
        name ? [make(this.doc, name)] : [],
      );
      if (at) at.after(...marks);
      else own.prepend(...marks);
      added.push(textRun(this.doc, text, own.children.length ? own : undefined));
    }
    const runs = [...new Set(covered.map(({ run }) => run))];
    const anchor = runs.at(-1);
    if (anchor) anchor.after(...added);
    else if (next) next.before(...added);
    else {
      const last = beside && node.contains(beside) ? beside : null;
      if (last) last.after(...added);
      else node.append(...added);
    }
    if (by) {
      for (const run of added) this.wrap(run, "ins", by);
      for (const run of runs) this.wrap(run, "del", by);
    } else for (const run of runs) run.remove();
  }

  /** Style and list names differ between Word files, so new blocks take the ones this file has. */
  private adapt(node: Element, lists: ReadonlyMap<string, string>) {
    for (const used of [...all(node, "pStyle"), ...all(node, "tblStyle")])
      used.setAttributeNS(W, "w:val", this.style(val(used)));
    for (const used of all(node, "numId"))
      used.setAttributeNS(W, "w:val", lists.get(val(used)) ?? val(used));
  }
  private style(id: string) {
    const ours = all(parse(wordStyles), "style").find((s) => s.getAttributeNS(W, "styleId") === id);
    const name = val(kid(ours, "name")).toLowerCase();
    const found = all(this.styles, "style").find(
      (s) =>
        s.getAttributeNS(W, "styleId") === id ||
        (name && val(kid(s, "name")).toLowerCase() === name),
    );
    if (found) return found.getAttributeNS(W, "styleId")!;
    if (ours) this.styles.documentElement.append(this.styles.importNode(ours, true));
    return id;
  }

  private async addPart(path: string, content: string, id: string, kind: string) {
    const add = async (file: string, end: string, entry: string) => {
      const xml = (await this.zip.file(file)?.async("string")) ?? "";
      this.zip.file(
        file,
        xml.replace(end, () => entry + end),
      );
    };
    await add("[Content_Types].xml", "</Types>", content);
    await add(
      "word/_rels/document.xml.rels",
      "</Relationships>",
      `<Relationship Id="${id}" Type="${R}/${kind}" Target="${path}"/>`,
    );
  }

  /** Puts a picture file into the Word file and returns the paragraph that shows it. */
  private async picture({ bytes, kind, width, height }: Picture, description: string) {
    let number = 1;
    while (this.zip.file(`word/media/kepler${number}.${kind}`)) number++;
    const path = `media/kepler${number}.${kind}`;
    this.zip.file("word/" + path, bytes);
    const id = "keplerPicture" + String(number) + kind;
    await this.addPart(
      path,
      `<Override PartName="/word/${path}" ContentType="image/${kind}"/>`,
      id,
      "image",
    );
    // At most 16 cm wide and 20 cm high, and never larger than its pixels at 96 per inch.
    const scale = Math.min(9525, 5_760_000 / width, 7_200_000 / height);
    const size = `cx="${Math.round(width * scale)}" cy="${Math.round(height * scale)}"`;
    const name = new Option(description).innerHTML.replaceAll('"', "&quot;");
    const drawings = "http://schemas.openxmlformats.org/drawingml/2006/";
    return `<w:p><w:pPr><w:keepNext/><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline xmlns:wp="${drawings}wordprocessingDrawing" distT="0" distB="0" distL="0" distR="0"><wp:extent ${size}/><wp:docPr id="${this.id()}" name="Figure" descr="${name}"/><a:graphic xmlns:a="${drawings}main"><a:graphicData uri="${drawings}picture"><pic:pic xmlns:pic="${drawings}picture"><pic:nvPicPr><pic:cNvPr id="0" name="Figure" descr="${name}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip xmlns:r="${R}" r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext ${size}/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
  }

  /** Adds the lists of new blocks beside the ones the file has. */
  private async numbering(starts: string[]) {
    const ids = new Map<string, string>();
    const added = parse(wordNumbering(starts)).documentElement;
    const path = "word/numbering.xml";
    const existing = await this.zip.file(path)?.async("string");
    const doc = parse(existing ?? `<w:numbering xmlns:w="${W}"/>`);
    const root = doc.documentElement;
    const most = (name: string, attribute: string) =>
      Math.max(0, ...kids(root, name).map((n) => Number(n.getAttributeNS(W, attribute)) || 0)) + 1;
    const [abstract, number] = [most("abstractNum", "abstractNumId"), most("num", "numId")];
    const firstNumber = kids(root, "num")[0] ?? null;
    for (const node of kids(added, "abstractNum")) {
      const own = doc.importNode(node, true) as Element;
      own.setAttributeNS(
        W,
        "w:abstractNumId",
        String(Number(own.getAttributeNS(W, "abstractNumId")) + abstract),
      );
      root.insertBefore(own, firstNumber);
    }
    for (const node of kids(added, "num")) {
      const own = doc.importNode(node, true) as Element;
      const id = own.getAttributeNS(W, "numId")!;
      ids.set(id, String(Number(id) + number));
      own.setAttributeNS(W, "w:numId", ids.get(id)!);
      const kind = kid(own, "abstractNumId")!;
      kind.setAttributeNS(W, "w:val", String(Number(val(kind)) + abstract));
      root.append(own);
    }
    this.zip.file(path, new XMLSerializer().serializeToString(doc));
    if (!existing)
      await this.addPart(
        "numbering.xml",
        `<Override PartName="/${path}" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>`,
        "keplerLists",
        "numbering",
      );
    return ids;
  }

  /**
   * Shows every citation in one style and writes the reference list below its heading. Each
   * citation stays a field that knows its sources, so the style can change at any time. Sources
   * that are not known keep their number.
   */
  cite(style: CitationStyle | OwnCitations, works: ReadonlyMap<string, CitedWork>) {
    const places: { control: Element; ids: string[] }[] = [];
    for (const paragraph of all(this.body, "p")) {
      const found = Array.from(
        atomsOf(paragraph)
          .map(({ text }) => text)
          .join("")
          .matchAll(markers),
      ).filter(([text]) => idsIn(text).every((id) => works.has(id)));
      const here = found.toReversed().map((match) => {
        const ids = idsIn(match[0]);
        const control = this.citation(ids);
        const marker = "\uE000";
        this.replace(paragraph, match.index, match.index + match[0].length, [
          { char: marker, bold: false, italic: false },
        ]);
        const run = all(paragraph, "t").find((node) => node.textContent === marker)!.parentElement!;
        const look = kid(run, "rPr");
        run.replaceWith(control);
        kid(control, "sdtContent")!.append(textRun(this.doc, "", look));
        return { control, ids };
      });
      places.push(...here.toReversed());
    }
    const { groups, references } = formatCitations(
      style,
      places.map(({ ids }) => ids),
      works,
    );
    for (const [i, { control }] of places.entries()) {
      const { text, raised } = groups[i]!;
      const run = all(control, "r")[0]!;
      this.look(run, raised ? { raised } : {});
      kid(run, "t")!.textContent = text;
      this.gap(control, raised !== true);
    }
    for (const paragraph of this.nodes(this.body))
      if (val(kid(kid(paragraph, "pPr"), "pStyle")) === referenceStyle) paragraph.remove();
    if (!references.length) return;
    const blocks = this.nodes(this.body).filter(
      (node) => isW(node, "p") && !proposedParagraph(node),
    );
    const words = (node: Element) =>
      atomsOf(node)
        .map(({ text }) => text)
        .join("")
        .trim();
    let heading = blocks.findLast((node) => referencesHeading.test(words(node)));
    if (!heading) {
      [heading] = parts(this.doc, wordBlocks("## References").blocks[0]!.xml);
      this.adapt(heading!, new Map());
      const last = kids(this.body, "sectPr").at(-1);
      if (last) last.before(heading!);
      else this.body.append(heading!);
    }
    this.referenceLook();
    heading!.after(...references.map(({ text }) => this.reference(text)));
  }

  /** Everything the pages say, with citations and references as they are shown. */
  shown() {
    return this.body.textContent;
  }

  private citation(ids: readonly string[]) {
    const control = make(this.doc, "sdt");
    const properties = make(this.doc, "sdtPr");
    properties.append(
      make(this.doc, "alias", { val: "Citation" }),
      make(this.doc, "tag", { val: citationTag + ids.join(",") }),
      make(this.doc, "id", { val: this.id() }),
    );
    control.append(properties, make(this.doc, "sdtContent"));
    return control;
  }
  /** Raised numbers touch the word before them. Everything else needs a space. */
  private gap(control: Element, wanted: boolean) {
    const before = control.previousElementSibling;
    const text = isW(before, "r") ? kids(before, "t").at(-1) : undefined;
    if (!text || text !== before!.lastElementChild) return;
    const words = text.textContent ?? "";
    text.setAttribute("xml:space", "preserve");
    text.textContent = wanted ? words.replace(/(?<=[^\s([{“‘])$|^$/u, " ") : words.trimEnd();
  }
  private look(run: Element, { bold, italic, raised }: Omit<StyledText, "text">) {
    let look = kid(run, "rPr");
    for (const name of ["vertAlign", "b", "i"]) if (look) kid(look, name)?.remove();
    if (!bold && !italic && !raised) return;
    if (!look) run.prepend((look = make(this.doc, "rPr")));
    if (italic) look.prepend(make(this.doc, "i"));
    if (bold) look.prepend(make(this.doc, "b"));
    if (raised) look.append(make(this.doc, "vertAlign", { val: "superscript" }));
  }
  private reference(text: readonly StyledText[]) {
    const paragraph = make(this.doc, "p");
    const properties = make(this.doc, "pPr");
    properties.append(make(this.doc, "pStyle", { val: referenceStyle }));
    paragraph.append(properties);
    for (const { text: words, ...look } of text) {
      const run = textRun(this.doc, words);
      this.look(run, look);
      paragraph.append(run);
    }
    return paragraph;
  }
  private referenceLook() {
    if (all(this.styles, "style").some((s) => s.getAttributeNS(W, "styleId") === referenceStyle))
      return;
    const style = parse(
      `<w:style xmlns:w="${W}" w:type="paragraph" w:customStyle="1" w:styleId="${referenceStyle}"><w:name w:val="Kepler reference"/><w:pPr><w:ind w:left="480" w:hanging="480"/></w:pPr></w:style>`,
    ).documentElement;
    this.styles.documentElement.append(this.styles.importNode(style, true));
  }

  /** Sets what is given of the look of the whole document. Text someone formatted by hand keeps its own look. */
  arrange(layout: Partial<ManuscriptLook>) {
    const root = this.styles.documentElement;
    const inside = (parent: Element, name: string, first = false) => {
      const found = kid(parent, name);
      if (found) return found;
      const node = parent.ownerDocument.createElementNS(W, "w:" + name);
      if (first) parent.prepend(node);
      else parent.append(node);
      return node;
    };
    const set = (node: Element, values: Record<string, string | number>) => {
      for (const [key, value] of Object.entries(values))
        node.setAttributeNS(W, "w:" + key, String(value));
    };
    const fonts = (node: Element, font: string) => {
      for (const name of node.getAttributeNames())
        if (/Theme$/u.test(name)) node.removeAttribute(name);
      set(node, { ascii: font, hAnsi: font, cs: font });
    };
    const size = (look: Element, points: number) => {
      const half = Math.round(points * 2);
      set(inside(look, "sz"), { val: half });
      const complex = kid(look, "szCs");
      if (complex) set(complex, { val: half });
    };
    const defaults = inside(root, "docDefaults", true);
    const run = inside(inside(defaults, "rPrDefault", true), "rPr");
    const paragraph = inside(inside(defaults, "pPrDefault"), "pPr");
    const font = layout.font;
    if (font) fonts(inside(run, "rFonts", true), font);
    if (layout.size) size(run, layout.size);
    const spacing = {
      ...(layout.lineSpacing && { line: Math.round(240 * layout.lineSpacing), lineRule: "auto" }),
      ...(layout.paragraphGap !== undefined && { after: Math.round(layout.paragraphGap * 20) }),
    };
    set(inside(paragraph, "spacing"), spacing);
    const styles = all(this.styles, "style");
    const named = (name: string) => styles.find((s) => val(kid(s, "name")).toLowerCase() === name);
    const align = (style: Element, how: string) => {
      let properties = kid(style, "pPr");
      if (!properties) {
        properties = make(this.styles, "pPr");
        const look = kid(style, "rPr");
        if (look) look.before(properties);
        else style.append(properties);
      }
      kid(properties, "jc")?.remove();
      const node = make(this.styles, "jc", { val: how });
      const outline = kid(properties, "outlineLvl");
      if (outline) outline.before(node);
      else properties.append(node);
    };
    const normal = named("normal");
    if (normal) {
      const look = kid(normal, "rPr");
      const ownFonts = kid(look, "rFonts");
      if (ownFonts && font) fonts(ownFonts, font);
      if (look && layout.size && kid(look, "sz")) size(look, layout.size);
      const own = kid(kid(normal, "pPr"), "spacing");
      if (own) set(own, spacing);
      if (layout.justified !== undefined) align(normal, layout.justified ? "both" : "left");
    }
    for (let level = 1; level <= 6; level++) {
      const heading = named("heading " + level);
      if (!heading) continue;
      const look = inside(heading, "rPr");
      const face = layout.headingFont ?? font;
      if (face) fonts(inside(look, "rFonts", true), face);
      if (layout.size) size(look, layout.size + Math.max(0, 5 - 2 * (level - 1)));
      if (layout.justified) align(heading, "left");
    }
    for (const section of all(this.doc, "sectPr")) {
      if (layout.paper) {
        const [width, height] = layout.paper === "a4" ? [11906, 16838] : [12240, 15840];
        const page = inside(section, "pgSz");
        const wide = page.getAttributeNS(W, "orient") === "landscape";
        set(page, wide ? { w: height, h: width } : { w: width, h: height });
      }
      if (layout.margin) {
        const edge = Math.round((layout.margin / 2.54) * 1440);
        set(inside(section, "pgMar"), { top: edge, right: edge, bottom: edge, left: edge });
      }
      if (layout.columns || kid(section, "cols")) {
        let columns = kid(section, "cols");
        if (!columns) {
          columns = make(this.doc, "cols");
          inside(section, "pgMar").after(columns);
        }
        const count = layout.columns ?? Math.max(1, Number(columns.getAttributeNS(W, "num")) || 1);
        const space = 425;
        const own = (node: Element | undefined, name: string) =>
          Number(node?.getAttributeNS(W, name)) || 0;
        const edges = kid(section, "pgMar");
        const text = own(kid(section, "pgSz"), "w") - own(edges, "left") - own(edges, "right");
        columns.replaceChildren();
        columns.removeAttributeNS(W, "equalWidth");
        set(columns, { num: count, space });
        // The page view stretches justified lines over all columns unless each width is written.
        if (count > 1 && text > 0) {
          set(columns, { equalWidth: 0 });
          const w = Math.floor((text - space * (count - 1)) / count);
          for (let i = 1; i <= count; i++) {
            const column = make(this.doc, "col");
            set(column, i < count ? { w, space } : { w });
            columns.append(column);
          }
        }
      }
    }
  }
}
