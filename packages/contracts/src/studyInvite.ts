import * as Schema from "effect/Schema";

import { IsoDateTime, TrimmedNonEmptyString } from "./baseSchemas.ts";
import { GuestRedeemRequest } from "./guestShare.ts";

/**
 * A study invite lets one person outside this environment read a Kepler study's manuscript and
 * sources, and optionally suggest a new text. It is not a session: no other route or RPC takes it.
 */
/** An empty sealed page. The desktop app opens it to run scripts and read scans. */
export const LOCKED_SPACE_ROUTE = "/api/kepler/locked-space";
export const STUDY_INVITE_ROUTE = "/api/kepler/study";
/** Not a cookie or a query value, so another site cannot send it and it stays out of logs. */
export const STUDY_INVITE_HEADER = "x-kepler-invite";
export const STUDY_INVITE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const STUDY_INVITE_LIMIT = 20;
export const STUDY_SUGGESTION_MAX_BYTES = 1024 * 1024;
export const studySuggestionFile = (inviteId: string) => `suggestions/${inviteId}.json`;

const StudyInvite = Schema.Struct({
  id: TrimmedNonEmptyString,
  name: GuestRedeemRequest.fields.name,
  /** Includes the text saved from each source, not only its citation. */
  passages: Schema.Boolean,
  suggest: Schema.Boolean,
  createdAt: IsoDateTime,
  expiresAt: IsoDateTime,
  /** When this person last sent a suggestion. */
  suggestedAt: Schema.NullOr(IsoDateTime),
});
export type StudyInvite = typeof StudyInvite.Type;
export const StudyInviteRecord = Schema.Struct({
  ...StudyInvite.fields,
  cwd: TrimmedNonEmptyString,
  /** SHA-256 of the link's secret. The secret itself is never stored. */
  secretHash: TrimmedNonEmptyString,
});
export type StudyInviteRecord = typeof StudyInviteRecord.Type;

export const StudyInviteCreateInput = Schema.Struct({
  cwd: TrimmedNonEmptyString,
  name: StudyInvite.fields.name,
  passages: Schema.Boolean,
  suggest: Schema.Boolean,
});
export type StudyInviteCreateInput = typeof StudyInviteCreateInput.Type;
export const StudyInviteCreateResult = Schema.Struct({
  invite: StudyInvite,
  credential: TrimmedNonEmptyString,
});
export type StudyInviteCreateResult = typeof StudyInviteCreateResult.Type;
export const StudyInviteListInput = Schema.Struct({ cwd: TrimmedNonEmptyString });
export type StudyInviteListInput = typeof StudyInviteListInput.Type;
export const StudyInviteListResult = Schema.Struct({ invites: Schema.Array(StudyInvite) });
export type StudyInviteListResult = typeof StudyInviteListResult.Type;
export const StudyInviteRevokeInput = Schema.Struct({ id: TrimmedNonEmptyString });
export type StudyInviteRevokeInput = typeof StudyInviteRevokeInput.Type;

/** Decoding drops every other field, so notes and analysis data in the draft never leave. */
export const StudyInviteDraft = Schema.Struct({
  title: Schema.String,
  body: Schema.String,
  sources: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      title: Schema.String,
      text: Schema.String,
      ref: Schema.optional(Schema.Number),
      record: Schema.optional(
        Schema.Struct({
          title: Schema.String,
          authors: Schema.Array(Schema.String),
          date: Schema.String,
          doi: Schema.String,
        }),
      ),
    }),
  ),
});
export type StudyInviteDraft = typeof StudyInviteDraft.Type;

const suggestionText = {
  title: Schema.String.check(Schema.isMaxLength(1_000)),
  body: Schema.String.check(Schema.isMaxLength(500_000)),
  /** Revision of the manuscript the person was editing. */
  base: Schema.String.check(Schema.isMaxLength(200)),
};
export const StudySuggestionInput = Schema.Struct(suggestionText);
export type StudySuggestionInput = typeof StudySuggestionInput.Type;
export const StudySuggestion = Schema.Struct({
  ...suggestionText,
  name: StudyInvite.fields.name,
  at: IsoDateTime,
  /** The owner has used or dismissed it. */
  handled: Schema.optional(Schema.Boolean),
});
export type StudySuggestion = typeof StudySuggestion.Type;

export const StudyInviteView = Schema.Struct({
  name: StudyInvite.fields.name,
  suggest: Schema.Boolean,
  expiresAt: IsoDateTime,
  draft: StudyInviteDraft,
  revision: Schema.String,
  suggestion: Schema.NullOr(StudySuggestion),
});
export type StudyInviteView = typeof StudyInviteView.Type;

const STUDY_INVITE_MESSAGES = {
  inactive: "This link is not valid or has ended.",
  read_only: "This link cannot send suggestions.",
  too_large: "This text is too long to send.",
  invalid: "The request was not valid.",
  limit: "This study already has 20 active links. Remove one first.",
  unavailable: "The study could not be read or saved.",
} as const;
export class StudyInviteError extends Schema.TaggedError<StudyInviteError>()("StudyInviteError", {
  reason: Schema.Literals([
    "inactive",
    "read_only",
    "too_large",
    "invalid",
    "limit",
    "unavailable",
  ]),
}) {
  override get message(): string {
    return STUDY_INVITE_MESSAGES[this.reason];
  }
}
