import type { CitationIssue } from "@t3tools/client-runtime/research-room";
import { useGT } from "gt-react";

export function useIssueLabels(): Record<CitationIssue, string> {
  const gt = useGT();
  return {
    unknown: gt`Unknown source`,
    number: gt`Check numbers`,
    direction: gt`Check direction or negation`,
    quote: gt`Quote mismatch`,
    order: gt`Numbers appear in a different order. Check group assignments.`,
    arm: gt`Check which group this number describes.`,
    denominator: gt`Check the group size.`,
    causal: gt`Check whether association supports causation.`,
    population: gt`Check whether the source studied humans.`,
    subgroup: gt`Check the age group or sex that was studied.`,
    duration: gt`Check the follow-up period and time unit.`,
    statistic: gt`Check mean versus median.`,
    endpoint: gt`Check primary versus secondary outcome.`,
    weak: gt`Little wording in common`,
  };
}
