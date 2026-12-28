import type { ManuscriptLook } from "@t3tools/client-runtime/research-room";

const median = (values: number[]) => values.toSorted((a, b) => a - b)[values.length >> 1] ?? 0;
const most = <K>(counts: Map<K, number>) =>
  [...counts].reduce<[K, number] | undefined>(
    (a, b) => (a && a[1] >= b[1] ? a : b),
    undefined,
  )?.[0];

/** The font a Word file can use for the one inside a PDF. */
function wordFont(name: string, serif: boolean) {
  const plain = name.replace(/^[A-Z]{6}\+/u, "");
  const known: [RegExp, string][] = [
    [/arial|helvet|nimbussan|liberationsans/iu, "Arial"],
    [/calibri|carlito/iu, "Calibri"],
    [/cambria|caladea/iu, "Cambria"],
    [/garamond/iu, "Garamond"],
    [/georgia|gelasio/iu, "Georgia"],
    [/palatin|pagella/iu, "Palatino Linotype"],
    [/verdana/iu, "Verdana"],
    [/times|nimbusrom|termes|stix|liberationserif/iu, "Times New Roman"],
  ];
  const found = known.find(([pattern]) => pattern.test(plain)) ?? known.at(serif ? -1 : 0)!;
  return found[1];
}

type Piece = { x: number; end: number; y: number; size: number; font: string; page: number };

/** Measures how a PDF is set: fonts, sizes, spacing, columns, margins and paper. */
export async function lookOfPaper(file: File): Promise<Partial<ManuscriptLook> | null> {
  const { openPdf } = await import("../components/files/pdfDocument");
  const task = openPdf(await file.arrayBuffer());
  try {
    const pdf = await task.promise;
    const pieces: Piece[] = [];
    const names = new Map<string, { name: string; serif: boolean }>();
    let paper = { width: 0, height: 0 };
    // The first page has a title block, so later pages say more about the text.
    for (let n = Math.min(2, pdf.numPages); n <= Math.min(5, pdf.numPages); n++) {
      const page = await pdf.getPage(n);
      const { width, height } = page.getViewport({ scale: 1 });
      paper = { width, height };
      const { items, styles } = await page.getTextContent();
      // Font names are only known once the page's drawing steps are read.
      await page.getOperatorList();
      for (const item of items) {
        if (!("str" in item) || !item.str.trim()) continue;
        const [, , c = 0, d = 0, x = 0, y = 0] = item.transform as number[];
        if (!names.has(item.fontName)) {
          const loaded = page.commonObjs.has(item.fontName)
            ? (page.commonObjs.get(item.fontName) as { name?: string } | null)
            : null;
          const family = styles[item.fontName]?.fontFamily ?? "";
          names.set(item.fontName, {
            name: loaded?.name ?? "",
            serif: family !== "sans-serif",
          });
        }
        pieces.push({
          x,
          end: x + item.width,
          y,
          size: Math.round(Math.hypot(c, d) * 2) / 2,
          font: item.fontName,
          page: n,
        });
      }
      page.cleanup();
    }
    const length = (piece: Piece) => piece.end - piece.x;
    const sizes = new Map<number, number>();
    for (const piece of pieces) sizes.set(piece.size, (sizes.get(piece.size) ?? 0) + length(piece));
    const size = most(sizes);
    if (!size) return null;
    const text = pieces.filter((piece) => piece.size === size);
    const fonts = new Map<string, number>();
    for (const piece of text) fonts.set(piece.font, (fonts.get(piece.font) ?? 0) + length(piece));
    const font = names.get(most(fonts) ?? "") ?? { name: "", serif: true };

    // Pieces on one height with no wide gap between them are one line of one column.
    const lines: Piece[] = [];
    for (const piece of text.toSorted((a, b) => a.page - b.page || b.y - a.y || a.x - b.x)) {
      const last = lines.at(-1);
      if (
        last?.page === piece.page &&
        Math.abs(last.y - piece.y) < size / 4 &&
        piece.x - last.end < size * 1.2
      )
        last.end = Math.max(last.end, piece.end);
      else lines.push({ ...piece });
    }
    const long = lines.filter((line) => length(line) > paper.width * 0.2);
    if (long.length < 5) return null;
    const middle = paper.width / 2;
    const right = long.filter((line) => line.x > middle - size);
    const narrow = long.filter((line) => length(line) < paper.width * 0.5);
    const columns = right.length > long.length / 5 && narrow.length > long.length / 2 ? 2 : 1;
    const first = long.filter((line) => line.x < middle - size);
    const left = median(first.map((line) => line.x));
    const edges = first.map((line) => line.end);
    const edge = edges.toSorted((a, b) => a - b)[Math.floor(edges.length * 0.75)] ?? 0;
    const steps: number[] = [];
    for (let i = 1; i < first.length; i++) {
      const step = first[i - 1]!.y - first[i]!.y;
      if (first[i - 1]!.page === first[i]!.page && step > size * 0.8 && step < size * 3)
        steps.push(step);
    }
    // Word's single line is about 1.15 times the size of the letters.
    const spacing = steps.length ? median(steps) / size / 1.15 : 1;
    return {
      font: wordFont(font.name, font.serif),
      size: Math.max(6, Math.min(24, size)),
      lineSpacing: Math.max(0.8, Math.min(3, Math.round(spacing * 20) / 20)),
      margin: Math.max(0.5, Math.min(6, Math.round((left / 72) * 2.54 * 10) / 10)),
      columns,
      justified: edges.filter((end) => Math.abs(end - edge) < 2).length > edges.length / 2,
      paper: Math.abs(paper.width - 612) < 6 ? "letter" : "a4",
    };
  } finally {
    await task.destroy();
  }
}
