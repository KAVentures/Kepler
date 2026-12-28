import { LibraryBrowser } from "./LibraryBrowser";
import { ReferenceExchangePanel } from "./ReferenceExchangePanel";
import { useState } from "react";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { T, useGT } from "gt-react";
import { newMessageId } from "../lib/utils";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Textarea } from "../components/ui/textarea";
import { PlatformImport } from "./PlatformImport";
import { ResearchLibrary } from "./ResearchLibrary";
import type { StudioSource as Source } from "./manuscriptWorkflow";
import type { Shelf } from "./studyData";
import type { Area } from "./ResearchNavigation";
const subtle = "text-xs leading-relaxed text-muted-foreground";
export function SourceShelf({
  visible,
  study,
  shelfKey,
  shelf,
  change,
  included,
  setIncluded,
  setNotice,
  go,
}: {
  visible: boolean;
  study: EnvironmentProject;
  shelfKey: string;
  shelf: Shelf;
  change: (next: Shelf) => void;
  included: string[];
  setIncluded: (ids: string[]) => void;
  setNotice: (text: string) => void;
  /** Absent beside a chat, which has its own way to the other tools. */
  go?: (area: Area) => void;
}) {
  const gt = useGT();
  const [title, setTitle] = useState("");
  const [excerpt, setExcerpt] = useState("");
  const sources = shelf.items;
  function add(source: Omit<Source, "id" | "ref">) {
    change({
      next: shelf.next + 1,
      items: [...sources, { ...source, id: newMessageId(), ref: shelf.next }],
    });
  }
  return (
    <div hidden={!visible} className="space-y-3">
      <div className="space-y-4 rounded-xl border p-5">
        <strong>
          <T>Source library</T>
        </strong>
        <p className={subtle}>
          <T>
            Tick a source to send it with your next message. Each source keeps its number, so S3
            always means the same one.
          </T>
        </p>
        {sources.length > 0 && (
          <LibraryBrowser
            key={"browser:" + shelfKey}
            visible={visible}
            shelf={shelf}
            change={change}
            included={included}
            setIncluded={setIncluded}
          />
        )}
        <ResearchLibrary
          study={study}
          scope={shelfKey}
          save={(s) => {
            if (sources.some((item) => item.title === s.title && item.text === s.text)) {
              setNotice(gt`Already saved.`);
              return;
            }
            add(s);
            setNotice(
              s.text
                ? gt`Saved. Check the excerpt to share it.`
                : gt`Reference saved without evidence.`,
            );
          }}
        />
        <ReferenceExchangePanel key={shelfKey} shelf={shelf} change={change} />
        <PlatformImport
          save={(s) => {
            add(s);
            setNotice(gt`Record saved. Add it to the manuscript in the studio.`);
          }}
        />
        <details>
          <summary className="cursor-pointer font-medium">
            <T>Add excerpt</T>
          </summary>
          <div className="mt-2 space-y-2">
            <Input
              aria-label={gt`Citation and page`}
              placeholder={gt`Citation and page`}
              maxLength={300}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <Textarea
              aria-label={gt`Source text`}
              placeholder={gt`Source text`}
              value={excerpt}
              rows={3}
              onChange={(e) => setExcerpt(e.target.value)}
            />
            <Button
              variant="outline"
              disabled={!title.trim() || !excerpt.trim()}
              onClick={() => {
                add({ title: title.trim(), text: excerpt });
                setTitle("");
                setExcerpt("");
              }}
            >
              <T>Save excerpt</T>
            </Button>
          </div>
        </details>
      </div>

      {go && (
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => go("chat")}>
            <T>Back to chat</T> · {included.length} <T>selected</T>
          </Button>
          <Button variant="outline" onClick={() => go("studio")}>
            <T>Go to manuscript</T>
          </Button>
          <Button variant="outline" onClick={() => go("screening")}>
            <T>Screen papers for a systematic review</T>
          </Button>
        </div>
      )}
    </div>
  );
}
