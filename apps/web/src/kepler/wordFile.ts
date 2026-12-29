import type { DocxExportBlock, DocxExportInline } from "@betteroffice/docx";
import { figuresIn } from "@t3tools/client-runtime/research-room";
import { base64Bytes } from "../lib/base64";

const escapeXml = (text: string) =>
  text
    // XML 1.0 has no form for these, so Word rejects the file.
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/gu, "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");

function runs(text: string, bold = false, italic = false): string {
  const inline =
    /\\([\\`*_{}[\]()#+\-.!|<>])|\*\*(?=\S)(.+?)(?<=\S)\*\*|\*(?=[^\s*])([^*]*[^\s*])\*/gu;
  let xml = "";
  let plain = "";
  let at = 0;
  const style = (bold ? "<w:b/>" : "") + (italic ? "<w:i/>" : "");
  const emit = () => {
    if (plain)
      xml += `<w:r>${style && `<w:rPr>${style}</w:rPr>`}<w:t xml:space="preserve">${escapeXml(plain)}</w:t></w:r>`;
    plain = "";
  };
  for (const match of text.matchAll(inline)) {
    plain += text.slice(at, match.index);
    at = match.index + match[0].length;
    if (match[1] !== undefined) {
      plain += match[1];
      continue;
    }
    emit();
    xml += match[2] !== undefined ? runs(match[2], true, italic) : runs(match[3]!, bold, true);
  }
  plain += text.slice(at);
  emit();
  return xml;
}
const paragraph = (text: string, properties = "") =>
  `<w:p>${properties && `<w:pPr>${properties}</w:pPr>`}${runs(text)}</w:p>`;
const cells = (row: string) =>
  row
    .trim()
    .replace(/^\||(?<!\\)\|$/gu, "")
    .split(/(?<!\\)\|/u)
    .map((cell) => cell.trim());
const tableRule = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/u;

/** A table with merged cells, which the text of a manuscript holds as HTML. */
function wordTable(html: string) {
  const table = new DOMParser().parseFromString(html, "text/html").querySelector("table");
  const rows = [...(table?.rows ?? [])];
  const open = new Map<number, { left: number; span: number }>();
  let width = 1;
  const body = rows.map((row) => {
    let at = 0;
    let xml = "";
    const cell = (span: number, merge: string, content: string) => {
      xml += `<w:tc><w:tcPr>${span > 1 ? `<w:gridSpan w:val="${span}"/>` : ""}${merge}</w:tcPr>${content}</w:tc>`;
      at += span;
    };
    const carry = () => {
      for (let above = open.get(at); above?.left; above = open.get(at)) {
        above.left--;
        cell(above.span, "<w:vMerge/>", "<w:p/>");
      }
    };
    for (const own of row.cells) {
      carry();
      const lines = [...own.querySelectorAll("p, li")].map((line) => line.textContent);
      const words = lines.length ? lines : [own.textContent];
      if (own.rowSpan > 1) open.set(at, { left: own.rowSpan - 1, span: own.colSpan });
      cell(
        own.colSpan,
        own.rowSpan > 1 ? '<w:vMerge w:val="restart"/>' : "",
        words
          .map((line) => {
            const text = line.trim().replaceAll(/[\\`*[\]<>]/gu, "\\$&");
            return paragraph(text && own.querySelector("strong, b") ? `**${text}**` : text);
          })
          .join(""),
      );
    }
    carry();
    width = Math.max(width, at);
    return `<w:tr>${xml}</w:tr>`;
  });
  return `<w:tbl>${tableLook}<w:tblGrid>${"<w:gridCol/>".repeat(width)}</w:tblGrid>${body.join("")}</w:tbl>`;
}
const tableLook = `<w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="0" w:type="auto"/></w:tblPr>`;

export type WordBlock = { text: string; xml: string };

