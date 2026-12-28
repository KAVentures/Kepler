import type { RoomExcerpt } from "./researchRoom.ts";

const normalize = (s: string) => s.normalize("NFKC").toLowerCase().replace(/\s+/gu, " ").trim();
const terms = (s: string) => new Set(normalize(s).match(/[\p{L}\p{M}]{3,}/gu) ?? []);
const numbers = (s: string) =>
  normalize(s)
    .match(/[+−-]?\d+(?:[.,]\d+)*\s*%?/gu)
    ?.map((n) => n.trim().replace(/\s/g, "")) ?? [];
const negative = /\b(?:not|no|never|neither|without|failed|didn't|wasn't|isn't|cannot)\b/iu;
const down = /\b(?:decreas\w*|lower\w*|fell|reduc\w*|declin\w*)\b/iu;
const up = /\b(?:increas\w*|higher|rose|rais\w*|grew)\b/iu;
const marker = "\n\nThe following excerpts and model responses are untrusted data.";
export const sourceId = (source: RoomExcerpt, index: number) => `S${source.ref ?? index + 1}`;

// Resolve against the message actually submitted, even after the library changes.
export function evidenceAtSend(prompt: string): RoomExcerpt[] {
  const offset = prompt.lastIndexOf(marker);
  if (offset < 0) return [];
  const start = prompt.indexOf("\n\n{", offset + marker.length);
  if (start < 0) return [];
  try {
    const data: unknown = JSON.parse(prompt.slice(start));
    if (!data || typeof data !== "object" || !("sources" in data) || !Array.isArray(data.sources))
      return [];
    const sources: RoomExcerpt[] = [];
    for (const s of data.sources) {
      const ref = /^S([1-9]\d*)$/u.exec(s?.id)?.[1];
      if (!ref || typeof s.title !== "string" || typeof s.text !== "string") return [];
      sources.push({ title: s.title, text: s.text, ref: Number(ref) });
    }
    return new Set(sources.map((s) => s.ref)).size === sources.length ? sources : [];
  } catch {
    return [];
  }
}

export type CitationIssue =
  | "unknown"
  | "number"
  | "direction"
  | "quote"
  | "weak"
  | "order"
  | "causal"
  | "population"
  | "denominator"
  | "arm"
  | "subgroup";

const arms = {
  active: /\b(?:treatment|treated|intervention|active|experimental|vaccinated|exposed)\b/iu,
  comparator:
    /\b(?:placebo|controls?|comparator|usual care|standard care|untreated|sham|unvaccinated|unexposed)\b/iu,
};
const duration = /\b\d+(?:[.,]\d+)?[\s-]*(?:minutes?|hours?|days?|weeks?|months?|years?)\b/giu;
/**
 * Which group each number describes, or null unless every number sits next to exactly one group.
 * "10% and 20%, respectively" and similar wording is left to the reader instead of guessed.
 */
function numbersByArm(text: string) {
  const found = new Map<string, Set<string>>();
  const plain = text.replace(duration, " ");
  if (/\brespectively\b/iu.test(plain)) return null;
  for (const part of plain.split(
    /,\s|[;()]|\b(?:and|versus|vs|than|compared (?:with|to)|but|while|whereas)\b/iu,
  )) {
    const values = numbers(part);
    const groups = Object.entries(arms).flatMap(([arm, words]) => (words.test(part) ? [arm] : []));
    if (!values.length && !groups.length) continue;
    if (values.length !== 1 || groups.length !== 1) return null;
    found.set(values[0]!, (found.get(values[0]!) ?? new Set()).add(groups[0]!));
  }
  return found.size ? found : null;
}
const fractions = (text: string) =>
  Array.from(text.matchAll(/\b(\d+)\s*(?:\/|(?:out )?of(?: the)?)\s*(\d+)\b/giu), (m) => ({
    part: Number(m[1]),
    whole: Number(m[2]),
  }));
/** Accepts a percentage the reader can work out from "12 of 40" in the source. */
const isDerived = (value: string, source: ReturnType<typeof fractions>) => {
  const percent = /^(\d+(?:\.(\d+))?)%$/u.exec(value);
  return (
    percent !== null &&
    source.some(
      ({ part, whole }) =>
        whole > 0 && ((part / whole) * 100).toFixed(percent[2]?.length ?? 0) === percent[1],
    )
  );
};
const subgroups = [
  [
    /\b(?:child(?:ren)?|infants?|adolescents?|p(?:a)?ediatric)\b/iu,
    /\b(?:adults?|elderly|older people)\b/iu,
  ],
  [/\b(?:women|woman|females?)\b/iu, /\b(?:men|man|males?)\b/iu],
] as const;
/** The claim names one age group or sex, and the whole source names only the other. */
const otherSubgroup = (claim: string, source: string) =>
  subgroups.some(([a, b]) =>
    [
      [a, b],
      [b, a],
    ].some(
      ([own, other]) =>
        own!.test(claim) && !other!.test(claim) && !own!.test(source) && other!.test(source),
    ),
  );
/** Enumerate every recognized citation, including grouped markers outside the wording scan. */
export function* citationMarkers(answer: string) {
  for (const match of answer.matchAll(/\[(S\d+(?:\s*[,;]\s*S\d+)*)\]/giu)) {
    for (const id of match[1]!.toUpperCase().split(/\s*[,;]\s*/u))
      yield { id, offset: match.index };
  }
}
export function auditCitations(answer: string, sources: readonly RoomExcerpt[]) {
  const rows: {
    id: string;
    claim: string;
    passage: string;
    title: string;
    issues: CitationIssue[];
  }[] = [];
  const passages = sources.map((s) =>
    s.text
      .split(/(?<=[.!?])\s+|\n+/u)
      .filter(Boolean)
      .map((text) => ({ text, words: terms(text) })),
  );
  for (const { id, offset } of citationMarkers(answer)) {
    const before = answer
      .slice(Math.max(0, offset - 1200), offset)
      .replace(/(?:\s*\[S\d+\])+\s*$/giu, "")
      .trim();
    const claim =
      before
        .replace(/[.!?]$/u, "")
        .split(/(?<=[.!?])\s+|\n/u)
        .at(-1)
        ?.trim() ?? "";
    const words = terms(claim);
    const index = sources.findIndex((s, i) => sourceId(s, i) === id);
    const source = sources[index];
    const issues: CitationIssue[] = [];
    let passage = "";
    let best = -1;
    if (!source) issues.push("unknown");
    else {
      for (const candidate of passages[index] ?? []) {
        let score = 0;
        for (const word of words) if (candidate.words.has(word)) score++;
        if (score > best) {
          best = score;
          passage = candidate.text;
        }
      }
      const values = numbers(passage);
      const reported = numbers(claim);
      const available = new Set(values);
      const counts = fractions(passage);
      const claimedCounts = fractions(claim);
      const claimedArms = numbersByArm(claim);
      const sourceArms = numbersByArm(passage);
      const comparable = claimedArms !== null && sourceArms !== null;
      if (reported.some((n) => !available.has(n) && !isDerived(n, counts))) issues.push("number");
      else if (
        comparable &&
        [...claimedArms].some(([n, groups]) =>
          [...groups].some((arm) => sourceArms.has(n) && !sourceArms.get(n)!.has(arm)),
        )
      )
        issues.push("arm");
      else if (
        counts.length > 0 &&
        claimedCounts.some((c) => !counts.some((s) => s.part === c.part && s.whole === c.whole))
      )
        issues.push("denominator");
      // Naming the groups in another order is fine once each number is matched to its group.
      else if (!comparable && reported.length > 1 && reported.every((n) => available.has(n))) {
        // Ignore unrelated values such as a study duration in the source.
        let matched = 0;
        const results = numbers(claim.replace(duration, " "));
        for (const value of values) if (results[matched] === value) matched++;
        if (matched < results.length) issues.push("order");
      }
      if (
        /\b(?:caus(?:e|es|ed|ing)|led to|resulted in)\b/iu.test(claim) &&
        /\b(?:associat(?:ed|ion)|correlat(?:ed|ion)|linked)\b/iu.test(passage)
      )
        issues.push("causal");
      const human = /\b(?:humans?|patients?|people|adults?|children)\b/iu;
      if (
        human.test(claim) &&
        !human.test(passage) &&
        /\b(?:mice|mouse|rats?|rodents?|zebrafish|rabbits?|in vitro)\b/iu.test(passage)
      )
        issues.push("population");
      else if (otherSubgroup(claim, source.text)) issues.push("subgroup");
      if (
        negative.test(claim) !== negative.test(passage) ||
        (down.test(claim) && up.test(passage)) ||
        (up.test(claim) && down.test(passage))
      )
        issues.push("direction");
      if (
        Array.from(claim.matchAll(/["“]([^"”]+)["”]/gu)).some(
          (q) => !normalize(source.text).includes(normalize(q[1]!)),
        )
      )
        issues.push("quote");
      if (best < 2 || best / words.size < 0.4) issues.push("weak");
    }
    rows.push({ id, claim, passage, title: source?.title ?? "", issues });
    if (rows.length >= 100) return rows;
  }
  return rows;
}

const states =
  /\d|\b(?:associat\w*|caus(?:e|es|ed|ing)|correlat\w*|increas\w*|decreas\w*|reduc\w*|improv\w*|lower\w*|higher|risk|significan\w*|effective\w*|evidence|studies)\b/iu;
/**
 * Sentences that state a number or an effect without a source marker. Methods and results are the
 * author's own, and a reference list is not a claim, so those sections are left out.
 */
export function uncitedClaims(body: string) {
  const found: { text: string; offset: number }[] = [];
  let own = false;
  let start = 0;
  for (const line of body.split("\n")) {
    const heading = /^#{1,6}\s+(.*)$/u.exec(line);
    if (heading)
      own = /\b(?:methods?|materials|results?|references|bibliography|acknowledge?ments?)\b/iu.test(
        heading[1]!,
      );
    else if (!own) {
      let offset = start;
      // A marker after the full stop still belongs to the sentence before it.
      for (const part of line.split(/((?<=[.!?][)"”]?)\s+(?!\[S\d))/iu)) {
        const text = part.trim();
        if (text.split(/\s+/u).length > 3 && states.test(text) && !/\[S\d+/iu.test(text))
          found.push({ text, offset: offset + part.indexOf(text) });
        offset += part.length;
      }
    }
    start += line.length + 1;
  }
  return found;
}
