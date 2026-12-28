import {
  STUDY_INVITE_LIMIT,
  STUDY_INVITE_TTL_MS,
  STUDY_SUGGESTION_MAX_BYTES,
  type StudyInvite,
  type StudyInviteCreateInput,
  type StudyInviteCreateResult,
  StudyInviteDraft,
  StudyInviteError,
  type StudyInviteListInput,
  type StudyInviteListResult,
  StudyInviteRecord,
  type StudyInviteRevokeInput,
  type StudyInviteView,
  StudySuggestion,
  type StudySuggestionInput,
  studySuggestionFile,
} from "@t3tools/contracts/studyInvite";
import { writeFileStringAtomically } from "@t3tools/shared/atomicWrite";
import { fileContentRevision } from "@t3tools/shared/fileContentRevision";
import * as Context from "effect/Context";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";

import { base64UrlEncode, timingSafeEqualBase64Url } from "../auth/utils.ts";
import * as ServerConfig from "../config.ts";
import * as WorkspaceFileSystem from "../workspace/WorkspaceFileSystem.ts";

const Store = Schema.fromJsonString(Schema.Struct({ invites: Schema.Array(StudyInviteRecord) }));
const decodeStore = Schema.decodeUnknownEffect(Store);
const encodeStore = Schema.encodeEffect(Store);
const decodeDraft = Schema.decodeUnknownEffect(Schema.fromJsonString(StudyInviteDraft));
const decodeSuggestion = Schema.decodeUnknownEffect(Schema.fromJsonString(StudySuggestion));
const encodeSuggestion = Schema.encodeEffect(Schema.fromJsonString(StudySuggestion));

const ID_BYTES = 12;
const SECRET_BYTES = 32;
const DATA_FOLDER = "Kepler/data/";
const emptyDraft: StudyInviteDraft = { title: "", body: "", sources: [] };

const failed = (reason: StudyInviteError["reason"]) => new StudyInviteError({ reason });
const unavailable = () => failed("unavailable");
const hashSecret = (secret: string) =>
  base64UrlEncode(Buffer.from(fileContentRevision(secret).split(":")[1]!, "hex"));
const textRevision = (draft: { readonly title: string; readonly body: string }) =>
  fileContentRevision(draft.title + "\n" + draft.body);
const publicInvite = ({ cwd: _cwd, secretHash: _hash, ...invite }: StudyInviteRecord) => invite;

export class StudyInvites extends Context.Service<
  StudyInvites,
  {
    /** The only time the link's credential is returned. */
    readonly create: (
      input: StudyInviteCreateInput,
    ) => Effect.Effect<StudyInviteCreateResult, StudyInviteError>;
    readonly list: (
      input: StudyInviteListInput,
    ) => Effect.Effect<StudyInviteListResult, StudyInviteError>;
    /** Ends the link at once. A second call also takes it off the list. */
    readonly revoke: (input: StudyInviteRevokeInput) => Effect.Effect<void, StudyInviteError>;
    /** Succeeds while the link works, so a request body is only read for someone invited. */
    readonly check: (credential: string) => Effect.Effect<StudyInvite, StudyInviteError>;
    readonly view: (credential: string) => Effect.Effect<StudyInviteView, StudyInviteError>;
    /** Replaces this person's earlier suggestion. The manuscript itself is never written. */
    readonly suggest: (
      credential: string,
      input: StudySuggestionInput,
    ) => Effect.Effect<StudySuggestion, StudyInviteError>;
  }
>()("t3/kepler/StudyInvites") {}