/** Each heading, paragraph, list item and table of a text, with its Word form. */
export function wordBlocks(markdown: string) {
  const lines = markdown.replaceAll("\r\n", "\n").split("\n");
  const blocks: WordBlock[] = [];
  const starts: string[] = [];
  let text: string[] = [];
  let numbered = false;
  const flush = () => {
    const joined = text.join(" ");
    if (joined) blocks.push({ text: joined, xml: paragraph(joined) });
    text = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const heading = /^(#{1,6})\s+(.*?)\s*#*$/u.exec(line);
    const item = /^(\s*)(?:([-*+])|(\d+)[.)])\s+(.*)$/u.exec(line);
    if (!line.trim()) {
      flush();
      // A blank line between items keeps one list; anything else after it starts a new one.
      if (!/^\s*\d+[.)]\s/u.test(lines[i + 1] ?? "")) numbered = false;
    } else if (figuresIn(line).length) {
      // Its picture is a file of its own, which only WordPages adds.
      flush();
      blocks.push({ text: line.trim(), xml: "" });
    } else if (heading) {
      flush();
      numbered = false;
      const style = `<w:pStyle w:val="Heading${heading[1]!.length}"/>`;
      blocks.push({ text: line.trim(), xml: paragraph(heading[2]!, style) });
    } else if (/^\s*<table[\s>]/u.test(line) && lines.indexOf("</table>", i) >= 0) {
      flush();
      const from = i;
      // A table inside a cell has its own end.
      for (let depth = 0; i < lines.length; i++) {
        depth += (lines[i]!.match(/<table[\s>]/gu) ?? []).length;
        depth -= (lines[i]!.match(/<\/table>/gu) ?? []).length;
        if (depth <= 0) break;
      }
      const table = lines
        .slice(from, i + 1)
        .join("\n")
        .trim();
      blocks.push({ text: table, xml: wordTable(table) }, { text: "", xml: "<w:p/>" });
    } else if (line.includes("|") && tableRule.test(lines[i + 1] ?? "")) {
      flush();
      const from = i;
      const rows = [cells(line)];
      for (i += 2; i < lines.length && lines[i]!.includes("|"); i++) rows.push(cells(lines[i]!));
      const table = lines.slice(from, i--).join("\n");
      const width = rows[0]!.length;
      blocks.push(
        {
          text: table,
          xml: `<w:tbl>${tableLook}<w:tblGrid>${"<w:gridCol/>".repeat(width)}</w:tblGrid>${rows
            .map(
              (row, n) =>
                `<w:tr>${Array.from({ length: width }, (_, c) => `<w:tc>${paragraph(n || !row[c] ? (row[c] ?? "") : `**${row[c].replace(/^\*\*(.+)\*\*$/u, "$1")}**`)}</w:tc>`).join("")}</w:tr>`,
            )
            .join("")}</w:tbl>`,
        },
        // Word joins two tables that touch.
        { text: "", xml: "<w:p/>" },
      );
    } else if (item) {
      flush();
      const level = Math.min(Math.floor(item[1]!.length / 2), 8);
      if (item[3] && !numbered) starts.push(item[3]);
      if (item[3]) numbered = true;
      const list = item[2] ? 1 : starts.length + 1;
      blocks.push({
        text: line.trimEnd(),
        xml: paragraph(
          item[4]!,
          `<w:pStyle w:val="ListParagraph"/><w:numPr><w:ilvl w:val="${level}"/><w:numId w:val="${list}"/></w:numPr>`,
        ),
      });
    } else if (/^\s*>/u.test(line)) {
      flush();
      blocks.push({
        text: line.trim(),
        xml: paragraph(line.replace(/^\s*>\s?/u, ""), '<w:pStyle w:val="Quote"/>'),
      });
    } else text.push(line.trim());
  }
  flush();
  return { blocks, starts };
}

const word = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const style = (id: string, name: string, rest: string) =>
  `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/>${rest}</w:style>`;
export const wordStyles = `${xml}<w:styles ${word}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="24"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>${[
  32, 28, 26, 24, 24, 24,
]
  .map((size, i) =>
    style(
      `Heading${i + 1}`,
      `heading ${i + 1}`,
      `<w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="80"/><w:outlineLvl w:val="${i}"/></w:pPr><w:rPr><w:b/><w:sz w:val="${size}"/></w:rPr>`,
    ),
  )
  .join(
    "",
  )}${style("ListParagraph", "List Paragraph", '<w:pPr><w:contextualSpacing/><w:ind w:left="720"/></w:pPr>')}${style("Quote", "Quote", '<w:pPr><w:ind w:left="720" w:right="720"/></w:pPr><w:rPr><w:i/></w:rPr>')}<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:tblPr><w:tblBorders>${[
  "top",
  "left",
  "bottom",
  "right",
  "insideH",
  "insideV",
]
  .map((edge) => `<w:${edge} w:val="single" w:sz="4" w:space="0" w:color="auto"/>`)
  .join("")}</w:tblBorders></w:tblPr></w:style></w:styles>`;

