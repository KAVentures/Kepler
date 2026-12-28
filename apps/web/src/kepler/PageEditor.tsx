import { DocxEditor, type DocxEditorRef } from "@betteroffice/docx-react";
import "@betteroffice/docx-react/styles.css";
import type { Translations } from "@betteroffice/docx-i18n";
import { T, useGT, useLocale } from "gt-react";
import { useEffect, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { useTheme } from "../hooks/useTheme";
import { observeResize } from "../lib/observeResize";
import type { ManuscriptSession } from "./manuscriptSession";

const words: Record<string, () => Promise<{ default: Translations }>> = {
  de: () => import("@betteroffice/docx-i18n/de"),
  es: () => import("@betteroffice/docx-i18n/es"),
  fr: () => import("@betteroffice/docx-i18n/fr"),
  ja: () => import("@betteroffice/docx-i18n/ja"),
  ko: () => import("@betteroffice/docx-i18n/ko"),
  pl: () => import("@betteroffice/docx-i18n/pl"),
  "pt-BR": () => import("@betteroffice/docx-i18n/pt-BR"),
  ru: () => import("@betteroffice/docx-i18n/ru"),
  zh: () => import("@betteroffice/docx-i18n/zh-CN"),
};

const paperWidth = 816;
const sideCards = 1000;
/** Fills the panel, and leaves room for the cards of comments where there is any. */
const fit = (width: number) =>
  Math.max(0.4, Math.min(1.25, (width - (width < sideCards ? 72 : 380)) / paperWidth));

/** The manuscript as Word pages. Loaded only when a manuscript opens, because it is large. */
export default function PageEditor({
  session,
  file,
  shown,
  changed,
}: {
  /** Null shows pages that cannot be edited. */
  session: ManuscriptSession | null;
  file: { bytes: Uint8Array; reveal?: string | undefined };
  /** The pages of this file are on screen and can take suggestions. */
  shown: () => void;
  changed: () => void;
}) {
  const gt = useGT();
  const locale = useLocale();
  const { resolvedTheme } = useTheme();
  const [strings, setStrings] = useState<Translations>();
  const [failed, setFailed] = useState(false);
  const editor = useRef<DocxEditorRef>(null);
  const box = useRef<HTMLDivElement>(null);
  const page = useRef(1);
  const [narrow, setNarrow] = useState(true);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the editor's own strings are a separate download for each language
  useEffect(() => {
    let active = true;
    void words[locale]?.().then(({ default: loaded }) => {
      if (active) setStrings(loaded);
    });
    return () => {
      active = false;
    };
  }, [locale]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the pages follow the width of the panel, which only the browser knows
  useEffect(() => {
    if (!box.current) return;
    let width = 0;
    return observeResize(box.current, ([entry]) => {
      const next = Math.round(entry?.contentRect.width ?? 0);
      if (Math.abs(next - width) < 8) return;
      width = next;
      setNarrow(next < sideCards);
      editor.current?.setZoom(fit(next));
    });
  }, []);
  const pages = (
    <DocxEditor
      ref={(next) => {
        if (!next) return;
        editor.current = next;
        return session?.attach(next);
      }}
      documentBuffer={file.bytes}
      author={gt`You`}
      colorMode={resolvedTheme}
      {...(narrow && { commentsSidebarOpen: false })}
      showFileOpen={false}
      showHelpMenu={false}
      showOutlineButton={false}
      renderLogo={() => null}
      documentNameEditable={false}
      downloadOnSave={false}
      readOnly={!session}
      showToolbar={session !== null}
      onSaveRequest={() => {
        void session?.flush();
        return false;
      }}
      trackedChanges={{ appearance: "word", display: narrow ? "dots" : "cards" }}
      {...(strings && { i18n: strings })}
      onDocumentChange={() => {
        session?.edited();
        changed();
      }}
      onReady={(api) => {
        if (box.current) api.setZoom(fit(box.current.clientWidth));
        const { reveal } = file;
        if (reveal)
          void api.findParagraphs(reveal, { limit: 1 }).then(([found]) => {
            if (found) void api.scrollToParagraph(found.paraId);
          });
        else if (page.current > 1) api.scrollToPage(page.current);
        shown();
        changed();
      }}
      onSelectionChange={() => {
        page.current = editor.current?.getCurrentPage() ?? 1;
      }}
      onError={(_, info) => {
        if (!info?.recoverable) setFailed(true);
      }}
    />
  );
  const root = useRef<Root>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the editor has its own React root, so closing the panel can wait for its last save before the editor ends
  useEffect(() => {
    const host = document.createElement("div");
    host.className = "flex min-h-0 flex-1 flex-col";
    box.current?.append(host);
    const own = createRoot(host);
    root.current = own;
    return () => {
      root.current = null;
      host.remove();
      const last = editor.current;
      void (last && session ? session.finish(last) : Promise.resolve()).finally(() =>
        own.unmount(),
      );
    };
  }, [session]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- passes each render on to that root
  useEffect(() => root.current?.render(pages));
  return (
    <>
      {failed && (
        <p role="alert" className="p-3 text-sm">
          <T>
            The pages could not be shown. Your file is safe. Close this panel and open it again, or
            open Main.docx in Word.
          </T>
        </p>
      )}
      <div
        ref={box}
        role="group"
        aria-label={session ? gt`Manuscript pages` : gt`Pages of an earlier version`}
        className="flex min-h-0 flex-1 flex-col"
      />
    </>
  );
}
