import * as NodeHttpPlatform from "@effect/platform-node/NodeHttpPlatform";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import {
  LOCKED_SPACE_ROUTE,
  STUDY_INVITE_HEADER,
  STUDY_INVITE_ROUTE,
} from "@t3tools/contracts/studyInvite";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as HttpRouter from "effect/http/HttpRouter";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as TestClock from "effect/testing/TestClock";

import * as ServerConfig from "../config.ts";
import * as KnownWorkspaces from "../workspace/KnownWorkspaces.ts";
import * as WorkspaceEntries from "../workspace/WorkspaceEntries.ts";
import * as WorkspaceFileSystem from "../workspace/WorkspaceFileSystem.ts";
import * as WorkspacePaths from "../workspace/WorkspacePaths.ts";
import * as StudyInvitesHttp from "./http.ts";
import * as StudyInvites from "./StudyInvites.ts";

const layerTest = StudyInvites.layer.pipe(
  Layer.provide(WorkspaceFileSystem.layer),
  Layer.provide(
    Layer.succeed(
      KnownWorkspaces.KnownWorkspaces,
      KnownWorkspaces.KnownWorkspaces.of({
        contains: () => Effect.succeed(true),
        assertContains: () => Effect.void,
      }),
    ),
  ),
  Layer.provideMerge(WorkspaceEntries.layer),
  Layer.provideMerge(WorkspacePaths.layer),
  Layer.provideMerge(ServerConfig.layerTest(process.cwd(), { prefix: "kepler-invites-" })),
  Layer.provideMerge(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer)),
);

const draft = {
  title: "Naps",
  body: "Naps helped [S1].",
  notes: "SECRET notes",
  artifact: "SECRET data",
  filename: "SECRET.csv",
  sources: [
    {
      id: "a",
      ref: 1,
      title: "Paper",
      text: "SECRET passage",
      record: {
        title: "Paper",
        authors: ["Ada"],
        date: "2021",
        doi: "10.1/a",
        abstract: "SECRET abstract",
      },
    },
  ],
};

const setup = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const cwd = yield* fs.makeTempDirectoryScoped({ prefix: "kepler-study-" });
  const data = path.join(cwd, "Kepler", "data");
  yield* fs.makeDirectory(data, { recursive: true });
  yield* fs.writeFileString(path.join(data, "draft.json"), JSON.stringify(draft));
  const invites = yield* StudyInvites.StudyInvites;
  const context = yield* Effect.context<StudyInvites.StudyInvites>();
  const { handler, dispose } = HttpRouter.toWebHandler(
    StudyInvitesHttp.layer.pipe(
      Layer.provideMerge(Layer.succeedContext(context)),
      Layer.provideMerge(NodeHttpPlatform.layer),
      Layer.provideMerge(NodeServices.layer),
    ),
    { disableLogger: true },
  );
  yield* Effect.addFinalizer(() => Effect.promise(dispose));
  const send = (credential: string | null, body?: unknown, path = STUDY_INVITE_ROUTE) =>
    Effect.promise(async () => {
      const response = await handler(
        new Request("http://host" + path, {
          method: body === undefined ? "GET" : "POST",
          headers: {
            "content-type": "application/json",
            ...(credential !== null && { [STUDY_INVITE_HEADER]: credential }),
          },
          ...(body !== undefined && { body: JSON.stringify(body) }),
        }),
      );
      return {
        status: response.status,
        text: await response.text(),
        policy: response.headers.get("content-security-policy") ?? "",
      };
    });
  return { fs, path, cwd, data, invites, send };
});

