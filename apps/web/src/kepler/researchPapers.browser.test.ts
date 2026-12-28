import { samplePdf } from "../../test/kepler/samplePdf";
import { it, expect } from "vite-plus/test";
import { publications, readPaper } from "./researchPapers";

it("reads the text of every PDF page", async () => {
  expect(await readPaper(samplePdf())).toEqual(["First result", "Second result 42"]);
});
it("handles both catalog formats and keeps markup out of quoted evidence", () => {
  const [a] = publications({
    message: {
      items: [
        {
          title: ["Title"],
          author: [{ family: "Author" }],
          published: { "date-parts": [[2025]] },
          DOI: "10.1234/abc",
          abstract: "<jats:p>Methods</jats:p>",
        },
      ],
    },
  });
  expect(a).toMatchObject({
    title: "Title · Author · 2025 · https://doi.org/10.1234/abc",
    text: "Methods",
    url: "https://doi.org/10.1234/abc",
    record: { authors: ["Author"], date: "2025", doi: "10.1234/abc" },
  });
  const [b] = publications({
    resultList: { result: [{ id: "123", source: "MED", title: "Study", abstractText: "Text" }] },
  });
  expect(b?.url).toBe("https://europepmc.org/article/MED/123");
  expect(
    publications({ message: { items: [{ title: ["No abstract"], DOI: "javascript:foo" }] } })[0]
      ?.url,
  ).toBe("");
  expect(() => publications({ error: "offline" })).toThrow();
});
