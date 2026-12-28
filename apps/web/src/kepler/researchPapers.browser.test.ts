import { samplePdf } from "../../test/kepler/samplePdf";
import { it, expect } from "vite-plus/test";
import { matchingPages, paperStore, readPaper, publications } from "./researchPapers";

it("indexes all PDF pages, persists per project and removes only the chosen paper", async () => {
  const paper = await readPaper("project-a", samplePdf());
  expect(paper.pages).toEqual(["First result", "Second result 42"]);
  await paperStore(paper.scope, paper);
  try {
    const stored = (await paperStore(paper.scope)).find((p) => p.id === paper.id)!;
    expect(matchingPages(stored, "RESULT")).toEqual([0, 1]);
    expect(matchingPages(stored, "second result 42")).toEqual([1]);
    expect(matchingPages(stored, "first second")).toEqual([]);
    expect(await paperStore("project-b")).toEqual([]);
    await paperStore("project-b", paper.id);
    expect((await paperStore(paper.scope)).length).toBe(1);
  } finally {
    await paperStore(paper.scope, paper.id);
  }
  expect(await paperStore(paper.scope)).toEqual([]);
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
  expect(a).toEqual({
    title: "Title · Author · 2025 · https://doi.org/10.1234/abc",
    text: "Methods",
    url: "https://doi.org/10.1234/abc",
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
