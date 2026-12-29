import {
  applyChange,
  type CitationStyle,
  type OwnCitations,
  figuresIn,
  isLatex,
  type ManuscriptChange,
  type ManuscriptLook,
  sourceId,
} from "@t3tools/client-runtime/research-room";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { DocxEditorRef } from "@betteroffice/docx-react";
import { base64Bytes } from "../lib/base64";
import {
  mainPath,
  type OpenManuscript,
  openManuscript,
  savePages,
  styleOf,
  worksOf,
} from "./manuscriptFile";
import { readWordFile } from "./largeFiles";
import type { Draft, StudioSource } from "./manuscriptWorkflow";
import { draftFile, type Version } from "./studyData";
import { groupSuggestions, markOf, type Suggestion } from "./Suggestions";
import { studyFile, type StudyFolder } from "./studyFiles";
import { keepDraft, keepPages, readVersion } from "./versions";
import { WordPages } from "./wordPages";
import { fitWordFile, picturesOf } from "./wordPictures";

/** While someone writes, a copy of how it was before is kept this often. */
const copyEvery = 15 * 60_000;

export type PagesState = {
  readonly status: "loading" | "ready" | "unreadable";
  /** What the editor opens. A new object only when Kepler itself changed the file. */
  readonly file: { bytes: Uint8Array; reveal?: string | undefined } | null;
  readonly saving: boolean;
  readonly problem: "changed" | "large" | "failed" | null;
  /** The file held edits made in Word, which are on the pages now. */
  readonly outside: boolean;
};

/**
 * The open Word file of one study. The editor owns it while someone types. Everything Kepler
 * changes goes through `change`, which takes the newest pages, edits them and opens the result.
 */
export class ManuscriptSession {
  private state: PagesState = {
    status: "loading",
    file: null,
    saving: false,
    problem: null,
    outside: false,
  };
  private readonly listeners = new Set<() => void>();
  private open: OpenManuscript | null = null;
  private editor: DocxEditorRef | null = null;
  private edits = 0;
  private savedEdits = 0;
  private copied = 0;
  private suggested = 0;
  private onTheWay: Promise<unknown> = Promise.resolve();
  private queue: Promise<unknown> = Promise.resolve();
  private stopWatching: (() => void) | undefined;

  constructor(private readonly study: EnvironmentProject) {}

