import {
  forestPlot,
  formatEffect,
  pool,
  readEffect,
  type Extraction,
} from "@t3tools/client-runtime/research-room";
import { T, useGT } from "gt-react";
import { DiagramFigure } from "./DiagramFigure";
import type { Paper, Screening } from "./screeningData";

export function CombinedResults({
  pooling,
  rows,
}: {
  pooling: NonNullable<Screening["pooling"]>;
  rows: readonly { paper: Paper; extraction: Extraction; state: { done: boolean } }[];
}) {
  const gt = useGT();
  const { measure, outcome } = pooling;
  const read = rows.map((row) => ({ ...row, effect: readEffect(row.extraction.effect, measure) }));
  const usable = read.flatMap(({ paper, state, effect }) =>
    state.done && effect.problem === null ? [{ paper, ...effect.point }] : [],
  );
  const left = read.filter(({ state, effect }) => !state.done || effect.problem !== null);
  const pooled = pool(usable);
  const reach = 1.959963984540054;
  return (
    <section className="space-y-3 rounded-lg border p-3">
      <strong>
        <T>Combined result</T>
        {outcome && " · " + outcome}
      </strong>
      {pooled ? (
        <>
          <p className="font-medium">
            {gt`${{ effect: formatEffect(pooled, measure) }}, from ${{ count: usable.length }} papers`}
          </p>
          <DiagramFigure
            name="Kepler-forest-plot"
            alt={gt`Forest plot of ${{ count: usable.length }} papers. Combined result: ${{ effect: formatEffect(pooled, measure) }}.`}
            svg={forestPlot({
              measure,
              pooled,
              studies: usable.map(({ paper, y, se }) => ({
                label: paper.id + " · " + paper.record.title,
                y,
                low: y - reach * se,
                high: y + reach * se,
              })),
              names: {
                study: gt`Paper`,
                effect: gt`Effect [95% CI]`,
                weight: gt`Weight`,
                combined: gt`Combined`,
                prediction: gt`Range expected in a new study`,
              },
            })}
          />
          <p className="text-xs leading-relaxed text-muted-foreground">
            {gt`Differences between studies: I² ${{ share: pooled.i2.toFixed(0) }}%, tau² ${{ tau: pooled.tau2.toFixed(3) }}.`}{" "}
            <T>
              Random-effects model with restricted maximum likelihood (REML) and a Hartung-Knapp
              interval, with its variance correction kept at 1 or more.
            </T>
          </p>
          {usable.length < 5 && (
            <p>
              <T>
                With fewer than five papers, the differences between studies are very uncertain.
              </T>
            </p>
          )}
        </>
      ) : (
        <p className="text-muted-foreground">
          <T>At least two finished papers need a result before they can be combined.</T>
        </p>
      )}
      {left.length > 0 && (
        <p>
          <T>Not included, because the paper is unfinished or its result is missing or unclear</T>
          {": "}
          {left.map(({ paper }) => paper.id).join(", ")}
        </p>
      )}
      <p className="text-xs leading-relaxed text-muted-foreground">
        <T>
          Only combine papers that ask the same question and measure the same outcome in the same
          way. If two papers report the same study, enter the result once. Ask a statistician before
          you publish.
        </T>
      </p>
    </section>
  );
}
