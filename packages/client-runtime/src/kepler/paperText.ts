export type Paper = {
  id: string;
  title: string;
  pages: readonly string[];
  index: ReadonlyMap<string, readonly number[]>;
};

function tokens(text: string) {
  return new Set(
    text
      .normalize("NFKC")
      .toLowerCase()
      .match(/[\p{L}\p{N}\p{M}]+/gu) ?? [],
  );
}

export function indexPaper(id: string, title: string, pages: readonly string[]): Paper {
  const index = new Map<string, number[]>();
  pages.forEach((text, n) => {
    for (const word of tokens(text)) {
      const posting = index.get(word);
      if (posting) posting.push(n);
      else index.set(word, [n]);
    }
  });
  return { id, title, pages, index };
}

/** Pages holding every word, or every page when there is nothing to look for. */
export function matchingPages(paper: Paper, query: string) {
  if (!query.trim()) return paper.pages.map((_, n) => n);
  const postings = Array.from(tokens(query), (word) => paper.index.get(word) ?? []).sort(
    (a, b) => a.length - b.length,
  );
  const rest = postings.slice(1).map((list) => new Set(list));
  return (postings[0] ?? []).filter((n) => rest.every((set) => set.has(n)));
}

/** JSON files of whole pages, each at most `limit` bytes. Null when one page alone is larger. */
export function packPages(pages: readonly string[], limit: number): string[] | null {
  const encoder = new TextEncoder();
  const files: string[] = [];
  let open: string[] = [];
  let used = 0;
  const close = () => files.push("[\n" + open.join(",\n") + "\n]\n");
  for (const page of pages) {
    const line = JSON.stringify(page);
    // Its comma and line break, on top of the four bytes around a file's pages and the last break.
    const bytes = encoder.encode(line).length + 2;
    if (bytes + 5 > limit) return null;
    if (open.length && used + bytes + 5 > limit) {
      close();
      open = [];
      used = 0;
    }
    open.push(line);
    used += bytes;
  }
  if (open.length) close();
  return files;
}

/** The pages of every file in order, or null when a file is missing, damaged or incomplete. */
export function unpackPages(files: readonly (string | null)[], count: number): string[] | null {
  const pages: string[] = [];
  for (const file of files) {
    let part: unknown;
    try {
      part = JSON.parse(file ?? "");
    } catch {
      return null;
    }
    if (!Array.isArray(part) || !part.every((page) => typeof page === "string")) return null;
    pages.push(...part);
  }
  return pages.length === count ? pages : null;
}
