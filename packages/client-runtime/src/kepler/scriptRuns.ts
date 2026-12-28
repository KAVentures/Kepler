import { readableText } from "./latex.ts";
export type ScriptLanguage = "Python" | "R";
export const scriptLanguage = (name: string): ScriptLanguage | null =>
  /\.py$/iu.test(name) ? "Python" : /\.r$/iu.test(name) ? "R" : null;

/** The add-on packages a script asks for by name. Ones it builds at run time are not seen. */
export function scriptPackages(language: ScriptLanguage, script: string): string[] {
  const code = script.replaceAll(/^\s*#.*$/gmu, "");
  const names =
    language === "R"
      ? Array.from(
          code.matchAll(
            /\b(?:library|require|requireNamespace|loadNamespace)\s*\(\s*["']?([A-Za-z][\w.]*)|\b([A-Za-z][\w.]*):::?[\w.]/gu,
          ),
          (match) => match[1] ?? match[2]!,
        )
      : Array.from(
          code.matchAll(/^[ \t]*(?:from[ \t]+([\w.]+)[ \t]+import\b|import[ \t]+([^\n;#]+))/gmu),
          (match) =>
            (match[1] ?? match[2]!).split(",").map((part) => part.trim().split(/[.\s]/u)[0]!),
        ).flat();
  return [...new Set(names.filter(Boolean))];
}

const builtIn = new Set(
  "R base compiler datasets graphics grDevices grid methods parallel splines stats stats4 tcltk tools utils webr".split(
    " ",
  ),
);
/** Every add-on R package needed for `wanted`, read from a repository's PACKAGES index. */
export function rPackages(index: string, wanted: readonly string[]) {
  const known = new Map<string, { name: string; version: string; needs: string[] }>();
  for (const record of index.split(/\n\s*\n/u)) {
    const fields = new Map(
      record
        .replaceAll(/\n\s+/gu, " ")
        .split("\n")
        .map((line) => [
          line.slice(0, line.indexOf(":")),
          line.slice(line.indexOf(":") + 1).trim(),
        ]),
    );
    const name = fields.get("Package");
    const version = fields.get("Version");
    if (!name || !version) continue;
    const needs = [fields.get("Depends"), fields.get("Imports")]
      .flatMap((list) => list?.split(",") ?? [])
      .map((item) => item.trim().split(/[\s(]/u)[0]!)
      .filter((item) => item && !builtIn.has(item));
    known.set(name, { name, version, needs });
  }
  const found = new Map<string, { name: string; version: string }>();
  const missing: string[] = [];
  const add = (name: string) => {
    if (builtIn.has(name) || found.has(name) || missing.includes(name)) return;
    const item = known.get(name);
    if (!item) return void missing.push(name);
    found.set(name, { name, version: item.version });
    item.needs.forEach(add);
  };
  wanted.forEach(add);
  return { packages: [...found.values()], missing };
}

type Stated = { text: string; value: number; digits: number; percent: boolean; sentence: string };
/** Decimals, percentages and group sizes. Thresholds (p < 0.001) and levels (95% CI) are not results. */
function statedNumbers(source: string): Stated[] {
  const manuscript = readableText(source);
  const text = manuscript.replaceAll(/\[[^\]\n]*\]/gu, (cited) => " ".repeat(cited.length));
  const stated: Stated[] = [];
  for (const match of text.matchAll(
    /(?<![\w.,/])((?<!\d)[−-])?(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d*\.\d+|\d+)(?:\s?(%))?(?![\w/]|[.,]\d)/gu,
  )) {
    const before = text.slice(0, match.index);
    const whole = !match[2]!.includes(".");
    const after = text.slice(match.index + match[0].length, match.index + match[0].length + 20);
    if (/[<>≤≥]\s*$/u.test(before)) continue;
    if (match[3] && /^\s*(?:CI|confidence|credible|prediction)\b/iu.test(after)) continue;
    if (whole && !match[3] && !/\bn\s*=\s*$/iu.test(before)) continue;
    const start = Math.max(
      before.lastIndexOf("\n"),
      ...[...before.matchAll(/[.!?]\s/gu)].map((m) => m.index + 1),
    );
    const rest = text.slice(match.index).search(/[.!?](?:\s|$)|\n/u);
    stated.push({
      text: match[0].trim(),
      value: Number(match[2]!.replaceAll(",", "")) * (match[1] ? -1 : 1),
      digits: match[2]!.split(".")[1]?.length ?? 0,
      percent: Boolean(match[3]),
      sentence: manuscript
        .slice(start + 1, rest < 0 ? undefined : match.index + rest + 1)
        .replaceAll(/\s+/gu, " ")
        .trim(),
    });
  }
  return stated;
}

/**
 * Which numbers in the manuscript also occur in a script's output, at the manuscript's precision.
 * A match shows only that the number was printed, not that it is the right result.
 */
export function compareNumbers(manuscript: string, output: string) {
  const printed = Array.from(
    output.matchAll(/(?<![\w.])[−-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/giu),
    (match) => Number(match[0].replace("−", "-")),
  ).filter(Number.isFinite);
  const matches = ({ value, digits, percent }: Stated) => {
    const close = (candidate: number) =>
      Math.abs(candidate - value) <= 0.5 * 10 ** -digits + 1e-9 * Math.max(1, Math.abs(value));
    // "Fell by 2.3" states the size of a printed -2.3.
    return printed.some((number) =>
      [number, ...(value > 0 ? [Math.abs(number)] : [])].some(
        (candidate) => close(candidate) || (percent && close(candidate * 100)),
      ),
    );
  };
  const stated = statedNumbers(manuscript);
  const missing = stated.filter((item) => !matches(item));
  return {
    total: stated.length,
    found: stated.length - missing.length,
    missing: missing.map(({ text, sentence }) => ({ text, sentence })),
    /** Every sentence with a number that was printed, with those numbers. */
    printed: [
      ...stated
        .filter((item) => !missing.includes(item))
        .reduce(
          (found, { text, sentence }) =>
            found.set(sentence, [...(found.get(sentence) ?? []), text]),
          new Map<string, string[]>(),
        ),
    ].map(([sentence, numbers]) => ({ sentence, numbers })),
  };
}

const heading = (names: string) =>
  new RegExp(
    String.raw`^[ \t]*(#{0,6})[ \t]*(?:\*\*)?(?:\d+\.?[ \t]+)?(?:${names})(?:\*\*)?:?[ \t]*$`,
    "imu",
  );
const abstractHeading = heading("(?:structured |executive )?(?:abstract|summary)");
const afterAbstract = heading("introduction|background|key ?words|main text");
const references = heading("references|bibliography|literature cited|works cited");

/** Where the abstract is. Blanked LaTeX keeps every offset, so both texts share these. */
function abstractRange(source: string, text: string) {
  const latex = /\\begin\{abstract\}([\s\S]*?)\\end\{abstract\}/u.exec(source);
  if (latex) return { from: latex.index, to: latex.index + latex[0].length };
  const start = abstractHeading.exec(text);
  if (!start) return null;
  const from = start.index + start[0].length;
  const rest = text.slice(from);
  const level = start[1]!.length;
  const next = level ? new RegExp(`^[ \\t]*#{1,${level}}(?!#)`, "mu").exec(rest) : null;
  const ends = [next?.index, level ? undefined : afterAbstract.exec(rest)?.index].filter(
    (index) => index !== undefined,
  );
  return ends.length ? { from, to: from + Math.min(...ends) } : null;
}

/** Numbers the abstract states and the rest of the manuscript does not, or null without an abstract. */
export function abstractNumbers(manuscript: string) {
  const text = readableText(manuscript);
  const range = abstractRange(manuscript, text);
  if (!range) return null;
  const body = text.slice(0, range.from) + "\n" + text.slice(range.to);
  const cut = references.exec(body)?.index ?? body.length;
  return compareNumbers(
    text.slice(range.from, range.to),
    body.slice(0, cut).replaceAll(/(?<=\d),(?=\d{3}(?!\d))/gu, ""),
  ).missing;
}

type Run = {
  readonly main: string;
  readonly output: string;
  readonly error: string | null;
  readonly files: readonly { readonly name: string; readonly sha256: string }[];
};
/** A person's decision that a sentence states what one version of a script and its data gave. */
export type ResultCheck = {
  claim: string;
  numbers: string[];
  main: string;
  files: { name: string; sha256: string }[];
  at: string;
};
export type ResultState =
  | { kind: "current" }
  | { kind: "edited" }
  | { kind: "different"; numbers: string[] }
  | { kind: "data"; files: string[] };

/**
 * Whether a check still holds against the draft and the newest finished run of the same script.
 * `runs` starts with the newest. Kepler sees only files that were run, not later edits on disk.
 */
export function resultState(
  check: ResultCheck,
  manuscript: string,
  runs: readonly Run[],
): ResultState {
  if (!statedNumbers(manuscript).some(({ sentence }) => sentence === check.claim))
    return { kind: "edited" };
  const run = runs.find(({ main, error }) => main === check.main && error === null);
  if (!run) return { kind: "current" };
  const missing = new Set(compareNumbers(check.claim, run.output).missing.map(({ text }) => text));
  const numbers = check.numbers.filter((text) => missing.has(text));
  if (numbers.length) return { kind: "different", numbers };
  const before = new Map(check.files.map(({ name, sha256 }) => [name, sha256]));
  const after = new Map(run.files.map(({ name, sha256 }) => [name, sha256]));
  const files = [...new Set([...before.keys(), ...after.keys()])].filter(
    (name) => before.get(name) !== after.get(name),
  );
  return files.length ? { kind: "data", files } : { kind: "current" };
}
