import {
  LOCKED_SPACE_ROUTE,
  STUDY_INVITE_HEADER,
  STUDY_INVITE_ROUTE,
  STUDY_SUGGESTION_MAX_BYTES,
  StudyInviteError,
  StudySuggestionInput,
} from "@t3tools/contracts/studyInvite";
import * as ByteSize from "effect/ByteSize";
import * as Effect from "effect/Effect";
import * as HttpIncomingMessage from "effect/http/HttpIncomingMessage";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";

import * as StudyInvites from "./StudyInvites.ts";

const NO_STORE = { "cache-control": "no-store", "referrer-policy": "no-referrer" };
const STATUS = {
  inactive: 403,
  read_only: 403,
  too_large: 413,
  invalid: 400,
  limit: 409,
  unavailable: 503,
} as const;
const decodeSuggestion = Schema.decodeUnknownEffect(StudySuggestionInput);

const errorResponse = (error: StudyInviteError) =>
  HttpServerResponse.json(
    { reason: error.reason },
    { status: STATUS[error.reason], headers: NO_STORE },
  );
const credential = Effect.map(
  HttpServerRequest.HttpServerRequest,
  (request) => request.headers[STUDY_INVITE_HEADER] ?? "",
);

const viewRoute = HttpRouter.add(
  "GET",
  STUDY_INVITE_ROUTE,
  Effect.gen(function* () {
    const invites = yield* StudyInvites.StudyInvites;
    return HttpServerResponse.jsonUnsafe(yield* invites.view(yield* credential), {
      headers: NO_STORE,
    });
  }).pipe(Effect.catchTags({ StudyInviteError: errorResponse })),
);

const suggestRoute = HttpRouter.add(
  "POST",
  STUDY_INVITE_ROUTE,
  Effect.gen(function* () {
    const invites = yield* StudyInvites.StudyInvites;
    const request = yield* HttpServerRequest.HttpServerRequest;
    const token = yield* credential;
    // Checked before the body is read, so only someone invited can make the server parse 1 MiB.
    yield* invites.check(token);
    if (Number(request.headers["content-length"] ?? "0") > STUDY_SUGGESTION_MAX_BYTES)
      return yield* new StudyInviteError({ reason: "too_large" });
    const input = yield* request.json.pipe(
      Effect.provideService(
        HttpIncomingMessage.MaxBodySize,
        ByteSize.bytes(STUDY_SUGGESTION_MAX_BYTES),
      ),
      Effect.flatMap(decodeSuggestion),
      Effect.tapError((cause) => Effect.logDebug("Refused a study suggestion", { cause })),
      Effect.mapError(() => new StudyInviteError({ reason: "invalid" })),
    );
    return HttpServerResponse.jsonUnsafe(yield* invites.suggest(token, input), {
      headers: NO_STORE,
    });
  }).pipe(Effect.catchTags({ StudyInviteError: errorResponse })),
);

// A page built inside the desktop window inherits that window's policy, which forbids the code
// loading Python and R need. A page from here has only this one: scripts, no network, no origin.
// It holds nothing and becomes the document its opener posts to it.
const lockedSpaceRoute = HttpRouter.add(
  "GET",
  LOCKED_SPACE_ROUTE,
  HttpServerResponse.html(
    `<!doctype html><script>addEventListener("message", ({ source, data }) => {
      if (source !== parent) return;
      document.open(); document.write(data); document.close();
    }, { once: true }); parent.postMessage({ type: "empty" }, "*")</script>`,
  ).pipe(
    HttpServerResponse.setHeaders({
      ...NO_STORE,
      "content-security-policy":
        "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; worker-src blob:; base-uri 'none'; form-action 'none'",
    }),
  ),
);

export const layer = Layer.mergeAll(viewRoute, suggestRoute, lockedSpaceRoute);
