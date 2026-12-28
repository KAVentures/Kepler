export interface ManuscriptChange {
  /** Whole lines as they are now. Empty when the text belongs at the end. */
  readonly before: string;
  readonly after: string;
}

// The app hides everything from here on, so sent messages are recognized by these exact words.
const CONTEXT = `

My manuscript is open beside this chat.
- Its text is the "body" field in Kepler/data/draft.json. If that file is missing, the manuscript is empty. Read it when my message is about the manuscript.
- Never edit files in the Kepler folder. I decide on every change myself.
- When you propose wording, add one fenced code block for each change and open it with \`\`\`diff manuscript. Start each line to remove with "-" and each line to add with "+". A paragraph is one line. Copy the lines you remove whole and exactly. To add text at the end, use only "+" lines.
- Explain each change briefly outside the block.
- Keep citation markers such as [S1] as they are and never invent a reference.`;

export const withManuscript = (text: string) => withoutManuscript(text) + CONTEXT;

export const withoutManuscript = (text: string) =>
  text.endsWith(CONTEXT) ? text.slice(0, -CONTEXT.length) : text;

const blocks = /^(`{3,})diff manuscript[^\n]*\n([\s\S]*?)\n?^\1[^\S\n]*$/gmu;

/** The changes a reply proposes. A block that is still being written is not read yet. */
export function proposedChanges(answer: string): ManuscriptChange[] {
  return [...answer.replaceAll("\r\n", "\n").matchAll(blocks)].flatMap(([, , block = ""]) => {
    const before: string[] = [];
    const after: string[] = [];
    for (const line of block.split("\n")) {
      if (/^(@@|--- |\+\+\+ )/u.test(line)) continue;
      const text = /^[-+ ]/u.test(line) ? line.slice(1) : line;
      if (!line.startsWith("+")) before.push(text);
      if (!line.startsWith("-")) after.push(text);
    }
    const change = { before: before.join("\n").trim(), after: after.join("\n").trim() };
    return change.before === change.after ? [] : [change];
  });
}

/** A reply as text for the manuscript, without the changes it proposes elsewhere. */
export const withoutChanges = (answer: string) =>
  answer.replaceAll("\r\n", "\n").replace(blocks, "").trim();

/** The manuscript with one change made, or null when its place cannot be told for certain. */
export function applyChange(body: string, { before, after }: ManuscriptChange): string | null {
  if (!before) {
    // LaTeX ignores everything after its closing line.
    const end = body.lastIndexOf("\\end{document}");
    const text = end < 0 ? body : body.slice(0, end);
    const added = [text.trimEnd(), after].filter(Boolean).join("\n\n");
    return end < 0 ? added : added + "\n\n" + body.slice(end);
  }
  const start = body.indexOf(before);
  if (start < 0 || body.includes(before, start + 1)) return null;
  return body.slice(0, start) + after + body.slice(start + before.length);
}
