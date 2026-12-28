import type { Effect } from "./pooling.ts";

export type Extraction = {
  /** Keyed by the field's name, so a renamed field gets its old answers back when renamed back. */
  values: Record<string, { value: string; quote: string }>;
  bias: Record<string, Record<string, { level: string; reason: string }>>;
  effect?: Effect;
  by: string;
  at: string;
  checked?: { by: string; at: string };
};
export const emptyExtraction: Extraction = { values: {}, bias: {}, by: "", at: "" };

/** Levels run from best to worst. The last entry of `domains` is the overall judgement. */
export const biasTools = {
  "RoB 2": {
    levels: ["Low", "Some concerns", "High"],
    domains: [
      "Randomization process",
      "Deviations from intended interventions",
      "Missing outcome data",
      "Measurement of the outcome",
      "Selection of the reported result",
      "Overall",
    ],
  },
  "ROBINS-I": {
    levels: ["Low", "Moderate", "Serious", "Critical", "No information"],
    domains: [
      "Confounding",
      "Selection of participants",
      "Classification of interventions",
      "Deviations from intended interventions",
      "Missing data",
      "Measurement of outcomes",
      "Selection of the reported result",
      "Overall",
    ],
  },
} as const;
export type BiasTool = keyof typeof biasTools;

const own = <T>(record: Record<string, T>, key: string): T | undefined =>
  Object.hasOwn(record, key) ? record[key] : undefined;

/** Any edit withdraws an earlier check, since that person saw something else. */
export function editExtraction(
  extraction: Extraction,
  change: Partial<Pick<Extraction, "values" | "bias" | "effect">>,
  by: string,
  at: string,
): Extraction {
  const { checked: _, ...rest } = extraction;
  return { ...rest, ...change, by, at };
}
export function extractionState(
  extraction: Extraction,
  fields: readonly string[],
  tool: BiasTool,
  needed: number,
) {
  const answers = own(extraction.bias, tool) ?? {};
  const { domains, levels } = biasTools[tool];
  const rank = (domain: string) =>
    (levels as readonly string[]).indexOf(own(answers, domain)?.level ?? "");
  const missingFields = fields.filter((field) => !own(extraction.values, field)?.value.trim());
  const missingDomains = domains.filter(
    (domain) => rank(domain) < 0 || !own(answers, domain)?.reason.trim(),
  );
  // Both tools say a study is overall at least as biased as its worst domain. "No information" is
  // not a degree of bias, so it takes no part in that comparison.
  const known = (domain: string) => (levels[rank(domain)] === "No information" ? -1 : rank(domain));
  const worst = Math.max(...domains.slice(0, -1).map(known));
  const overall = known("Overall");
  const complete = !missingFields.length && !missingDomains.length;
  return {
    missingFields,
    missingDomains,
    started: extraction.by !== "",
    complete,
    tooMild: overall >= 0 && overall < worst ? levels[worst]! : null,
    done: complete && (needed === 1 || extraction.checked !== undefined),
  };
}
export function checkExtraction(extraction: Extraction, by: string, at: string): Extraction | null {
  return extraction.by && extraction.by !== by ? { ...extraction, checked: { by, at } } : null;
}