it.layer(layerTest)("StudyInvites", (it) => {
  it.effect("serves the locked space sealed off from the network and from Kepler", () =>
    Effect.gen(function* () {
      const { send } = yield* setup;
      const { status, policy } = yield* send(null, undefined, LOCKED_SPACE_ROUTE);
      assert.equal(status, 200);
      assert.include(policy, "sandbox allow-scripts; default-src 'none'");
      assert.notMatch(policy, /allow-same-origin|connect-src|https?:/u);
    }),
  );

  it.effect("shows only the manuscript and citations, and passages only when chosen", () =>
    Effect.gen(function* () {
      const { cwd, invites, send, fs, path } = yield* setup;
      const base = { cwd, name: "Bo", suggest: false };
      const plain = yield* invites.create({ ...base, passages: false });
      const seen = yield* send(plain.credential);
      assert.equal(seen.status, 200);
      assert.include(seen.text, "Naps helped [S1].");
      assert.notInclude(seen.text, "SECRET");
      assert.notInclude(seen.text, cwd);
      const rich = yield* invites.create({ ...base, passages: true });
      const passages = yield* send(rich.credential);
      assert.include(passages.text, "SECRET passage");
      assert.notMatch(passages.text, /SECRET (?:notes|data|abstract)|SECRET\.csv/u);

      const { stateDir } = yield* ServerConfig.ServerConfig;
      const store = yield* fs.readFileString(path.join(stateDir, "kepler-study-invites.json"));
      assert.notInclude(store, plain.credential.split(".")[1]!);
      assert.notInclude(JSON.stringify(yield* invites.list({ cwd })), "secretHash");
    }),
  );

  it.effect("refuses anything but a working link, before reading a body", () =>
    Effect.gen(function* () {
      const { cwd, invites, send } = yield* setup;
      const input = { title: "T", body: "B", base: "x" };
      const one = yield* invites.create({ cwd, name: "Bo", passages: false, suggest: false });
      const two = yield* invites.create({ cwd, name: "Cy", passages: false, suggest: true });
      const [id, secret] = one.credential.split(".");
      const wrong = [
        null,
        "",
        id!,
        id + ".",
        "." + secret,
        id + "." + secret + ".x",
        id + "." + two.credential.split(".")[1],
        "../../x." + secret,
      ];
      for (const credential of wrong) {
        assert.equal((yield* send(credential)).status, 403, String(credential));
        assert.equal((yield* send(credential, input)).status, 403, String(credential));
      }
      assert.equal((yield* send(null, undefined, STUDY_INVITE_ROUTE + "?" + id)).status, 403);
      // Read only.
      assert.equal((yield* send(one.credential, input)).status, 403);
      assert.equal((yield* send(two.credential, { title: 1 })).status, 400);
      assert.equal(
        (yield* send(two.credential, { ...input, body: "x".repeat(1_100_000) })).status,
        400,
      );
      yield* invites.revoke({ id: one.invite.id });
      assert.equal((yield* send(one.credential)).status, 403);
      assert.equal((yield* send(two.credential)).status, 200);
      yield* TestClock.adjust("31 days");
      assert.equal((yield* send(two.credential)).status, 403);
    }),
  );

  it.effect("keeps a suggestion apart from the manuscript and listed after the link ends", () =>
    Effect.gen(function* () {
      const { cwd, data, fs, path, invites, send } = yield* setup;
      const before = yield* fs.readFileString(path.join(data, "draft.json"));
      const { credential, invite } = yield* invites.create({
        cwd,
        name: "Bo",
        passages: false,
        suggest: true,
      });
      const input = { title: "Naps", body: "Naps may help.", base: "x" };
      assert.equal(
        (yield* send(credential, {
          ...input,
          name: "Ada",
          cwd: "/",
          id: "../draft",
          handled: true,
        })).status,
        200,
      );
      assert.equal(yield* fs.readFileString(path.join(data, "draft.json")), before);
      assert.deepEqual(yield* fs.readDirectory(path.join(data, "suggestions")), [
        invite.id + ".json",
      ]);
      const saved = yield* fs.readFileString(path.join(data, "suggestions", invite.id + ".json"));
      assert.include(saved, "Naps may help.");
      assert.include(saved, '"name":"Bo"');
      assert.include((yield* send(credential)).text, "Naps may help.");

      yield* fs.writeFileString(
        path.join(data, "suggestions", invite.id + ".json"),
        saved.replace("{", '{"handled":true,'),
      );
      assert.include((yield* send(credential)).text, '"suggestion":null');

      yield* invites.revoke({ id: invite.id });
      assert.equal((yield* send(credential, input)).status, 403);
      assert.lengthOf((yield* invites.list({ cwd })).invites, 1);
      yield* invites.revoke({ id: invite.id });
      assert.lengthOf((yield* invites.list({ cwd })).invites, 0);
    }),
  );

  it.effect("does not follow a link that leads out of the study", () =>
    Effect.gen(function* () {
      const { cwd, data, fs, path, invites, send } = yield* setup;
      const outside = yield* fs.makeTempDirectoryScoped({ prefix: "kepler-outside-" });
      yield* fs.symlink(outside, path.join(data, "suggestions"));
      const { credential } = yield* invites.create({
        cwd,
        name: "Bo",
        passages: false,
        suggest: true,
      });
      assert.equal((yield* send(credential, { title: "", body: "x", base: "" })).status, 503);
      assert.deepEqual(yield* fs.readDirectory(outside), []);
    }),
  );
});
