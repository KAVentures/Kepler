import { expect, it } from "vite-plus/test";
import {
  abstractNumbers,
  compareNumbers,
  resultState,
  rPackages,
  scriptPackages,
} from "./scriptRuns.ts";

it("finds the packages a script loads", () => {
  expect(
    scriptPackages(
      "Python",
      "import numpy as np, pandas as pd\nfrom scipy.stats import norm\n# import secret\nimport os.path",
    ),
  ).toEqual(["numpy", "pandas", "scipy", "os"]);
  expect(
    scriptPackages(
      "R",
      'suppressMessages(library("dplyr"))\n# library(no)\nrequire(lme4); nlme::lme(y ~ x)',
    ),
  ).toEqual(["dplyr", "lme4", "nlme"]);
});

it("adds what R packages need and names the unavailable ones", () => {
  const index =
    "Package: metafor\nVersion: 5.2-1\nDepends: R (>= 4.0.0), methods, Matrix\nImports: stats, nlme,\n        digest\n\nPackage: Matrix\nVersion: 1.7-6\nDepends: R (>= 4.4)\nImports: lattice\n\nPackage: lattice\nVersion: 0.22\n\nPackage: nlme\nVersion: 3.1\nImports: lattice\n";
  expect(rPackages(index, ["metafor", "stats", "nothere"])).toEqual({
    packages: [
      { name: "metafor", version: "5.2-1" },
      { name: "Matrix", version: "1.7-6" },
      { name: "lattice", version: "0.22" },
      { name: "nlme", version: "3.1" },
    ],
    missing: ["digest", "nothere"],
  });
});

it("compares stated results with printed ones at the stated precision", () => {
  const output = "t = -1.8353, df = 3.7409, p-value = 0.1453\n[1] 0.2467 1204 1.2e-05";
  const text =
    "In 2021 we tested 3 groups [S12]. The rate was 24.7% (n = 1,204). Scores fell by 1.84 (95% CI -6.81-1.48), p = 0.15, p < 0.001.\nThe ratio was 0.31.";
  const result = compareNumbers(text, output);
  expect(result.missing).toEqual([
    { text: "-6.81", sentence: expect.stringContaining("Scores fell") },
    { text: "1.48", sentence: expect.any(String) },
    { text: "0.31", sentence: "The ratio was 0.31." },
  ]);
  expect(result.total).toBe(7);
});

it("reopens a checked result when its sentence, its numbers or its data change", () => {
  const text = "We ran it. The ratio was 0.31 and 0.99 before.";
  const run = (output: string, data: string, error: string | null = null) => ({
    main: "a.R",
    output,
    error,
    files: [
      { name: "a.R", sha256: "1" },
      { name: "d.csv", sha256: data },
    ],
  });
  const first = run("0.3071", "2");
  const [printed] = compareNumbers(text, first.output).printed;
  expect(printed).toEqual({
    sentence: "The ratio was 0.31 and 0.99 before.",
    numbers: ["0.31"],
  });
  const check = {
    claim: printed!.sentence,
    numbers: printed!.numbers,
    main: "a.R",
    files: first.files,
    at: "",
  };
  const state = (body: string, ...runs: ReturnType<typeof run>[]) => resultState(check, body, runs);
  expect(state(text, first)).toEqual({ kind: "current" });
  expect(state(text)).toEqual({ kind: "current" });
  expect(state("New start. " + text, run("", "9", "failed"), first)).toEqual({ kind: "current" });
  expect(state(text.replace("0.31", "0.32"), first)).toEqual({ kind: "edited" });
  expect(state(text, run("0.4", "3"), first)).toEqual({ kind: "different", numbers: ["0.31"] });
  expect(state(text, run("0.31", "3"), first)).toEqual({ kind: "data", files: ["d.csv"] });
});

it("finds abstract numbers that the paper itself does not state", () => {
  const rest =
    "# Introduction\nText.\n# Results\nThe ratio was 0.487 in 1,204 people (24.70%).\n# References\nA 2020;0.77.";
  const texts = (body: string) => abstractNumbers(body)?.map(({ text }) => text);
  const abstract = "The ratio was 0.49 (n = 1204), 24.7%, or 0.77.";
  expect(texts(`# Abstract\n${abstract}\n${rest}`)).toEqual(["0.77"]);
  expect(texts(`## Abstract\n### Results\n${abstract}\n${rest}`)).toEqual(["0.77"]);
  expect(texts(`**Abstract**\n${abstract}\n\n**Introduction**\nIt was 0.487.`)).toEqual([
    "1204",
    "24.7%",
    "0.77",
  ]);
  expect(
    texts(
      `\\documentclass{article}\\begin{document}\\begin{abstract}It was 0.51.\\end{abstract}\\section{Results}It was 0.49.\\end{document}`,
    ),
  ).toEqual(["0.51"]);
  expect(abstractNumbers(rest)).toBeNull();
  expect(abstractNumbers(`# Abstract\n${abstract}`)).toBeNull();
});
