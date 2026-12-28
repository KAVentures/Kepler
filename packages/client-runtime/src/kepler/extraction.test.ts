import { expect, it } from "vite-plus/test";
import {
  biasTools,
  checkExtraction,
  editExtraction,
  emptyExtraction,
  extractionState,
  type BiasTool,
} from "./extraction.ts";

const judged = (tool: BiasTool, levels: string[]) => ({
  [tool]: Object.fromEntries(
    biasTools[tool].domains.map((domain, i) => [domain, { level: levels[i]!, reason: "p. 3" }]),
  ),
});
it("needs every field, judgement and reason, then a check by somebody else that edits withdraw", () => {
  const fields = ["Sample size"];
  const values = { "Sample size": { value: "84", quote: "84 adults, p. 2" } };
  const bias = judged("RoB 2", ["Low", "Low", "Low", "Low", "Low", "Low"]);
  const partial = editExtraction(emptyExtraction, { values }, "Ada", "t");
  expect(extractionState(partial, fields, "RoB 2", 2).missingDomains).toHaveLength(6);
  const full = editExtraction(partial, { bias }, "Ada", "t");
  expect(extractionState(full, fields, "RoB 2", 2)).toMatchObject({ complete: true, done: false });
  expect(extractionState(full, fields, "RoB 2", 1).done).toBe(true);
  expect(checkExtraction(full, "Ada", "t")).toBeNull();
  const checked = checkExtraction(full, "Bo", "t")!;
  expect(extractionState(checked, fields, "RoB 2", 2).done).toBe(true);
  const edited = editExtraction(checked, { values }, "Bo", "u");
  expect(edited.checked).toBeUndefined();
  expect(checkExtraction(edited, "Bo", "u")).toBeNull();
  // Another tool has its own judgements, and a prototype name is not an answer.
  expect(extractionState(checked, fields, "ROBINS-I", 2).missingDomains).toHaveLength(8);
  expect(extractionState(checked, ["constructor"], "RoB 2", 2).missingFields).toHaveLength(1);
});
it("flags an overall judgement milder than the worst domain", () => {
  const state = (tool: BiasTool, levels: string[]) =>
    extractionState({ ...emptyExtraction, bias: judged(tool, levels) }, [], tool, 1).tooMild;
  expect(state("RoB 2", ["Low", "High", "Low", "Low", "Low", "Some concerns"])).toBe("High");
  expect(state("RoB 2", ["Low", "Some concerns", "Low", "Low", "Low", "High"])).toBeNull();
  const robins = ["Low", "Low", "No information", "Low", "Low", "Low", "Moderate"];
  expect(state("ROBINS-I", [...robins, "Moderate"])).toBeNull();
  expect(state("ROBINS-I", [...robins, "Low"])).toBe("Moderate");
  expect(state("ROBINS-I", [...robins, "No information"])).toBeNull();
});
