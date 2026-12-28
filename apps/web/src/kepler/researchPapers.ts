import type { Citation } from "./researchPlatforms";
import type { RoomExcerpt } from "@t3tools/client-runtime/research-room";
import { readScans, type ScanLanguage, type ScannedPage } from "./scanReader";

export type Publication = RoomExcerpt & { url: string; record: Citation };

// Letter-size pages come out near 250 dots per inch, enough for footnotes.
const pictureSide = 2800;

/** A plain gray picture (PGM). canvas.toBlob would wait seconds for a busy page to become idle. */
function grayPicture({ width, height, data }: ImageData) {
  const head = new TextEncoder().encode(`P5\n${width} ${height}\n255\n`);
  const picture = new Uint8Array(head.length + width * height);
  picture.set(head);
  for (let from = 0, to = head.length; to < picture.length; from += 4, to++)
    picture[to] = (data[from]! * 77 + data[from + 1]! * 150 + data[from + 2]! * 29) >> 8;
  return picture;
}

/** Reads the words on scanned pages, given by index. A different PDF is refused by its page count. */
export async function readScannedPages(
  file: File,
  count: number,
  scans: readonly number[],
  language: ScanLanguage,
  signal: AbortSignal,
  read: (page: number, result: ScannedPage) => void,
) {
  const { openPdf } = await import("../components/files/pdfDocument");
  const task = openPdf(await file.arrayBuffer());
  try {
    const pdf = await task.promise;
    if (pdf.numPages !== count) throw new Error("Different PDF");
    const picture = async (n: number) => {
      const page = await pdf.getPage(n + 1);
      const { width, height } = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: pictureSide / Math.max(width, height) });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      // The "print" intent keeps going while this tab is in the background.
      await page.render({ canvas, viewport, background: "white", intent: "print" }).promise;
      page.cleanup();
      const pixels = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
      // Browsers keep a canvas's memory until it is made small.
      canvas.width = canvas.height = 0;
      return grayPicture(pixels);
    };
    await readScans(language, scans, picture, signal, read);
  } finally {
    await task.destroy();
  }
}

export async function readPaper(file: File): Promise<string[]> {
  if (file.size > 64 * 1024 * 1024) throw new Error("PDF size limit");
  const { openPdf } = await import("../components/files/pdfDocument");
  const task = openPdf(await file.arrayBuffer());

  try {
    const pdf = await task.promise;
    if (pdf.numPages > 2000) throw new Error("PDF page limit");
    const pages: string[] = [];
    let size = 0;
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const content = await page.getTextContent();
      const text = content.items
        .map((item) => ("str" in item ? item.str + (item.hasEOL ? "\n" : " ") : ""))
        .join("")
        .trim();
      page.cleanup();
      size += text.length;
      if (size > 12000000) throw new Error("PDF text limit");
      pages.push(text);
    }
    return pages;
  } finally {
    await task.destroy();
  }
}

const clean = (value: unknown) =>
  typeof value === "string"
    ? value
        .replace(/<[^>]*>/gu, " ")
        .replace(/\s+/gu, " ")
        .trim()
    : "";
function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? Object.fromEntries(Object.entries(value)) : {};
}
export function publications(data: unknown): Publication[] {
  const body = record(data);
  const rows: unknown = record(body.message).items ?? record(body.resultList).result;
  if (!Array.isArray(rows)) throw new Error("Unexpected literature response");
  const results: Publication[] = [];
  for (const item of rows.slice(0, 12)) {
    const row = record(item);
    const title = clean(Array.isArray(row.title) ? row.title[0] : row.title);
    if (!title) continue;
    const doi = clean(row.DOI ?? row.doi);
    const date = record(row.published)["date-parts"];
    const year =
      clean(row.pubYear) ||
      (Array.isArray(date) && Number.isInteger(date[0]?.[0]) ? String(date[0][0]) : "");
    const author =
      clean(row.authorString) ||
      (Array.isArray(row.author)
        ? row.author
            .slice(0, 4)
            .map((a) => clean(record(a).family))
            .join(", ")
        : "");
    const url = /^10\.\d{4,9}\/\S+$/iu.test(doi)
      ? "https://doi.org/" + doi.split("/").map(encodeURIComponent).join("/")
      : clean(row.id) && clean(row.source)
        ? "https://europepmc.org/article/" +
          encodeURIComponent(clean(row.source)) +
          "/" +
          encodeURIComponent(clean(row.id))
        : "";
    if (results.some((item) => (url ? item.url === url : item.title.split(" · ")[0] === title)))
      continue;
    const people = record(row.authorList).author ?? row.author;
    const journal = record(row.journalInfo);
    const names = (Array.isArray(people) ? people : []).map((person) => {
      const { family, given, lastName, firstName, initials, name, fullName } = record(person);
      const last = clean(family ?? lastName);
      const first = clean(given ?? firstName ?? initials);
      return last && first ? last + ", " + first : last || clean(name ?? fullName);
    });
    const container = row["container-title"];
    results.push({
      record: {
        platform: "CSL JSON",
        identifier: doi || url,
        url,
        title,
        authors: names.filter(Boolean),
        date: year,
        doi,
        journal:
          clean(Array.isArray(container) ? container[0] : container) ||
          clean(record(journal.journal).title),
        volume: clean(row.volume ?? journal.volume),
        issue: clean(row.issue ?? journal.issue),
        pages: clean(row.page ?? row.pageInfo),
        version: "",
        files: [],
        abstract: "",
        imported: "",
        via: "Literature search",
      },
      title: [title, author.slice(0, 130), year, url].filter(Boolean).join(" · "),
      url,
      text: clean(row.abstract ?? row.abstractText),
    });
  }
  return results;
}
export async function searchPapers(query: string, source: "crossref" | "pmc", signal: AbortSignal) {
  const url =
    source === "crossref"
      ? new URL("https://api.crossref.org/works")
      : new URL("https://www.ebi.ac.uk/europepmc/webservices/rest/search");
  url.search = new URLSearchParams(
    source === "crossref"
      ? { "query.bibliographic": query, rows: "10" }
      : { query, format: "json", resultType: "core", pageSize: "10" },
  ).toString();
  const response = await fetch(url, { credentials: "omit", referrerPolicy: "no-referrer", signal });
  if (!response.ok) throw new Error("Literature search failed");
  return publications(await response.json());
}