export function wordNumbering(starts: string[]) {
  const levels = (format: string, label: (level: number) => string) =>
    Array.from(
      { length: 9 },
      (_, i) =>
        `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${format}"/><w:lvlText w:val="${label(i)}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${720 * (i + 1)}" w:hanging="360"/></w:pPr></w:lvl>`,
    ).join("");
  return `${xml}<w:numbering ${word}><w:abstractNum w:abstractNumId="0">${levels("bullet", () => "•")}</w:abstractNum><w:abstractNum w:abstractNumId="1">${levels("decimal", (i) => `%${i + 1}.`)}</w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>${starts
    .map(
      (start, i) =>
        `<w:num w:numId="${i + 2}"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="${start}"/></w:lvlOverride></w:num>`,
    )
    .join("")}</w:numbering>`;
}

/** A plain manuscript in Word's own heading, list and table styles, as base64. */
export async function wordFromMarkdown(markdown: string): Promise<string> {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  const content = wordBlocks(markdown);
  const types = "application/vnd.openxmlformats-officedocument.wordprocessingml.";
  const office = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/";
  const packageRels = "http://schemas.openxmlformats.org/package/2006/relationships";
  zip.file(
    "[Content_Types].xml",
    `${xml}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${types}document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${types}styles+xml"/><Override PartName="/word/numbering.xml" ContentType="${types}numbering+xml"/></Types>`,
  );
  zip.file(
    "_rels/.rels",
    `${xml}<Relationships xmlns="${packageRels}"><Relationship Id="rId1" Type="${office}officeDocument" Target="word/document.xml"/></Relationships>`,
  );
  zip.file(
    "word/_rels/document.xml.rels",
    `${xml}<Relationships xmlns="${packageRels}"><Relationship Id="rId1" Type="${office}styles" Target="styles.xml"/><Relationship Id="rId2" Type="${office}numbering" Target="numbering.xml"/></Relationships>`,
  );
  zip.file("word/styles.xml", wordStyles);
  zip.file("word/numbering.xml", wordNumbering(content.starts));
  zip.file(
    "word/document.xml",
    `${xml}<w:document ${word}><w:body>${content.blocks.map((block) => block.xml).join("") || "<w:p/>"}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`,
  );
  return zip.generateAsync({ type: "base64", compression: "DEFLATE" });
}

/** The text of a Word file with tracked changes accepted. Pictures and comments stay in the file. */
export async function markdownFromWord(file: Uint8Array | string): Promise<string> {
  return (await wordView(typeof file === "string" ? base64Bytes(file) : file, "accepted")).text;
}

async function wordView(bytes: Uint8Array, revisionView: "original" | "accepted") {
  const { exportDocxMarkdown } = await import("@betteroffice/docx");
  const { markdown, truncated, diagnostics } = await exportDocxMarkdown(bytes, {
    revisionView,
    stories: ["body", "footnotes", "endnotes"],
    maxBytes: 1024 * 1024,
  });
  if (truncated) throw new Error("Word file too long");
  const text = plainMarkdown(markdown).trim();

  return {
    text,
    unsupported: diagnostics.some(
      (d) =>
        d.code === "unsupported-revision" ||
        d.code === "unsupported-content" ||
        d.code === "parse-warning",
    ),
  };
}

