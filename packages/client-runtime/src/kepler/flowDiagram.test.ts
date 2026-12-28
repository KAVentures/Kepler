import { expect, it } from "vite-plus/test";
import { flowDiagram } from "./flowDiagram.ts";

const lines = (svg: string) => [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/gu)].map((m) => m[1]!);

it("keeps long and unsafe names whole, inside their boxes and harmless", () => {
  const reason = 'Wrong <script>alert("x")</script> & a population that differs from the protocol';
  const svg = flowDiagram([
    {
      title: "Screening",
      steps: [{ main: ["Screened (n = 2)"], side: [reason, "無".repeat(50)] }],
    },
  ]);
  expect(svg).not.toContain("<script");
  const texts = lines(svg);
  expect(texts.length).toBeGreaterThan(5);
  expect(texts.filter((line) => line.includes("無")).join("")).toBe("無".repeat(50));
  for (const line of texts) expect(line.replaceAll(/&\w+;/gu, "x").length).toBeLessThanOrEqual(42);
});
it("starts each step below the taller box of the one before", () => {
  const svg = flowDiagram([
    {
      title: "A",
      steps: [
        { main: ["one"], side: ["1", "2", "3", "4", "5", "6"] },
        { main: ["two"], side: ["x"] },
      ],
    },
  ]);
  const boxes = [...svg.matchAll(/<rect x="408" y="(\d+)" width="300" height="(\d+)"/gu)];
  expect(boxes).toHaveLength(2);
  expect(Number(boxes[1]![1])).toBeGreaterThan(Number(boxes[0]![1]) + Number(boxes[0]![2]));
});
