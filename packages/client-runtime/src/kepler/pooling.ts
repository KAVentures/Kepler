/** `ratio` covers odds, risk and hazard ratios, which are combined on the log scale. */
export type Measure = "ratio" | "difference";
/** As typed from the paper: the estimate and its 95% confidence interval. */
export type Effect = { estimate: string; low: string; high: string };
type EffectProblem = "empty" | "number" | "order" | "ratio";
type Point = { y: number; se: number };

const z = 1.959963984540054;

export function readEffect(
  effect: Effect | undefined,
  measure: Measure,
): { problem: EffectProblem } | { problem: null; point: Point; uneven: boolean } {
  const typed = [effect?.estimate, effect?.low, effect?.high].map((text) =>
    (text ?? "").trim().replaceAll(/[\u2212\u2013]/gu, "-"),
  );
  if (typed.every((text) => !text)) return { problem: "empty" };
  // A decimal comma would be read differently from country to country, so it is refused.
  if (typed.some((text) => !/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)$/u.test(text)))
    return { problem: "number" };
  const [estimate, low, high] = typed.map(Number) as [number, number, number];
  if (low >= high || estimate < low || estimate > high) return { problem: "order" };
  if (measure === "ratio" && low <= 0) return { problem: "ratio" };
  const scale = measure === "ratio" ? Math.log : (value: number) => value;
  const [y, from, to] = [scale(estimate), scale(low), scale(high)];
  return {
    problem: null,
    point: { y, se: (to - from) / (2 * z) },
    // Rounding shifts the middle a little. More than this can be a typo or the wrong measure.
    uneven: Math.abs(y - (from + to) / 2) > 0.15 * (to - from),
  };
}

/** P(|T| < t), exact for whole degrees of freedom (Abramowitz and Stegun 26.7.3 and 26.7.4). */
function inside(t: number, df: number) {
  const angle = Math.atan(t / Math.sqrt(df));
  const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
  const odd = df % 2 === 1;
  let term = odd ? cos : 1;
  let sum = df === 1 ? 0 : term;
  for (let i = odd ? 3 : 2; i < df - 1; i += 2) {
    term *= (cos * cos * (i - 1)) / i;
    sum += term;
  }
  return odd ? (2 / Math.PI) * (angle + sin * sum) : sin * sum;
}
export function tQuantile(df: number) {
  let [low, high] = [0, 13];
  for (let i = 0; i < 60; i++) {
    const middle = (low + high) / 2;
    if (inside(middle, df) < 0.95) low = middle;
    else high = middle;
  }
  return high;
}

/**
 * Random-effects meta-analysis: between-study variance by restricted maximum likelihood, interval
 * by Hartung and Knapp, never narrower than their unadjusted variance. Checked against metafor.
 */
export function pool(points: readonly Point[]) {
  const k = points.length;
  if (k < 2) return null;
  const variances = points.map(({ se }) => se * se);
  const fit = (tau2: number) => {
    const weights = variances.map((v) => 1 / (v + tau2));
    const total = weights.reduce((sum, w) => sum + w, 0);
    return {
      weights,
      total,
      mean: points.reduce((sum, { y }, i) => sum + weights[i]! * y, 0) / total,
    };
  };
  // The restricted likelihood can peak twice, so this climbs from both ends and keeps the higher one.
  const climb = (start: number) => {
    let tau2 = start;
    for (let i = 0; i < 20_000; i++) {
      const { weights, total, mean } = fit(tau2);
      const squares = weights.reduce((sum, w) => sum + w * w, 0);
      const step = points.reduce(
        (sum, { y }, n) => sum + weights[n]! ** 2 * ((y - mean) ** 2 - variances[n]!),
        0,
      );
      const next = Math.max(0, step / squares + 1 / total);
      if (Math.abs(next - tau2) <= 1e-12 * (1e-6 + next)) return next;
      tau2 = next;
    }
    return tau2;
  };
  const likelihood = (tau2: number) => {
    const { weights, total, mean } = fit(tau2);
    const terms = points.reduce(
      (sum, { y }, i) => sum + Math.log(weights[i]!) - weights[i]! * (y - mean) ** 2,
      0,
    );
    return (terms - Math.log(total)) / 2;
  };
  const middle = points.reduce((sum, { y }) => sum + y, 0) / k;
  const highest = points.reduce((sum, { y }) => sum + (y - middle) ** 2, 0) / (k - 1);
  const [low, high] = [climb(0), climb(highest)];
  const tau2 = likelihood(low) > likelihood(high) ? low : high;
  const { weights, total, mean: y } = fit(tau2);
  const spread =
    points.reduce((sum, point, i) => sum + weights[i]! * (point.y - y) ** 2, 0) / (k - 1);
  const se = Math.sqrt(Math.max(1, spread) / total);
  const t = tQuantile(k - 1);
  const fixed = fit(0);
  const typical =
    ((k - 1) * fixed.total) / (fixed.total ** 2 - fixed.weights.reduce((sum, w) => sum + w * w, 0));
  const reach = t * Math.sqrt(tau2 + se * se);
  return {
    y,
    se,
    low: y - t * se,
    high: y + t * se,
    tau2,
    /** Share of the variation that is not chance, in percent. */
    i2: (100 * tau2) / (tau2 + typical),
    /** Where the true effect of a new, similar study is expected. */
    prediction: { low: y - reach, high: y + reach },
    /** In percent. */
    weights: weights.map((w) => (100 * w) / total),
  };
}
export type Pooled = NonNullable<ReturnType<typeof pool>>;
