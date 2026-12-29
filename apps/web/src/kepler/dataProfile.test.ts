import { expect, it } from "vite-plus/test";
import { dataProfile } from "./dataProfile";

it("counts repeated records separately from repeated identifiers and keeps leading zeros", () => {
  const value = dataProfile("id,score,arm\n01,3,A\n1,,B\n01,NA,A\n01,3,A\n,4,B\n,.,A");
  expect(value).toMatchObject({
    count: 6,
    duplicates: 1,
    fields: [
      { name: "id", blank: 2, repeated: 3, examples: [1, 3, 4] },
      { kind: "mixed", markers: 2, blank: 1 },
      { kind: "text", markers: 0 },
    ],
  });
});
it("uses the shared preview dialect for Excel exports, quoted line breaks and commas", () => {
  expect(dataProfile('\ufeffID;note;age\r\n"01";"a,b\nline";20\r\n02;"a;b";18\r\n')).toMatchObject({
    count: 2,
    fields: [{ kind: "numeric" }, { kind: "text" }, { kind: "numeric" }],
  });
});
it.each([
  ["a,b", "empty"],
  ["a, a\n1,2", "headers"],
  ["a,\n1,2", "headers"],
  ["a,b\n1,2\n3", "width"],
  ['a,b\n1,"2', "partial"],
  ["id\n" + "1\n".repeat(50001), "partial"],
])("refuses partial or ambiguous data %#", (input, error) => {
  expect(dataProfile(input!)).toMatchObject({ error });
});
it("reports the first inconsistent data record excluding the header", () => {
  expect(dataProfile('id,note\n1,"a\nb"\n2')).toEqual({ error: "width", record: 2 });
});

it("keeps candidate missing codes distinct from blank cells and never merges case variants", () => {
  expect(
    dataProfile("id,value\nABC,NA\n ABC ,n/a\nabc,NULL\n,NaN\n,missing\n, . \n,"),
  ).toMatchObject({
    count: 7,
    duplicates: 0,
    fields: [
      { blank: 4, repeated: 2, examples: [1, 2] },
      { blank: 1, markers: 6 },
    ],
  });
});

it("never profiles a preview clipped at the column limit", () => {
  const header = Array.from({ length: 513 }, (_, i) => String(i)).join(",");
  expect(dataProfile(header + "\n" + header)).toEqual({ error: "partial" });
});