  readonly getSnapshot = () => this.state;
  readonly subscribe = (listener: () => void) => {
    if (!this.listeners.size) {
      this.stopWatching = studyFile(this.study, draftFile).subscribe(this.follow);
      void this.load();
    }
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size) return;
      this.stopWatching?.();
    };
  };
  private set(patch: Partial<PagesState>) {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener();
  }
  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const next = this.queue.then(task);
    this.queue = next.catch(() => undefined);
    return next;
  }

  private get draft() {
    return studyFile(this.study, draftFile).getSnapshot().value;
  }

  readonly load = () =>
    this.enqueue(async () => {
      const open = await openManuscript(this.study, (draft) =>
        keepDraft(this.study, draft, "Before Word edits"),
      ).catch(() => null);
      if (!open) return this.set({ status: "unreadable" });
      const same = this.open?.revision === open.revision && open.revision !== null;
      this.open = open;
      this.set({
        status: "ready",
        problem: null,
        outside: open.outside,
        ...(same && this.state.file ? {} : { file: { bytes: open.bytes } }),
      });
    });

  readonly attach = (editor: DocxEditorRef) => {
    this.editor = editor;
    return () => {
      if (this.editor === editor) this.editor = null;
    };
  };
  /** Saves the last words of an editor that is going away. The next one opens after this. */
  readonly finish = (editor: DocxEditorRef) =>
    this.enqueue(async () => {
      // Words typed just now are on their way to the document and count as edits only then.
      await editor.flushPendingInput().catch(() => undefined);
      const at = this.edits;
      const bytes = await editor.save().catch(() => null);
      if (!bytes || !this.open) return;
      const same = await WordPages.open(new Uint8Array(bytes)).then((pages) => pages.text());
      if (this.dirty() || same !== this.open.body)
        await this.store(new Uint8Array(bytes), undefined, at);
    });

  private timer: ReturnType<typeof setTimeout> | undefined;
  readonly edited = () => {
    this.edits++;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), 800);
  };
  private readonly dirty = () => this.edits !== this.savedEdits;

  /** Keeps the pages as they are on disk. The same pages are never kept twice. */
  private async keep(name = "") {
    if (!this.open?.revision || !this.open.body.trim()) return true;
    const draft = { ...this.draft, body: this.open.body };
    const kept = await keepPages(this.study, draft, name, this.open.bytes).catch(() => null);
    if (kept) this.copied = Date.now();
    return kept !== null;
  }

  private async store(bytes: Uint8Array, from: string | undefined, at: number) {
    if (!this.open) return false;
    this.set({ saving: true });
    if (Date.now() - this.copied > copyEvery) await this.keep();
    const saved = await savePages(this.study, bytes, this.open, from).catch(
      () => "failed" as const,
    );
    if (typeof saved === "string") {
      this.set({ saving: false, problem: saved });
      return false;
    }
    this.open = saved;
    this.savedEdits = at;
    this.set({ saving: false, problem: null, outside: false });
    return true;
  }

  /** Puts everything typed so far on disk, for steps that read the file. */
  readonly flush = () => {
    const at = this.edits;
    if (!this.editor || !this.dirty()) return this.enqueue(async () => !this.dirty());
    // Asked for at once, because the editor may be gone when this gets its turn.
    const reading = this.editor.save().catch(() => null);
    return this.enqueue(async () => {
      const bytes = await reading;
      if (at <= this.savedEdits) return true;
      return bytes ? this.store(new Uint8Array(bytes), undefined, at) : false;
    });
  };

  /** Edits the newest pages and shows them. Resolves false when nothing changed or it failed. */
  readonly change = (
    edit: (pages: WordPages, draft: Draft) => Promise<boolean | void>,
    { from, reveal }: { from?: string; reveal?: string } = {},
  ) =>
    this.enqueue(async () => {
      for (let tries = 0; tries < 4; tries++) {
        if (!this.open) return false;
        const at = this.edits;
        const live = this.dirty() ? await this.editor?.save().catch(() => null) : null;
        const pages = await WordPages.open(live ? new Uint8Array(live) : this.open.bytes);
        if ((await edit(pages, this.draft)) === false) return false;
        const bytes = await pages.save();
        // Words typed in the meantime are not in these pages yet.
        if (at !== this.edits) continue;
        if (!(await this.store(bytes, from, at))) return false;
        this.set({ file: { bytes, reveal } });
        return true;
      }
      return false;
    });

  /** Brings text that was added or restored elsewhere onto the pages. */
  private readonly follow = () => {
    void this.enqueue(async () => {
      const { body } = this.draft;
      if (!this.open || body === this.open.body || isLatex(body)) return;
      void this.change(
        async (pages, draft) => {
          if (draft.body !== body) return false;
          await pages.write(body, undefined, (await picturesOf([this.study], body)).pictures);
          pages.cite(styleOf(draft), await worksOf(this.study, draft));
          return true;
        },
        { from: body },
      );
    });
  };

  /** Puts other pages in place of these, which are kept as a version first. */
  private readonly replace = async (
    bytes: Uint8Array,
    name: string,
    patch: (draft: Draft) => Partial<Draft>,
  ) => {
    if (!(await this.flush())) return false;
    return this.enqueue(async () => {
      const file = this.open ? null : await readWordFile(this.study, mainPath);
      if (!this.open) {
        // A LaTeX manuscript has no pages, so its text is what there is to keep.
        const { draft } = this;
        if (!file || (draft.body.trim() && !(await keepDraft(this.study, draft, name))))
          return false;
        this.open = { bytes, revision: file.revision, body: draft.body, outside: false };
      } else if (!(await this.keep(name))) return false;
      const before = this.draft;
      const drafts = studyFile(this.study, draftFile);
      if (!(await drafts.save({ ...before, ...patch(before) }, true))) return false;
      if (!(await this.store(bytes, this.draft.body, this.edits))) return false;
      this.set({ status: "ready", file: { bytes } });
      return true;
    });
  };

  /** Opens a Word file with everything in it: pictures, tables, comments and tracked changes. */
  readonly openWord = async (picked: File) => {
    const { prepareOffice } = await import("../components/files/officeArchive");
    // Refuses damaged files and ones made to overload a computer.
    await prepareOffice(await picked.arrayBuffer(), "docx");
    const original = new Uint8Array(await picked.arrayBuffer());
    const bytes = await fitWordFile(original);
    if (!bytes) return "large" as const;
    const title = picked.name.replace(/\.\w+$/u, "");
    const done = await this.replace(bytes, "Before manuscript import", (draft) => ({
      title: draft.title.trim() && draft.body.trim() ? draft.title : title,
    }));
    return done ? (bytes === original ? "opened" : "smaller") : "failed";
  };

  /** The pages of an earlier version. Null when its file is gone or was not Word. */
  readonly version = async ({ file }: Version) => {
    if (!file.endsWith(".docx")) return null;
    const found = await readWordFile(this.study, file);
    return found?.revision && !found.truncated ? base64Bytes(found.contents) : null;
  };
  /** Makes an earlier version the current one. What is there now is kept as a version. */
  readonly goBackTo = async (version: Version) => {
    const [bytes, old] = await Promise.all([
      this.version(version),
      readVersion(this.study, version.number),
    ]);
    if (!bytes || !old) return false;
    return this.replace(bytes, "", (now) => ({
      title: old.title,
      citations: old.citations ?? "apa",
      sources: [
        ...now.sources,
        ...old.sources.filter(({ id }) => !now.sources.some((source) => source.id === id)),
      ],
    }));
  };

  readonly cite = (style?: CitationStyle | OwnCitations) =>
    this.change(async (pages, draft) => {
      const next = style ? { ...draft, citations: style } : draft;
      if (style) await studyFile(this.study, draftFile).save(next, true);
      pages.cite(styleOf(next), await worksOf(this.study, next));
      return true;
    });

  readonly arrange = (look: Partial<ManuscriptLook>) =>
    this.change(async (pages, draft) => {
      pages.arrange(look);
      const { citations } = look;
      if (!citations) return true;
      const next = {
        ...draft,
        citations,
        ...(typeof citations === "object" && { ownCitations: citations }),
      };
      await studyFile(this.study, draftFile).save(next, true);
      pages.cite(citations, await worksOf(this.study, next));
      return true;
    });

  /** Cites a source where the cursor is. False when the cursor is not in the text. */
  async insertCitation(source: StudioSource) {
    const editor = this.editor;
    const place = await editor?.readSelectionInfo().catch(() => null);
    if (!editor || !place?.paraId) return false;
    const drafts = studyFile(this.study, draftFile);
    const draft = this.draft;
    if (!draft.sources.some(({ id }) => id === source.id))
      await drafts.save({ ...draft, sources: [...draft.sources, source] }, true);
    const { paraId } = place;
    const read = await editor.readParagraphs({ view: "accepted" });
    if (!read.ok) return false;
    const paragraph = read.paragraphs.find((candidate) => candidate.paraId === paraId);
    if (!paragraph) return false;
    const offset = place.before.length + place.selectedText.length;
    const result = await editor.applyEdits({
      expectVersion: read.version,
      steps: [
        {
          op: "insertText",
          at: "end",
          text: "[" + sourceId(source, 0) + "]",
          target: {
            kind: "range",
            story: paragraph.story,
            view: "accepted",
            start: { paraId, offset },
            end: { paraId, offset },
          },
        },
      ],
    });
    if (!result.ok) return false;
    this.edited();
    return this.cite();
  }

  /** Adds a margin comment. Null when the words it is about are not in the text. */
  readonly comment = async (quote: string, text: string, author: string) => {
    const editor = this.editor;
    if (!editor) return null;
    // Emphasis is shown, not written, and a citation reads differently on the page.
    const words = quote
      .replaceAll(/[*_`]/gu, "")
      .split(/\s*\[S\d+[^\]]*\]\s*/u)
      .toSorted((a, b) => b.length - a.length)[0]!
      .trim();
    const [found] = words ? await editor.findParagraphs(words, { limit: 1 }) : [];
    if (!found) return null;
    const { paraId } = found;
    const id = await editor.insertComment({ paraId, text, author, search: words });
    if (id === null) return null;
    this.edited();
    return markOf({ author, comment: { text } });
  };

  readonly review = async () => {
    const { editor } = this;
    const found = await editor?.readReview().catch(() => null);
    if (!editor || !found) return [];
    const items = groupSuggestions(found.revisions, found.comments);
    if (!found.revisions.length) return items;
    const read = await editor.readParagraphs({ view: "accepted" }).catch(() => null);
    if (!read?.ok) return items;
    const at = new Map(read.paragraphs.map(({ paraId }, i) => [paraId, i]));
    return items.map((item) => {
      const touched = new Set<number>();
      for (const { id, sites } of found.revisions)
        for (const { range } of item.ids.includes(id) ? sites : []) {
          const from = at.get(range.start.paraId) ?? at.get(range.end.paraId);
          const to = at.get(range.end.paraId) ?? from;
          if (from === undefined || to === undefined) continue;
          for (let i = from; i <= to; i++) touched.add(i);
        }
      const text = [...touched].map((i) => read.paragraphs[i]!.text).join("\n");
      return { ...item, text };
    });
  };
  /** The words each suggestion is about, with what was said about it, for an AI to act on. */
  readonly remarks = async (
    items: readonly Suggestion[],
    answers: Readonly<Record<string, string>> = {},
  ) => {
    await this.flush();
    const { wordComments } = await import("./wordFile");
    const threads = this.open ? await wordComments(this.open.bytes).catch(() => []) : [];
    const plain = (text: string) => text.replaceAll(/\s+/gu, " ").trim();
    return items
      .map(({ mark, comment, author, text: paragraph = "" }) => {
        const answer = answers[mark]?.trim();
        const mine = answer ? ["My reply: " + answer] : [];
        if (!comment)
          return ["Your suggestion:", "> " + plain(paragraph).slice(0, 2000), ...mine].join("\n\n");
        const text = plain(comment.text);
        const at = threads.findIndex(({ notes }) => plain(notes[0]!.text) === text);
        // Two comments can say the same about different words.
        const [thread] = at < 0 ? [] : threads.splice(at, 1);
        const said = thread?.notes ?? [{ author, text }];
        return [
          ...(thread?.quote ? ["> " + thread.quote] : []),
          ...said.map((note) => `${note.author}: ${note.text}`),
          ...mine,
        ].join("\n\n");
      })
      .join("\n\n---\n\n");
  };
  readonly show = ({ ids: [id], comment }: Suggestion) => {
    if (comment) void this.editor?.scrollToComment(comment.id);
    else if (id) void this.editor?.scrollToChange(id);
  };
  readonly decide = async (items: readonly Suggestion[], keep: boolean) => {
    for (const { ids, comment } of items) {
      if (comment) this.editor?.resolveComment(comment.id);
      for (const revisionId of ids)
        await this.editor?.commands.execute(keep ? "reviewAccept" : "reviewReject", { revisionId });
    }
    this.edited();
    // The reference list holds only what is still cited.
    if ((await this.flush()) && items.some(({ ids }) => ids.length)) await this.recite();
  };
  /** Lets a decision in the chat wait for a suggestion that is on its way to the pages. */
  readonly place = (placing: Promise<unknown>) => void (this.onTheWay = placing);
  readonly placed = () => this.onTheWay;
  /** Settles a suggestion on the pages, also while they are closed. */
  readonly settle = async (mark: string, comment: boolean, keep: boolean) => {
    let open = true;
    const saved = await this.change(async (pages, draft) => {
      open = comment ? await pages.resolve(mark) : pages.settle(mark, keep);
      if (open && !comment) pages.cite(styleOf(draft), await worksOf(this.study, draft));
      return open;
    }).catch(() => false);
    return saved ? null : open || !this.open ? ("failed" as const) : ("gone" as const);
  };
  private readonly recite = () =>
    this.change(async (pages, draft) => {
      const before = pages.shown();
      pages.cite(styleOf(draft), await worksOf(this.study, draft));
      return pages.shown() !== before;
    });

  /** Marks a change of an AI on the pages. Without a mark, `why` says why that did not work. */
  readonly suggest = async (
    change: ManuscriptChange,
    /** Null makes the change at once, without a mark. */
    author: string | null,
    folders: readonly StudyFolder[],
  ): Promise<{ mark: string } | { why: "text" | "picture" | "failed" }> => {
    // Word keeps whole seconds, and one time for each change tells them apart.
    this.suggested = Math.max(Date.now(), this.suggested + 1000);
    const at = new Date(this.suggested).toISOString().slice(0, 19) + "Z";
    const by = author === null ? undefined : { author, at };
    const { pictures, missing } = await picturesOf(folders, change.after);
    if (missing.length) return { why: "picture" };
    let why: "text" | "failed" = "failed";
    let same = false;
    const kept = new Set(change.before.split("\n"));
    const lines = change.after.split("\n").filter((line) => line.trim() && !figuresIn(line).length);
    const reveal = lines.find((line) => !kept.has(line)) ?? lines[0] ?? "";
    const saved = await this.change(
      async (pages, draft) => {
        const body = applyChange(draft.body, change);
        same = body !== null;
        if (!same) why = "text";
        // Nothing to mark means that the manuscript already reads like this.
        if (body === null || !(await pages.write(body, by, pictures))) return false;
        pages.cite(styleOf(draft), await worksOf(this.study, draft));
        same = false;
        return true;
      },
      { reveal: reveal.replace(/^#+ /u, "").split("[")[0]!.slice(0, 60) },
    ).catch(() => false);
    return saved || same ? { mark: markOf({ author: author ?? "", date: at }) } : { why };
  };
  readonly selection = async () => {
    const editor = this.editor;
    if (!editor) return null;
    const place = await editor.readSelectionInfo().catch(() => null);
    // A picture inside a line counts as this one character.
    const wordsOf = (text = "") => text.replaceAll("\uFFFC", "").trim();
    const words = wordsOf(place?.selectedText);
    if (words) return { kind: "text" as const, text: words };
    if (!place?.selectedText && !editor.commands.getState("imageProperties").enabled) return null;
    // The caption or the nearest text tells the AI which figure this is.
    const read = await editor.readParagraphs({ view: "accepted" }).catch(() => null);
    const around = read?.ok ? read.paragraphs : [];
    const at = around.findIndex(({ paraId }) => paraId === place?.paraId);
    const near = [around[at], around[at + 1], around[at - 1]]
      .map((paragraph) => wordsOf(paragraph?.text))
      .find(Boolean);
    return { kind: "figure" as const, text: (at >= 0 && near) || "" };
  };
  readonly print = () => this.editor?.openPrintPreview();

  /** The Word file as it is on the pages now. */
  async download() {
    await this.cite();
    return this.open?.bytes ?? null;
  }

  readonly retry = () => {
    this.edits++;
    return this.flush();
  };

  /** Answers a "changed" problem: keep these pages, or take the file someone else saved. */
  readonly resolve = async (keep: "mine" | "file") => {
    if (keep === "file") {
      this.open = null;
      this.savedEdits = this.edits;
      return this.load();
    }
    const now = await readWordFile(this.study, mainPath);
    if (!now || !this.open) return;
    this.open = { ...this.open, revision: now.revision };
    await this.retry();
  };
}

const sessions = new Map<string, ManuscriptSession>();
/** One per study, so two chats beside the same manuscript never race each other's saves. */
export function manuscriptSession(study: EnvironmentProject) {
  const key = JSON.stringify([study.environmentId, study.workspaceRoot]);
  const known = sessions.get(key);
  if (known) return known;
  const session = new ManuscriptSession(study);
  sessions.set(key, session);
  return session;
}

/**
 * Puts unsaved words on disk before any message goes out. A manuscript that is not loaded, such as
 * a tab restored in the background, has none, so it never holds a message back.
 */
export async function saveUnsaved(project: EnvironmentProject) {
  const pages = manuscriptSession(project);
  if (pages.getSnapshot().status === "ready" && !(await pages.flush())) return false;
  return studyFile(project, draftFile).flush();
}

/** Both the Word pages and the plain text used by reviewers must be current. */
export async function saveForReview(project: EnvironmentProject) {
  const file = studyFile(project, draftFile);
  if (file.getSnapshot().status !== "ready") return false;
  if (!isLatex(file.getSnapshot().value.body)) {
    const pages = manuscriptSession(project);
    if (
      pages.getSnapshot().status !== "ready" ||
      pages.getSnapshot().problem ||
      !(await pages.flush())
    )
      return false;
  }
  return (await file.flush()) && !file.getSnapshot().problem;
}
