import type { CitedWork } from "@t3tools/client-runtime/research-room";
import JSZip from "jszip";
import { describe, expect, it } from "vite-plus/test";
import { markOf } from "./Suggestions";
import { wordFromMarkdown } from "./wordFile";
import { WordPages } from "./wordPages";

const claude = { author: "Claude", at: "2026-01-02T03:04:05Z" };
const document = async (file: Uint8Array) =>
  (await (await JSZip.loadAsync(file)).file("word/document.xml")!.async("string"))!;
const again = async (pages: WordPages) => {
  const file = await pages.save();
  return { file, xml: await document(file), pages: await WordPages.open(file) };
};
const text = `# Naps and recall

We *enrolled* 40 adults [S1]. The effect was **large** [S2][S1].

- Morning
- Evening

| **Group** | **n** |
| --- | --- |
| Nap | 20 |
| Rest | 20 |

## References`;
const works = new Map<string, CitedWork>([
  ["S1", { title: "Sleep and memory", authors: ["Lahl, Olaf"], date: "2008", journal: "Sleep" }],
  ["S2", { title: "Short naps", authors: ["Mednick, Sara", "Nakayama, Ken"], date: "2003" }],
]);

describe("Word pages", () => {
  it("reads a manuscript back as it was written", async () => {
    const pages = await WordPages.open(await wordFromMarkdown(text));
    expect(await pages.text()).toBe(text);
    expect(await pages.write(text)).toBe(false);
  });

  it("keeps figures, equations and merged cells of a real paper when its text changes", async () => {
    const table = `<table>
<tr><td><p><strong>Group</strong></p></td><td><p><strong>p</strong></p></td></tr>
<tr><td><p>Nap</p></td><td rowspan="2"><p>0.20</p></td></tr>
<tr><td><p>Rest</p></td></tr>
</table>`;
    const paper = `First.\n\n${table}\n\nLast.`;
    const source = await JSZip.loadAsync(await wordFromMarkdown(paper), { base64: true });
    const xml = await source.file("word/document.xml")!.async("string");
    const picture = `<w:p><w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><wp:extent cx="9525" cy="9525"/><wp:docPr id="7" name="Figure"/></wp:inline></w:drawing></w:r></w:p>`;
    const equation = `<w:p><w:r><w:t xml:space="preserve">Here </w:t></w:r><m:oMath xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"><m:r><m:t>E=mc</m:t></m:r></m:oMath><w:r><w:br w:type="page"/><w:t>follows.</w:t></w:r></w:p>`;
    source.file("word/document.xml", xml.replace("<w:tbl>", picture + equation + "<w:tbl>"));
    const pages = await WordPages.open(await source.generateAsync({ type: "uint8array" }));
    const before = await pages.text();
    expect(before).toContain(table);
    expect(await pages.write(before)).toBe(false);
    await pages.write(before.replace("0.20", "0.03").replace("First.", "First and best."));
    const after = await again(pages);
    expect(await after.pages.text()).toBe(
      before.replace("0.20", "0.03").replace("First.", "First and best."),
    );
    for (const part of ["<w:drawing>", "<m:oMath", '<w:vMerge w:val="restart"/>'])
      expect(after.xml).toContain(part);
  });

  it("changes only the words that differ and keeps hand formatting", async () => {
    const source = await JSZip.loadAsync(await wordFromMarkdown(text), { base64: true });
    const xml = await source.file("word/document.xml")!.async("string");
    source.file(
      "word/document.xml",
      xml.replace(
        '<w:r><w:t xml:space="preserve"> 40 adults',
        '<w:commentRangeStart w:id="9"/><w:r><w:rPr><w:color w:val="FF0000"/></w:rPr><w:t xml:space="preserve"> 40 adults',
      ),
    );
    const pages = await WordPages.open(await source.generateAsync({ type: "uint8array" }));
    const next = text
      .replace("40 adults", "42 adults")
      .replace("| Rest | 20 |", "| Rest | 22 |")
      .replace("- Evening", "- Evening\n- Night")
      .replace("## References", "New *closing* words.\n\n## References");
    expect(await pages.write(next)).toBe(true);
    const saved = await again(pages);
    expect(await saved.pages.text()).toBe(next);
    expect(saved.xml).toContain('w:val="FF0000"');
    expect(saved.xml).toContain("commentRangeStart");
    expect(saved.xml).not.toContain("<w:ins ");
  });

  it("proposes changes that count only once someone accepts them", async () => {
    const pages = await WordPages.open(await wordFromMarkdown(text));
    const next = text
      .replace("40 adults", "42 adults")
      .replace("- Morning\n", "")
      .replace("## References", "New closing words.\n\n## References");
    expect(await pages.write(next, claude)).toBe(true);
    const { file, pages: saved, xml } = await again(pages);
    expect(await saved.text()).toBe(text);
    expect(xml).toMatch(/<w:del [^>]*w:author="Claude"[^>]*>.{0,60}<w:delText[^>]*>40</u);
    expect(xml).toMatch(/<w:ins [^>]*w:author="Claude"[^>]*>.{0,60}<w:t[^>]*>42</u);
    const { exportDocxMarkdown } = await import("@betteroffice/docx");
    const { markdown } = await exportDocxMarkdown(file, {
      revisionView: "accepted",
      stories: ["body"],
    });
    expect(markdown).toContain("42 adults");
    expect(markdown).toContain("New closing words.");
    expect(markdown).not.toContain("Morning");
  });
  it.each([true, false])(
    "settles one suggestion and leaves the others (kept: %s)",
    async (keep) => {
      const pages = await WordPages.open(await wordFromMarkdown(text));
      const next = text
        .replace("40 adults", "42 adults")
        .replace("- Morning\n", "")
        .replace("| Rest | 20 |", "| Rest | 21 |")
        .replace(
          "## References",
          "| **Age** |\n| --- |\n| 30 |\n\nNew closing words.\n\n## References",
        );
      await pages.write(next, claude);
      const other = { author: "Codex", at: "2026-01-02T03:04:06Z" };
      await pages.write(text.replace("# Naps", "# Short naps"), other);
      expect(pages.settle(markOf({ author: "Claude", date: claude.at }), keep)).toBe(true);
      expect(pages.settle(markOf({ author: "Claude", date: claude.at }), keep)).toBe(false);
      const { pages: saved, xml } = await again(pages);
      expect(await saved.text()).toBe(keep ? next : text);
      expect(xml).not.toContain('w:author="Claude"');
      expect(xml).toContain('w:author="Codex"');
    },
  );

  it("formats citations, changes their style and still reads them as sources", async () => {
    const pages = await WordPages.open(await wordFromMarkdown(text));
    pages.cite("apa", works);
    const apa = await again(pages);
    expect(apa.xml).toContain("(Lahl, 2008)");
    expect(apa.xml).toContain("(Lahl, 2008; Mednick &amp; Nakayama, 2003)");
    expect(apa.xml).toContain("Sleep and memory. ");
    expect(await apa.pages.text()).toBe(text);
    apa.pages.cite("nature", works);
    const nature = await again(apa.pages);
    expect(nature.xml).not.toContain("(Lahl, 2008)");
    expect(nature.xml).toMatch(/superscript"\/><\/w:rPr><w:t[^>]*>1,2</u);
    expect(nature.xml.match(/KeplerReference/gu)).toHaveLength(2);
    nature.pages.cite("vancouver", works);
    const vancouver = await again(nature.pages);
    expect(await vancouver.pages.text()).toBe(text);
    // An AI that rewrites the sentence sees and returns source numbers.
    expect(await vancouver.pages.write(text.replace("[S2][S1]", "[S2]"))).toBe(true);
    expect(await vancouver.pages.text()).toBe(text.replace("[S2][S1]", "[S2]"));
  });

  it("adds a figure and a citation as suggestions, in the order they were made", async () => {
    const canvas = new OffscreenCanvas(40, 20);
    canvas.getContext("2d")!.fillRect(0, 0, 40, 20);
    const bytes = new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer());
    const pictures = new Map([
      ["figures/a.png", { bytes, kind: "png" as const, width: 40, height: 20 }],
    ]);
    const pages = await WordPages.open(await wordFromMarkdown("Naps help.\n\nEnd."));
    const figure = 'Naps help.\n\n![A "b" & c](figures/a.png)\n\nFigure 1. Naps.\n\nEnd.';
    expect(await pages.write(figure, claude, pictures)).toBe(true);
    expect(await pages.write("Naps help.\n\nThey are short [S2].\n\nEnd.", claude)).toBe(true);
    pages.cite("apa", works);
    const { file, xml, pages: saved } = await again(pages);
    expect(await saved.text()).toBe("Naps help.\n\nEnd.\n\n## References");
    const order = ["<w:drawing>", "Figure 1. Naps.", "(Mednick &amp; Nakayama, 2003)", "End."];
    const places = order.map((part) => xml.indexOf(part));
    expect(places).toEqual(places.toSorted((a, b) => a - b));
    expect(places[0]).toBeGreaterThan(0);
    expect(xml).toContain("Short naps");
    const zip = await JSZip.loadAsync(file);
    expect(await zip.file("word/media/kepler1.png")!.async("uint8array")).toEqual(bytes);
    // The Word engine reads the picture where a reader would see it.
    const { exportDocxMarkdown } = await import("@betteroffice/docx");
    const { markdown } = await exportDocxMarkdown(file, {
      revisionView: "accepted",
      stories: ["body"],
    });
    expect(markdown).toMatch(/!\[/u);
  });

  it("sets the look of the whole document", async () => {
    const pages = await WordPages.open(await wordFromMarkdown(text));
    pages.arrange({
      font: "Arial",
      size: 10,
      lineSpacing: 1,
      paragraphGap: 6,
      margin: 2,
      columns: 2,
      justified: true,
      paper: "a4",
    });
    const { file, xml, pages: saved } = await again(pages);
    expect(xml).toMatch(/<w:cols [^>]*w:num="2"/u);
    const styles = await (await JSZip.loadAsync(file)).file("word/styles.xml")!.async("string");
    expect(styles).toContain('w:ascii="Arial"');
    expect(styles).toContain('<w:sz w:val="20"/>');
    expect(await saved.text()).toBe(text);
  });
});