const make = Effect.gen(function* () {
  const { stateDir } = yield* ServerConfig.ServerConfig;
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const random = yield* SecureRandom.SecureRandom;
  const workspaceFiles = yield* WorkspaceFileSystem.WorkspaceFileSystem;
  const lock = yield* Semaphore.make(1);
  const storePath = path.join(stateDir, "kepler-study-invites.json");

  // A store that cannot be read fails every request instead of counting as "no invites", so a
  // later save never drops the owner's list.
  const load = Effect.fn("StudyInvites.load")(function* () {
    if (!(yield* fileSystem.exists(storePath))) return [];
    return (yield* decodeStore(yield* fileSystem.readFileString(storePath))).invites;
  }, Effect.mapError(unavailable));
  const works = Effect.map(
    DateTime.now,
    (now) => (invite: StudyInviteRecord) =>
      Date.parse(invite.expiresAt) > DateTime.toEpochMillis(now),
  );
  const save = Effect.fn("StudyInvites.save")(function* (
    invites: ReadonlyArray<StudyInviteRecord>,
  ) {
    yield* writeFileStringAtomically({
      filePath: storePath,
      contents: yield* encodeStore({ invites }),
    }).pipe(
      Effect.provideService(FileSystem.FileSystem, fileSystem),
      Effect.provideService(Path.Path, path),
    );
  }, Effect.mapError(unavailable));

  const find = Effect.fn("StudyInvites.find")(function* (credential: string) {
    const [id, secret, extra] = credential.split(".");
    const invite = (yield* load()).find((item) => item.id === id);
    if (
      !invite ||
      !(yield* works)(invite) ||
      !secret ||
      extra !== undefined ||
      !timingSafeEqualBase64Url(hashSecret(secret), invite.secretHash)
    )
      return yield* failed("inactive");
    return invite;
  });
  const readFile = Effect.fn("StudyInvites.readFile")(function* (cwd: string, name: string) {
    const file = yield* workspaceFiles
      .readFile({ cwd, relativePath: DATA_FOLDER + name, allowMissing: true })
      .pipe(Effect.mapError(unavailable));
    if (file.truncated) return yield* unavailable();
    return file.exists === false ? null : file.contents;
  });

  const create = Effect.fn("StudyInvites.create")(function* (input: StudyInviteCreateInput) {
    const now = yield* DateTime.now;
    const id = Buffer.from(yield* random.randomBytes(ID_BYTES)).toString("hex");
    const secret = base64UrlEncode(yield* random.randomBytes(SECRET_BYTES));
    const record: StudyInviteRecord = {
      ...input,
      id,
      secretHash: hashSecret(secret),
      createdAt: DateTime.formatIso(now),
      expiresAt: DateTime.formatIso(DateTime.add(now, { milliseconds: STUDY_INVITE_TTL_MS })),
      suggestedAt: null,
    };
    const invites = yield* load();
    if (
      invites.filter(yield* works).filter(({ cwd }) => cwd === input.cwd).length >=
      STUDY_INVITE_LIMIT
    )
      return yield* failed("limit");
    yield* save([...invites, record]);
    return { invite: publicInvite(record), credential: `${id}.${secret}` };
  }, lock.withPermits(1));

  const list = Effect.fn("StudyInvites.list")(function* ({ cwd }: StudyInviteListInput) {
    return {
      invites: (yield* load()).filter((invite) => invite.cwd === cwd).map(publicInvite),
    };
  });
  const revoke = Effect.fn("StudyInvites.revoke")(function* ({ id }: StudyInviteRevokeInput) {
    const invites = yield* load();
    const invite = invites.find((item) => item.id === id);
    if (!invite) return;
    // An ended link stays listed while its person's last suggestion may still be unread.
    yield* save(
      invite.suggestedAt !== null && (yield* works)(invite)
        ? invites.map((item) => (item === invite ? { ...item, expiresAt: item.createdAt } : item))
        : invites.filter((item) => item !== invite),
    );
  }, lock.withPermits(1));

  const check = Effect.fn("StudyInvites.check")(function* (credential: string) {
    return publicInvite(yield* find(credential));
  });
  const view = Effect.fn("StudyInvites.view")(function* (credential: string) {
    const invite = yield* find(credential);
    const [contents, kept] = yield* Effect.all([
      readFile(invite.cwd, "draft.json"),
      readFile(invite.cwd, studySuggestionFile(invite.id)),
    ]);
    const draft =
      contents === null
        ? emptyDraft
        : yield* decodeDraft(contents).pipe(Effect.mapError(unavailable));
    const suggestion =
      kept === null
        ? Option.none()
        : yield* decodeSuggestion(kept).pipe(
            Effect.option,
            Effect.map(Option.filter((item) => !item.handled)),
          );
    return {
      name: invite.name,
      suggest: invite.suggest,
      expiresAt: invite.expiresAt,
      draft: {
        ...draft,
        sources: draft.sources.map((source) => ({
          ...source,
          text: invite.passages ? source.text : "",
        })),
      },
      revision: textRevision(draft),
      suggestion: Option.getOrNull(suggestion),
    };
  });

  const suggest = Effect.fn("StudyInvites.suggest")(function* (
    credential: string,
    input: StudySuggestionInput,
  ) {
    // Checked under the lock, so a link removed while its text was on the way is refused.
    const invite = yield* find(credential);
    if (!invite.suggest) return yield* failed("read_only");
    const suggestion: StudySuggestion = {
      ...input,
      name: invite.name,
      at: DateTime.formatIso(yield* DateTime.now),
    };
    const contents = yield* encodeSuggestion(suggestion).pipe(Effect.mapError(unavailable));
    if (Buffer.byteLength(contents) > STUDY_SUGGESTION_MAX_BYTES) return yield* failed("too_large");
    yield* workspaceFiles
      .writeFile({
        cwd: invite.cwd,
        relativePath: DATA_FOLDER + studySuggestionFile(invite.id),
        contents,
      })
      .pipe(Effect.mapError(unavailable));
    yield* save(
      (yield* load()).map((item) =>
        item.id === invite.id ? { ...item, suggestedAt: suggestion.at } : item,
      ),
    );
    return suggestion;
  }, lock.withPermits(1));

  return StudyInvites.of({ create, list, revoke, check, view, suggest });
});

export const layer = Layer.effect(StudyInvites, make);
