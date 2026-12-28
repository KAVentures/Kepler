import {
  isTailscaleHttpsEndpoint,
  selectPairingEndpoint,
} from "@t3tools/client-runtime/environment-access";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { GUEST_NAME_MAX_LENGTH } from "@t3tools/contracts/guestShare";
import {
  type StudyInvite,
  StudySuggestion,
  studySuggestionFile,
} from "@t3tools/contracts/studyInvite";
import { isLoopbackHost } from "@t3tools/shared/preview";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { Link } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import { useState } from "react";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { STUDY_PAGE_PATH } from "../guestPage";
import { desktopNetworkAccessStateAtom } from "../state/desktopNetworkAccess";
import { useEnvironmentQuery } from "../state/query";
import { serverEnvironment } from "../state/server";
import { useAtomCommand } from "../state/use-atom-command";
import type { Draft } from "./manuscriptWorkflow";
import { Differences } from "./RevisionComparison";
import { StudyStatus, useTime } from "./StudyStatus";
import { type StudyFileKind, useStudyFile } from "./studyFiles";
import { keepDraft } from "./versions";

const useInvites = (project: EnvironmentProject) =>
  useEnvironmentQuery(
    serverEnvironment.studyInvites({
      environmentId: project.environmentId,
      input: { cwd: project.workspaceRoot },
    }),
  );

/** Where another computer reaches this one, or null while only this computer can. */
function useSharedAddress() {
  const desktop = window.desktopBridge !== undefined;
  const { data } = useEnvironmentQuery(desktop ? desktopNetworkAccessStateAtom : null);
  if (!desktop) return isLoopbackHost(window.location.hostname) ? null : window.location.origin;
  const open = data?.serverExposureState.mode === "network-accessible";
  const reachable = (data?.advertisedEndpoints ?? []).filter(
    (item) => item.reachability !== "loopback" && (open || isTailscaleHttpsEndpoint(item)),
  );
  return selectPairingEndpoint(reachable)?.httpBaseUrl ?? null;
}

export function InviteToStudy({
  project,
  close,
}: {
  project: EnvironmentProject;
  close: () => void;
}) {
  const gt = useGT();
  const time = useTime();
  const address = useSharedAddress();
  const invites = useInvites(project);
  const create = useAtomCommand(serverEnvironment.createStudyInvite, { reportFailure: false });
  const revoke = useAtomCommand(serverEnvironment.revokeStudyInvite, { reportFailure: false });
  const [name, setName] = useState("");
  const [suggest, setSuggest] = useState(true);
  const [passages, setPassages] = useState(false);
  const [link, setLink] = useState<{ id: string; name: string; url: string }>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const { environmentId } = project;
  async function invite() {
    if (!address) return;
    setBusy(true);
    setNotice("");
    setLink(undefined);
    const result = await create({
      environmentId,
      input: { cwd: project.workspaceRoot, name: name.trim(), suggest, passages },
    });
    if (result._tag === "Success") {
      const url = new URL(STUDY_PAGE_PATH, address);
      url.hash = result.value.credential;
      setLink({ id: result.value.invite.id, name: result.value.invite.name, url: url.href });
      setName("");
    } else setNotice(gt`Could not make a link. A study can have 20 active links.`);
    invites.refresh();
    setBusy(false);
  }
  async function end({ id }: StudyInvite) {
    setBusy(true);
    setNotice("");
    const result = await revoke({ environmentId, input: { id } });
    if (result._tag !== "Success")
      setNotice(gt`Access was not removed. Check the connection and try again.`);
    else if (link?.id === id) setLink(undefined);
    invites.refresh();
    setBusy(false);
  }
  const ended = (item: StudyInvite) => item.expiresAt <= new Date().toISOString();
  return (
    <fieldset disabled={busy} className="space-y-3 rounded-lg border p-3">
      <legend className="px-1 font-medium">
        <T>Invite to this study only</T>
      </legend>
      <p>
        <T>
          One person opens a link in their browser and sees only the manuscript and its sources.
          They cannot reach your notes, reviews, other files or AI accounts. The link works for 30
          days while this computer is on.
        </T>
      </p>
      {address ? (
        <>
          <Input
            aria-label={gt`Name of the person`}
            placeholder={gt`Name of the person`}
            maxLength={GUEST_NAME_MAX_LENGTH}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={suggest}
              onChange={(event) => setSuggest(event.target.checked)}
            />
            <T>They can suggest changes, which you accept or dismiss</T>
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={passages}
              onChange={(event) => setPassages(event.target.checked)}
            />
            <T>Include the saved passages of its sources</T>
          </label>
          <Button disabled={!name.trim()} onClick={() => void invite()}>
            <T>Make a link</T>
          </Button>
        </>
      ) : (
        <p>
          <T>
            Other computers cannot reach this one yet. Turn on Network access or Tailscale HTTPS
            first.
          </T>{" "}
          <Link to="/settings/access" className="underline" onClick={close}>
            <T>Open network settings</T>
          </Link>
        </p>
      )}
      {link && (
        <label className="block space-y-1">
          <span>
            {gt`Send this link to ${{ name: link.name }} only. Anyone who has it can use it, and it is not shown again.`}
          </span>
          <Input
            readOnly
            aria-label={gt`Link to the study`}
            value={link.url}
            onFocus={(event) => event.target.select()}
          />
        </label>
      )}
      {invites.data?.invites.map((item) => (
        <div
          key={item.id}
          className="flex flex-wrap items-center justify-between gap-2 border-t pt-2"
        >
          <span>
            <span className="font-medium">{item.name}</span>
            <span className="block text-xs text-muted-foreground">
              {ended(item)
                ? gt`Access has ended`
                : (item.suggest ? gt`Can suggest changes` : gt`Can read`) +
                  " · " +
                  gt`until ${{ date: time(item.expiresAt) }}`}
            </span>
          </span>
          <Button
            variant="outline"
            aria-label={
              ended(item)
                ? gt`Take ${{ name: item.name }} off the list`
                : gt`Remove access for ${{ name: item.name }}`
            }
            onClick={() => void end(item)}
          >
            {ended(item) ? <T>Take off the list</T> : <T>Remove access</T>}
          </Button>
        </div>
      ))}
      {notice && <p role="alert">{notice}</p>}
    </fieldset>
  );
}

