import {
  STUDY_INVITE_HEADER,
  STUDY_INVITE_ROUTE,
  StudyInviteView,
  StudySuggestion,
  type StudySuggestionInput,
} from "@t3tools/contracts/studyInvite";
import * as Schema from "effect/Schema";
import { T, useGT } from "gt-react";
import { useEffect, useState } from "react";
import ChatMarkdown from "../components/ChatMarkdown";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Textarea } from "../components/ui/textarea";
import { useTheme } from "../hooks/useTheme";
import { useTime } from "./StudyStatus";

const storageKey = "kepler:study-invite";
const decodeView = Schema.decodeUnknownSync(StudyInviteView);
const decodeSuggestion = Schema.decodeUnknownSync(StudySuggestion);

/** The link's secret stays in this tab: out of the address bar, history and server logs. */
function takeCredential() {
  const given = window.location.hash.slice(1);
  if (given) {
    window.history.replaceState(window.history.state, "", window.location.pathname);
    sessionStorage.setItem(storageKey, given);
  }
  return given || (sessionStorage.getItem(storageKey) ?? "");
}
let credential: string | undefined;

class Refused extends Schema.TaggedError<Refused>()("Refused", {}) {}
const isRefused = Schema.is(Refused);
async function request(input?: StudySuggestionInput): Promise<unknown> {
  credential ??= takeCredential();
  const response = await fetch(STUDY_INVITE_ROUTE, {
    cache: "no-store",
    credentials: "omit",
    method: input ? "POST" : "GET",
    headers: { [STUDY_INVITE_HEADER]: credential, "content-type": "application/json" },
    ...(input && { body: JSON.stringify(input) }),
  });
  if (response.status === 403) throw new Refused();
  if (!response.ok) throw new Error(String(response.status));
  return response.json();
}

type Loaded = StudyInviteView | "ended" | "failed";
const loadView = (): Promise<Loaded> =>
  request()
    .then((data) => decodeView(data))
    .catch((error: unknown) => (isRefused(error) ? "ended" : "failed"));

export function StudyGuestPage() {
  useTheme();
  const [view, setView] = useState<Loaded>();
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- The page has no connection to the app, so it asks the owner's computer for the study once.
  useEffect(() => {
    void loadView().then(setView);
  }, []);
  const load = async () => setView(await loadView());
  return (
    <main className="scrollbar-gutter-both h-dvh overflow-y-auto bg-background text-foreground">
      <div className="mx-auto max-w-3xl space-y-4 p-4 text-sm sm:p-8">
        {view === undefined ? (
          <p role="status">
            <T>Opening the study…</T>
          </p>
        ) : view === "ended" ? (
          <p role="alert">
            <T>This link is not valid or has ended. Ask the person who sent it for a new one.</T>
          </p>
        ) : view === "failed" ? (
          <div role="alert" className="space-y-3">
            <p>
              <T>
                Could not reach the study. The computer that shares it may be off or on another
                network.
              </T>
            </p>
            <Button onClick={() => void load()}>
              <T>Try again</T>
            </Button>
          </div>
        ) : (
          <SharedStudy
            // Only text without unsent changes can be reloaded, so starting over loses nothing.
            key={view.revision + (view.suggestion?.at ?? "")}
            view={view}
            reload={load}
          />
        )}
      </div>
    </main>
  );
}

function SharedStudy({ view, reload }: { view: StudyInviteView; reload: () => Promise<void> }) {
  const gt = useGT();
  const time = useTime();
  const { draft } = view;
  const [sent, setSent] = useState(view.suggestion);
  const [text, setText] = useState<StudySuggestionInput>(
    () => view.suggestion ?? { title: draft.title, body: draft.body, base: view.revision },
  );
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const saved = sent ?? draft;
  const changed = text.title !== saved.title || text.body !== saved.body;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- The browser can only warn about text that was not sent through a window listener.
  useEffect(() => {
    if (!changed) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changed]);
  async function send() {
    setBusy(true);
    setNotice("");
    const { title, body, base } = text;
    try {
      setSent(decodeSuggestion(await request({ title, body, base })));
      setNotice(gt`Sent. The owner can now compare it with the manuscript.`);
    } catch (error) {
      setNotice(
        isRefused(error)
          ? gt`Not sent, because this link has ended. Copy your text before you close this page.`
          : gt`Not sent. Your text is still here. Check the connection and its length, then try again.`,
      );
    }
    setBusy(false);
  }
  return (
    <>
      <header className="space-y-1 border-b pb-3">
        <h1 className="text-xl font-semibold">{draft.title || gt`Untitled study`}</h1>
        <p className="text-xs text-muted-foreground">
          {gt`Shared with ${{ name: view.name }} until ${{ date: time(view.expiresAt) }}`}
        </p>
      </header>
      {view.suggest ? (
        <section className="space-y-3">
          <p>
            <T>
              Edit the text below, then send it as a suggestion. The manuscript only changes if the
              owner accepts it.
            </T>
          </p>
          {text.base !== view.revision && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted p-3">
              <span>
                <T>The manuscript has changed since you started this suggestion.</T>
              </span>
              <Button
                variant="outline"
                onClick={() => {
                  if (window.confirm(gt`Replace your text with the latest manuscript?`))
                    setText({ title: draft.title, body: draft.body, base: view.revision });
                }}
              >
                <T>Start from the latest text</T>
              </Button>
            </div>
          )}
          <Input
            aria-label={gt`Study title`}
            value={text.title}
            disabled={busy}
            onChange={(event) => setText({ ...text, title: event.target.value })}
          />
          <Textarea
            aria-label={gt`Manuscript text`}
            style={{ minHeight: "24rem", maxHeight: "70vh" }}
            value={text.body}
            disabled={busy}
            onChange={(event) => setText({ ...text, body: event.target.value })}
          />
          <div className="flex flex-wrap items-center gap-3">
            <Button disabled={busy || !changed} onClick={() => void send()}>
              <T>Send suggestion</T>
            </Button>
            {sent && (
              <span className="text-xs text-muted-foreground">
                <T>Last sent</T> · {time(sent.at)}
              </span>
            )}
          </div>
          {notice && <p role="status">{notice}</p>}
        </section>
      ) : draft.body.trim() ? (
        <ChatMarkdown text={draft.body} cwd={undefined} className="text-sm" />
      ) : (
        <p>
          <T>There is no manuscript text yet.</T>
        </p>
      )}
      {!changed && (
        <Button variant="outline" onClick={() => void reload()}>
          <T>Check for changes</T>
        </Button>
      )}
      {draft.sources.length > 0 && (
        <section className="space-y-2 border-t pt-3">
          <h2 className="font-semibold">
            <T>Sources</T>
          </h2>
          {draft.sources.map((source, i) => (
            <div key={source.id} className="rounded-lg border p-3">
              <strong>
                [S{source.ref ?? i + 1}] {source.title}
              </strong>
              {source.record && (
                <p className="text-xs text-muted-foreground">
                  {[source.record.authors.join(", "), source.record.date, source.record.doi]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              )}
              {source.text && <p className="mt-2 whitespace-pre-wrap">{source.text}</p>}
            </div>
          ))}
        </section>
      )}
    </>
  );
}
