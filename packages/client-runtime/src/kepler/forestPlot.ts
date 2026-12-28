import { escapeXml, textWidth } from "./flowDiagram.ts";
import type { Measure, Pooled } from "./pooling.ts";

const number = (value: number) =>
  Math.abs(value) >= 100 ? value.toFixed(0) : value.toFixed(Math.abs(value) >= 10 ? 1 : 2);
/** Turns a value on the calculation scale back into the paper's units. */
const fromScale = (value: number, measure: Measure) =>
  measure === "ratio" ? Math.exp(value) : value;
export const formatEffect = (
  { y, low, high }: { y: number; low: number; high: number },
  measure: Measure,
) => {
  const show = (value: number) => number(fromScale(value, measure));
  return `${show(y)} [${show(low)}, ${show(high)}]`;
};

function ticks(low: number, high: number, measure: Measure) {
  if (measure === "ratio") {
    const all = [0.001, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 1000];
    const seen = all.filter((n) => Math.log(n) >= low && Math.log(n) <= high);
    const kept = seen.length > 6 ? seen.filter((n) => /^(?:0\.0*)?10*$/u.test(String(n))) : seen;
    return kept.map((n) => ({ at: Math.log(n), label: String(n) }));
  }
  const rough = (high - low) / 5;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].find((n) => n * power >= rough)! * power;
  const first = Math.ceil(low / step);
  return Array.from({ length: Math.floor(high / step) - first + 1 }, (_, i) => {
    const at = (first + i) * step;
    return { at, label: String(Number(at.toPrecision(6))) };
  });
}

const left = 270;
const plot = 280;
const right = 230;
const total = left + plot + right;
const line = 24;

export function forestPlot({
  studies,
  pooled,
  measure,
  names,
}: {
  studies: readonly { label: string; y: number; low: number; high: number }[];
  pooled: Pooled;
  measure: Measure;
  names: { study: string; effect: string; weight: string; combined: string; prediction: string };
}) {
  // The combined result and "no effect" are always in view. Very wide intervals end in an arrow.
  const reach = [0, pooled.low, pooled.high, ...studies.map(({ y }) => y)];
  const [near, far] = [Math.min(...reach), Math.max(...reach)];
  const room = Math.max(far - near, 1e-9) * 0.35;
  const [min, max] = [near - room, far + room];
  const x = (value: number) => left + ((value - min) / (max - min)) * plot;
  const inView = (value: number) => Math.min(max, Math.max(min, value));
  const short = (label: string) => {
    let text = label;
    while (textWidth(text) > 38) text = text.slice(0, -1).trimEnd();
    return text === label ? text : text + "…";
  };
  const write = (text: string, at: number, y: number, more = "") =>
    `<text x="${at}" y="${y}" ${more}>${escapeXml(text)}</text>`;
  const interval = (low: number, high: number, y: number, more = "") =>
    `<line x1="${x(inView(low))}" x2="${x(inView(high))}" y1="${y}" y2="${y}" stroke="#000" ${more}${low < min ? ' marker-start="url(#cut)"' : ""}${high > max ? ' marker-end="url(#cut)"' : ""}/>`;
  const bold = 'font-weight="bold"';
  const end = `text-anchor="end"`;
  const parts = [
    write(names.study, 8, 20, bold),
    write(names.effect, total - 60, 20, `${bold} ${end}`),
    write(names.weight, total - 8, 20, `${bold} ${end}`),
    `<line x1="8" x2="${total - 8}" y1="30" y2="30" stroke="#000"/>`,
  ];
  const heaviest = Math.max(...pooled.weights);
  studies.forEach((study, i) => {
    const y = 48 + i * line;
    const size = 4 + 9 * Math.sqrt(pooled.weights[i]! / heaviest);
    parts.push(
      write(short(study.label), 8, y + 4),
      interval(study.low, study.high, y),
      `<rect x="${x(study.y) - size / 2}" y="${y - size / 2}" width="${size}" height="${size}" fill="#1f4e9e"/>`,
      write(formatEffect(study, measure), total - 60, y + 4, end),
      write(pooled.weights[i]!.toFixed(1) + "%", total - 8, y + 4, end),
    );
  });
  const y = 56 + studies.length * line;
  const bottom = y + line + 14;
  parts.push(
    `<line x1="${x(0)}" x2="${x(0)}" y1="34" y2="${bottom}" stroke="#777" stroke-dasharray="4 3"/>`,
    `<polygon points="${x(pooled.low)},${y} ${x(pooled.y)},${y - 7} ${x(pooled.high)},${y} ${x(pooled.y)},${y + 7}" fill="#000"/>`,
    write(short(names.combined), 8, y + 4, bold),
    write(formatEffect(pooled, measure), total - 60, y + 4, `${bold} ${end}`),
    write("100%", total - 8, y + 4, `${bold} ${end}`),
    interval(pooled.prediction.low, pooled.prediction.high, y + line, 'stroke-width="3"'),
    write(short(names.prediction), 8, y + line + 4),
    write(
      `[${[pooled.prediction.low, pooled.prediction.high].map((value) => number(fromScale(value, measure))).join(", ")}]`,
      total - 60,
      y + line + 4,
      end,
    ),
    `<line x1="${left}" x2="${left + plot}" y1="${bottom}" y2="${bottom}" stroke="#000"/>`,
    ...ticks(min, max, measure).map(
      ({ at, label }) =>
        `<line x1="${x(at)}" x2="${x(at)}" y1="${bottom}" y2="${bottom + 5}" stroke="#000"/>` +
        write(label, x(at), bottom + 19, 'text-anchor="middle"'),
    ),
  );
  const height = bottom + 28;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${total}" height="${height}" viewBox="0 0 ${total} ${height}" font-family="Arial, Helvetica, sans-serif" font-size="12">` +
    '<defs><marker id="cut" markerWidth="7" markerHeight="8" refX="7" refY="4" orient="auto-start-reverse" markerUnits="userSpaceOnUse"><path d="M0,0 L7,4 L0,8 z"/></marker></defs>' +
    `<rect width="${total}" height="${height}" fill="#fff"/>${parts.join("")}</svg>`
  );
}