const decodeSuggestion = Schema.decodeUnknownOption(StudySuggestion);
const kinds = new Map<string, StudyFileKind<StudySuggestion | null>>();
function suggestionFile(id: string) {
  const known = kinds.get(id);
  if (known) return known;
  const kind = {
    name: studySuggestionFile(id),
    empty: null,
    parse: (data: unknown) => Option.getOrNull(decodeSuggestion(data)),
  };
  kinds.set(id, kind);
  return kind;
}

export function Suggestions(props: {
  project: EnvironmentProject;
  draft: Draft;
  apply: (patch: Partial<Draft>) => void;
}) {
  const invites = useInvites(props.project).data?.invites ?? [];
  return invites.flatMap(({ id, suggestedAt }) =>
    // A newer suggestion remounts the row, which reads its file again.
    suggestedAt ? [<Suggestion key={id + suggestedAt} id={id} {...props} />] : [],
  );
}

function Suggestion({
  id,
  project,
  draft,
  apply,
}: { id: string } & Parameters<typeof Suggestions>[0]) {
  const gt = useGT();
  const time = useTime();
  const { file, value, problem } = useStudyFile(project, suggestionFile(id));
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  if (problem) return <StudyStatus file={file} problem={problem} />;
  if (!value || value.handled) return null;
  const { title, body, name, at } = value;
  const next = { ...draft, title, body };
  async function finish(done: StudySuggestion) {
    // When a newer suggestion replaced this one meanwhile, show that instead.
    if (!(await file.save({ ...done, handled: true }, true))) await file.resolve("file");
  }
  async function accept(suggestion: StudySuggestion) {
    setBusy(true);
    setNotice("");
    const kept =
      !draft.body.trim() ||
      (await keepDraft(project, draft, gt`Before the suggestion from ${{ name }}`).catch(
        () => null,
      ));
    if (kept) {
      apply({ title, body });
      await finish(suggestion);
    } else setNotice(gt`Could not keep the previous version. Nothing was replaced.`);
    setBusy(false);
  }
  return (
    <section
      aria-label={gt`Suggestion from ${{ name }}`}
      className="space-y-3 rounded-lg border p-3 text-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>
          <strong>{gt`Suggestion from ${{ name }}`}</strong>
          <span className="block text-xs text-muted-foreground">{time(at)}</span>
        </span>
        <span className="flex flex-wrap gap-2">
          <Button variant="outline" aria-expanded={open} onClick={() => setOpen(!open)}>
            <T>Compare</T>
          </Button>
          <Button disabled={busy || !open} onClick={() => void accept(value)}>
            <T>Use this text</T>
          </Button>
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() => {
              if (window.confirm(gt`Dismiss this suggestion? You will no longer see it here.`))
                void finish(value);
            }}
          >
            <T>Dismiss</T>
          </Button>
        </span>
      </div>
      {open && (
        <>
          <p>
            <T>
              This replaces the whole title and text, including anything you changed since. Your
              current text is kept as a version first.
            </T>
          </p>
          <Differences
            before={{ body: draft.body, snapshot: draft }}
            after={{ body, snapshot: next }}
            wordNotice={false}
          />
        </>
      )}
      {notice && <p role="alert">{notice}</p>}
    </section>
  );
}