/** Takes the Word engine's notes and needless escapes out of its text. */
export const plainMarkdown = (markdown: string) =>
  markdown
    .replaceAll(/<!-- docx-[^>]*-->\n?/gu, "")
    .replaceAll(/^(#{1,6} )\*\*(.+)\*\*$/gmu, "$1$2")
    .replaceAll(/\\\[((?:\^|S\d)[^\]\\]*)\\\]/gu, "[$1]")
    .replaceAll("\\_", "_")
    .replaceAll(/\n{3,}/gu, "\n\n");

const inlinesOf = (blocks: readonly DocxExportBlock[]): readonly DocxExportInline[] =>
  blocks.flatMap((block) => {
    if ("paragraph" in block) return block.paragraph.inlines;
    if ("blocks" in block) return inlinesOf(block.blocks);
    if (block.kind !== "table") return [];
    return block.table.rows.flatMap((row) => row.cells.flatMap((cell) => inlinesOf(cell.blocks)));
  });

export type WordComment = { quote: string; notes: { author: string; text: string }[] };

/**
 * Word keeps which comments are replies or resolved in a part that T3 checks and then leaves out,
 * because its preview does not need it. This puts that part back for reading the comments.
 */
async function withThreads(file: File, bytes: Uint8Array) {
  const { default: JSZip } = await import("jszip");
  const path = "word/commentsExtended.xml";
  const part = await (await JSZip.loadAsync(await file.arrayBuffer())).file(path)?.async("string");
  if (!part) return bytes;
  const zip = await JSZip.loadAsync(bytes);
  const add = async (name: string, end: string, entry: string) => {
    const xml = (await zip.file(name)?.async("string")) ?? "";
    if (!xml.includes(entry)) zip.file(name, xml.replace(end, `${entry}${end}`));
  };
  zip.file(path, part);
  await add(
    "[Content_Types].xml",
    "</Types>",
    `<Override PartName="/${path}" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.commentsExtended+xml"/>`,
  );
  await add(
    "word/_rels/document.xml.rels",
    "</Relationships>",
    `<Relationship Id="keplerThreads" Type="http://schemas.microsoft.com/office/2011/relationships/commentsExtended" Target="commentsExtended.xml"/>`,
  );
  return zip.generateAsync({ type: "uint8array" });
}

/** Unresolved comments with their replies, each with the text it was placed on. */
export async function wordComments(bytes: Uint8Array): Promise<WordComment[]> {
  const { exportDocxStructured } = await import("@betteroffice/docx");
  const { stories } = await exportDocxStructured(bytes, {
    revisionView: "accepted",
    stories: ["body", "footnotes", "endnotes", "comments"],
    includeFormatting: false,
  });
  const text = stories.flatMap((story) =>
    story.kind === "comment" ? [] : inlinesOf(story.blocks),
  );
  const threads = new Map<string, WordComment>();
  const comments = stories.flatMap(({ comment, blocks }) => (comment ? [{ comment, blocks }] : []));
  const note = ({ comment, blocks }: (typeof comments)[number]) => ({
    author: comment.author?.trim() ?? "",
    text: blocks
      .map((block) =>
        inlinesOf([block])
          .map((inline) => (inline.kind === "text" ? inline.text : " "))
          .join(""),
      )
      .join(" ")
      .replaceAll(/\s+/gu, " ")
      .trim(),
  });
  for (const item of comments) {
    if (item.comment.parentId !== null || item.comment.resolved) continue;
    const parts = item.comment.anchors.flatMap((anchor) => {
      if (anchor.kind !== "range") return [];
      let inside = false;
      let quote = "";
      for (const inline of text) {
        const at = inline.anchor;
        if (at.kind !== "range" || at.story !== anchor.story || inline.kind !== "text") continue;
        const { paraId } = at.start;
        if (paraId === anchor.start.paraId) inside = true;
        else if (inside && anchor.start.paraId === anchor.end.paraId) break;
        if (!inside) continue;
        const from = paraId === anchor.start.paraId ? anchor.start.offset - at.start.offset : 0;
        const to =
          paraId === anchor.end.paraId ? anchor.end.offset - at.start.offset : inline.text.length;
        quote += inline.text.slice(Math.max(0, from), Math.max(0, to));
        if (paraId === anchor.end.paraId && at.end.offset >= anchor.end.offset) break;
      }
      return quote.trim() ? [quote.trim()] : [];
    });
    threads.set(item.comment.id, { quote: parts.join(" … "), notes: [note(item)] });
  }
  for (const item of comments)
    if (item.comment.parentId !== null) threads.get(item.comment.parentId)?.notes.push(note(item));
  return [...threads.values()].flatMap(({ quote, notes }) => {
    const written = notes.filter((entry) => entry.text);
    return written.length ? [{ quote, notes: written }] : [];
  });
}

/** The notes with the comments that are not in them yet. */
export function notesWithComments(notes: string, comments: readonly WordComment[]) {
  const added = comments
    .map(({ quote, notes: written }) =>
      [
        ...(quote ? [`“${quote.length > 300 ? `${quote.slice(0, 300)}…` : quote}”`] : []),
        ...written.map(({ author, text }) => (author ? `${author}: ${text}` : text)),
      ].join("\n"),
    )
    .filter((entry) => !notes.includes(entry));
  return [notes.trimEnd(), ...added].filter(Boolean).join("\n\n");
}

/** T3 bounds and normalizes the archive before the Word engine reads either view. */
export async function inspectWordImport(file: File) {
  const { prepareOffice } = await import("../components/files/officeArchive");
  const prepared = await prepareOffice(await file.arrayBuffer(), "docx");
  if (prepared.truncated) throw new Error("Word preview incomplete");
  const bytes = new Uint8Array(prepared.bytes);
  const accepted = await wordView(bytes, "accepted");
  const original = await wordView(bytes, "original");
  return {
    text: accepted.text,
    // Null, not empty, when they could not be read, so nobody assumes there were none.
    comments: await withThreads(file, bytes)
      .then(wordComments)
      .catch(() => null),
    original: original.text === accepted.text ? null : original.text,
    unsupported: accepted.unsupported || original.unsupported,
  };
}
