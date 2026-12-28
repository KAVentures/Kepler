import { expect, it } from "vite-plus/test";
import { forestPlot, formatEffect } from "./forestPlot.ts";
import { pool, readEffect, tQuantile } from "./pooling.ts";

// The 13 BCG vaccine trials (log risk ratios) from the R package metafor 4.4.0, dataset dat.bcg.
const bcg = [
  [-0.889311334, 0.570600355],
  [-1.585388657, 0.441113502],
  [-1.348073148, 0.64449047],
  [-1.44155119, 0.14145682],
  [-0.217547322, 0.226296646],
  [-0.786115586, 0.083100051],
  [-1.620898224, 0.47224702],
  [0.011952334, 0.062941078],
  [-0.469417649, 0.237558857],
  [-1.371344803, 0.270231],
  [-0.339358828, 0.111410116],
  [0.445913401, 0.729729981],
  [-0.017313948, 0.267216503],
].map(([y, se]) => ({ y: y!, se: se! }));

it("gives metafor's answer for the BCG trials", () => {
  // rma(yi, vi, method = "REML", test = "adhoc") and predict()
  const result = pool(bcg)!;
  expect(result.y).toBeCloseTo(-0.7145323, 6);
  expect(result.se).toBeCloseTo(0.1807917, 6);
  expect(result.low).toBeCloseTo(-1.1084437, 6);
  expect(result.high).toBeCloseTo(-0.320621, 6);
  expect(result.tau2).toBeCloseTo(0.3132433, 6);
  expect(result.i2).toBeCloseTo(92.2213845, 4);
  expect(result.prediction.low).toBeCloseTo(-1.9960168, 6);
  expect(result.prediction.high).toBeCloseTo(0.5669521, 6);
  expect(result.weights[0]).toBeCloseTo(5.05948, 4);
  expect(formatEffect(result, "ratio")).toBe("0.49 [0.33, 0.73]");
});
it("needs two papers, uses the exact t distribution and never narrows a consistent result", () => {
  expect(pool(bcg.slice(0, 1))).toBeNull();
  // qt(0.975, c(1, 2, 12, 29)) in R
  [12.706204736, 4.30265273, 2.17881283, 2.045229642].forEach((t, i) =>
    expect(tQuantile([1, 2, 12, 29][i]!)).toBeCloseTo(t, 8),
  );
  const same = pool([1, 1, 1, 1].map((y) => ({ y, se: 0.2 })))!;
  expect(same).toMatchObject({ y: 1, tau2: 0, i2: 0 });
  expect(same.se).toBeCloseTo(0.1, 10);
});
it("reads what a paper prints and refuses what it cannot be sure of", () => {
  const read = (estimate: string, low: string, high: string, measure: "ratio" | "difference") =>
    readEffect({ estimate, low, high }, measure);
  expect(read("0.80", "0.64", "1.00", "ratio")).toMatchObject({ problem: null, uneven: false });
  expect(read("0.8", "0.64", "1.9", "ratio")).toMatchObject({ problem: null, uneven: true });
  expect(read("\u22121.5", "\u22122", "-1", "difference")).toMatchObject({ point: { y: -1.5 } });
  expect(read("0,8", "0,6", "1,0", "ratio").problem).toBe("number");
  expect(read("0.8", "", "1", "ratio").problem).toBe("number");
  expect(read("2", "0.6", "1", "ratio").problem).toBe("order");
  expect(read("0.8", "-0.6", "1", "ratio").problem).toBe("ratio");
  expect(readEffect(undefined, "ratio").problem).toBe("empty");
});
it("escapes paper titles in the plot", () => {
  const studies = bcg.map(({ y, se }) => ({ label: "<img src=x>", y, low: y - se, high: y + se }));
  const names = { study: "a", effect: "b", weight: "c", combined: "d", prediction: "e" };
  const svg = forestPlot({ studies, pooled: pool(bcg)!, measure: "ratio", names });
  expect(svg).not.toContain("<img");
  expect(svg).not.toContain("NaN");
});
