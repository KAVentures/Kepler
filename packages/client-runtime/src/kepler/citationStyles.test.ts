import { describe, expect, it } from "vite-plus/test";
import { type CitationStyle, type CitedWork, formatCitations } from "./citationStyles.ts";
import { proposedLook } from "./manuscriptChanges.ts";

const works = new Map<string, CitedWork>([
  [
    "S1",
    {
      title: "Contextualizing music to enhance music therapy.",
      authors: ["Grady, Jamie S.", "Meg Her", "Moreno G", "Van Perez, Cynthia", "Yelinek J"],
      date: "2019-03-01",
      journal: "Psychology of Popular Media Culture",
      volume: "8",
      issue: "3",
      pages: "207-217",
      doi: "https://doi.org/10.1037/ppm0000185",
    },
  ],
  [
    "S2",
    {
      title: "Napping and recall",
      authors: ["Lahl O", "Pietrowsky R"],
      date: "2008",
      journal: "J Sleep Res",
      volume: "17",
      pages: "3--10",
    },
  ],
  ["S3", { title: "Deep learning", authors: [], date: "" }],
]);
const format = (style: CitationStyle, groups = [["S2"], ["S1", "S2"]]) => {
  const { groups: cited, references } = formatCitations(style, groups, works);
  return [
    ...cited.map(({ text }) => text),
    ...references.map(({ text }) =>
      text
        .map((part) =>
          part.italic ? `*${part.text}*` : part.bold ? `**${part.text}**` : part.text,
        )
        .join(""),
    ),
  ];
};

describe("citation styles", () => {
  it.each<[CitationStyle, string[]]>([
    [
      "apa",
      [
        "(Lahl & Pietrowsky, 2008)",
        "(Grady et al., 2019; Lahl & Pietrowsky, 2008)",
        "Grady, J. S., Her, M., Moreno, G., Van Perez, C., & Yelinek, J. (2019). Contextualizing music to enhance music therapy. *Psychology of Popular Media Culture*, *8*(3), 207–217. https://doi.org/10.1037/ppm0000185",
        "Lahl, O., & Pietrowsky, R. (2008). Napping and recall. *J Sleep Res*, *17*, 3–10.",
      ],
    ],
    [
      "vancouver",
      [
        "(1)",
        "(1,2)",
        "1. Lahl O, Pietrowsky R. Napping and recall. J Sleep Res. 2008;17:3–10.",
        "2. Grady JS, Her M, Moreno G, Van Perez C, Yelinek J. Contextualizing music to enhance music therapy. Psychology of Popular Media Culture. 2019;8(3):207–217. doi:10.1037/ppm0000185",
      ],
    ],
    [
      "nature",
      [
        "1",
        "1,2",
        "1. Lahl, O. & Pietrowsky, R. Napping and recall. *J Sleep Res* **17**, 3–10 (2008).",
        "2. Grady, J. S., Her, M., Moreno, G., Van Perez, C. & Yelinek, J. Contextualizing music to enhance music therapy. *Psychology of Popular Media Culture* **8**, 207–217 (2019).",
      ],
    ],
    [
      "ieee",
      [
        "[1]",
        "[1], [2]",
        "[1] O. Lahl and R. Pietrowsky, “Napping and recall,” *J Sleep Res*, vol. 17, pp. 3–10, 2008.",
        "[2] J. S. Grady, M. Her, G. Moreno, C. Van Perez, and J. Yelinek, “Contextualizing music to enhance music therapy,” *Psychology of Popular Media Culture*, vol. 8, no. 3, pp. 207–217, 2019, doi: 10.1037/ppm0000185.",
      ],
    ],
    [
      "mla",
      [
        "(Lahl and Pietrowsky)",
        "(Grady et al.; Lahl and Pietrowsky)",
        "Grady, Jamie S., et al. “Contextualizing music to enhance music therapy.” *Psychology of Popular Media Culture*, vol. 8, no. 3, 2019, pp. 207–217, https://doi.org/10.1037/ppm0000185.",
        "Lahl, O, and R Pietrowsky. “Napping and recall.” *J Sleep Res*, vol. 17, 2008, pp. 3–10.",
      ],
    ],
  ])("writes %s", (style, expected) => {
    expect(format(style)).toEqual(expected);
  });

  it("tells works by the same authors in one year apart and copes with missing details", () => {
    const twice = new Map([
      ["S1", works.get("S2")!],
      ["S2", { ...works.get("S2")!, title: "Afternoon naps" }],
    ]);
    expect(formatCitations("harvard", [["S1"], ["S2"]], twice).groups.map((g) => g.text)).toEqual([
      "(Lahl and Pietrowsky, 2008b)",
      "(Lahl and Pietrowsky, 2008a)",
    ]);
    expect(format("apa", [["S3", "S9"]])).toEqual([
      "(“Deep learning”, n.d.)",
      "Deep learning. (n.d.).",
    ]);
  });

  it("writes names from records in capitals as ordinary names", () => {
    const cited = (author: string) =>
      formatCitations(
        "apa",
        [["S1"]],
        new Map([["S1", { ...works.get("S2")!, authors: [author] }]]),
      )
        .references[0]!.text.map(({ text }) => text)
        .join("")
        .split(" (")[0];
    expect(
      ["LAHL, OLAF", "OLAF LAHL", "LAHL O", "VAN DER BERG, J. A.", "O'NEIL-MCKAY, ANN"].map(cited),
    ).toEqual(["Lahl, O.", "Lahl, O.", "Lahl, O.", "van der Berg, J. A.", "O'Neil-Mckay, A."]);
    // Initials, short names and organisations are capitals for a reason.
    expect(["Smith JA", "LI, Wei", "WHO", "MCDONALD, IAN"].map(cited)).toEqual([
      "Smith, J. A.",
      "LI, W.",
      "WHO.",
      "McDonald, I.",
    ]);
  });

  it("applies a style that an AI described", () => {
    const look = (style: unknown) =>
      proposedLook("```json manuscript look\n" + JSON.stringify({ citations: style }) + "\n```");
    const authors = { given: "J.A.", between: ", ", last: ", and ", most: 3, shown: 1 };
    const cell = {
      name: "Cell",
      cite: { open: "(", close: ")", item: "{names}, {year}", between: "; " },
      reference:
        "{authors}[ ({year})]. {title}.[ *{journal}*][ **{volume}**][({issue})][, {pages}].",
      authors: { ...authors, junk: 1 },
    };
    const run = (style: unknown, groups: string[][]) => {
      const own = look(style)?.citations as CitationStyle;
      return format(own, groups);
    };
    expect(run(cell, [["S1", "S2"], ["S3"]])).toEqual([
      "(Grady et al., 2019; Lahl and Pietrowsky, 2008)",
      "(“Deep learning”, n.d.)",
      "Deep learning.",
      "Grady, J.S. et al. (2019). Contextualizing music to enhance music therapy. *Psychology of Popular Media Culture* **8**(3), 207–217.",
      "Lahl, O., and Pietrowsky, R. (2008). Napping and recall. *J Sleep Res* **17**, 3–10.",
    ]);
    const numbers = {
      ...cell,
      cite: { open: "[", close: "]", item: "{number}", between: ", " },
      label: "[{number}] ",
      order: "name",
    };
    // The alphabet decides the numbers: Deep learning, Grady, Lahl.
    expect(run(numbers, [["S2"], ["S1", "S2", "S3"]]).slice(0, 3)).toEqual([
      "[3]",
      "[1–3]",
      "[1] Deep learning.",
    ]);
    expect(look({ ...cell, reference: "{authors}" })).toBeNull();
  });
});
