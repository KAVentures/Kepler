export type FlowStep = {
  /** What continues to the next step, one entry per line. */
  main: readonly string[];
  /** What leaves the review at this step. */
  side?: readonly string[];
};
export type FlowStage = { title: string; steps: readonly FlowStep[] };

export const escapeXml = (text: string) =>
  text
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/gu, "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
// SVG text does not wrap, so lines break by an estimate where Chinese, Japanese and Korean count double.
export const textWidth = (text: string) =>
  [...text].reduce(
    (sum, c) =>
      sum +
      (/[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uff60]/u.test(c) ? 2 : 1),
    0,
  );
function wrap(text: string, limit: number) {
  const lines = [""];
  // Splits after spaces, and inside anything that is longer than a line.
  for (const word of text.match(/\S+\s*|\s+/gu) ?? [])
    for (const part of textWidth(word.trimEnd()) > limit ? [...word] : [word]) {
      if (lines.at(-1) && textWidth(lines.at(-1)! + part.trimEnd()) > limit) lines.push("");
      lines[lines.length - 1] += part;
    }
  return lines.map((line) => line.trimEnd());
}

const box = { width: 300, pad: 12, line: 18, chars: 42 };
const columns = { main: 48, side: 408 };
const gap = 32;
const total = columns.side + box.width + 8;

/** The two-column PRISMA 2020 layout as a standalone SVG, which opens in Word and drawing apps. */
export function flowDiagram(stages: readonly FlowStage[], heading = "") {
  const shapes: string[] = [];
  const text = (lines: readonly string[], x: number, y: number) =>
    lines
      .map(
        (line, i) =>
          `<text x="${x + box.pad}" y="${y + box.pad + 13 + i * box.line}">${escapeXml(line)}</text>`,
      )
      .join("");
  const rectangle = (lines: readonly string[], x: number, y: number, height: number) =>
    `<rect x="${x}" y="${y}" width="${box.width}" height="${height}" fill="#fff" stroke="#000"/>${text(lines, x, y)}`;
  const arrow = (x1: number, y1: number, x2: number, y2: number) =>
    `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#000" marker-end="url(#arrow)"/>`;
  const fit = (lines: readonly string[]) => lines.flatMap((line) => wrap(line, box.chars));
  const tall = (lines: readonly string[]) => lines.length * box.line + box.pad * 2;
  const top = heading ? wrap(heading, 96) : [];
  let y = 8 + top.length * box.line + (top.length ? 8 : 0);
  let below: number | null = null;
  const middle = columns.main + box.width / 2;
  for (const { title, steps } of stages) {
    const start = y;
    for (const step of steps) {
      const main = fit(step.main);
      const side = step.side && fit(step.side);
      // The stage name runs up the side, so a stage with one short step still has to fit it.
      const height = Math.max(tall(main), steps.length === 1 ? textWidth(title) * 8 + 16 : 0);
      if (below !== null) shapes.push(arrow(middle, below, middle, y));
      shapes.push(rectangle(main, columns.main, y, height));
      if (side) {
        shapes.push(rectangle(side, columns.side, y, tall(side)));
        const level = y + Math.min(height, tall(side)) / 2;
        shapes.push(arrow(columns.main + box.width, level, columns.side, level));
      }
      below = y + height;
      y += Math.max(height, side ? tall(side) : 0) + gap;
    }
    const end = y - gap;
    const center = (start + end) / 2;
    shapes.push(
      `<rect x="8" y="${start}" width="28" height="${end - start}" rx="6" fill="#dbe7f5" stroke="#000"/>` +
        `<text x="22" y="${center}" transform="rotate(-90 22 ${center})" text-anchor="middle" dominant-baseline="central" font-weight="bold">${escapeXml(title)}</text>`,
    );
  }
  const height = y - gap + 8;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${total}" height="${height}" viewBox="0 0 ${total} ${height}" font-family="Arial, Helvetica, sans-serif" font-size="13">` +
    '<defs><marker id="arrow" markerWidth="9" markerHeight="8" refX="9" refY="4" orient="auto"><path d="M0,0 L9,4 L0,8 z"/></marker></defs>' +
    `<rect width="${total}" height="${height}" fill="#fff"/>` +
    top
      .map(
        (line, i) =>
          `<text x="8" y="${20 + i * box.line}" font-weight="bold">${escapeXml(line)}</text>`,
      )
      .join("") +
    shapes.join("") +
    "</svg>"
  );
}
