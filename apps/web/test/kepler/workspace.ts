import type { OrchestrationV2ProviderThread } from "@t3tools/contracts/orchestrationV2";
import { emptyDraft } from "../../src/kepler/manuscriptWorkflow";
import { MessageId, ProjectId, TurnItemId } from "@t3tools/contracts/baseSchemas";
import { ORCHESTRATION_V2_WS_METHODS } from "@t3tools/contracts/orchestrationV2";
import { WS_METHODS } from "@t3tools/contracts/rpc";
import { STUDY_INVITE_HEADER, STUDY_INVITE_ROUTE } from "@t3tools/contracts/studyInvite";
import { roomChoices, roomPrompt } from "@t3tools/client-runtime/research-room";
import * as Effect from "effect/Effect";
import { beforeAll, beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import {
  threadWithHistory,
  CLAUDE_PROVIDER,
  CODEX_PROVIDER,
  ENVIRONMENT_ID,
  PROJECT_ID,
  answerRpc,
  dispatchedCommands,
  installFakeEnvironment,
} from "../fakeEnvironment";
import { samplePdf } from "./samplePdf";
import { revisedPaper } from "./revisedPaper";
import { openApp } from "../openApp";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { useRightPanelStore } from "../../src/rightPanelStore";
import { setTogetherMode, useChatMaterial } from "../../src/kepler/chatMaterial";
import { setManuscriptProject } from "../../src/kepler/manuscriptTarget";
import { manuscriptSession } from "../../src/kepler/manuscriptSession";
import { draftFile } from "../../src/kepler/studyData";
import { studyFile } from "../../src/kepler/studyFiles";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { installStudyFolder } from "./studyFolder";
import { base64Bytes } from "../../src/lib/base64";
import { markdownFromWord, wordFromMarkdown } from "../../src/kepler/wordFile";

/** Accepts every upload under its own id without sending its bytes, until disposed. */
function acceptUploads(): Disposable {
  let count = 0;
  const answers = [
    answerRpc(WS_METHODS.attachmentsCreateUploadUrl, () =>
      Effect.succeed({
        attachmentId: "pending-" + String(++count),
        relativeUrl: "/upload",
        expiresAt: 0,
      }),
    ),
    answerRpc(WS_METHODS.assetsCreateUrl, () =>
      Effect.succeed({ relativeUrl: "/file", expiresAt: 0 }),
    ),
    answerRpc(WS_METHODS.attachmentsDelete, () => Effect.succeed({})),
  ];
  const status = vi.spyOn(XMLHttpRequest.prototype, "status", "get").mockReturnValue(200);
  const send = vi.spyOn(XMLHttpRequest.prototype, "send").mockImplementation(function (
    this: XMLHttpRequest,
  ) {
    queueMicrotask(() => this.dispatchEvent(new ProgressEvent("load")));
  });
  return {
    [Symbol.dispose]: () => {
      send.mockRestore();
      status.mockRestore();
      for (const answer of answers) answer[Symbol.dispose]();
    },
  };
}

/** Closes the pages and waits for their last save, which outlives the panel. */
async function closeManuscript() {
  const project = { environmentId: ENVIRONMENT_ID, workspaceRoot: "/workspace/render" };
  useRightPanelStore.setState({ byThreadKey: {} });
  await expect
    .element(page.getByRole("group", { name: "Manuscript pages" }))
    .not.toBeInTheDocument();
  await manuscriptSession(project as EnvironmentProject).flush();
  // An edit that is still waiting would keep the next test from reading its own draft.
  await studyFile(project as EnvironmentProject, draftFile).flush();
}

// Reuse the chat integration suite’s transport and full application boot.
export function registerResearchWorkspaceTests() {
  // A file read left unanswered by an earlier test in this file would stay pending for these.
  beforeAll(() => void installStudyFolder());
  beforeEach(() => localStorage.clear());
  it("keeps off-page sources explicit and shares only checked excerpts after filtering", async () => {
    using _environment = installFakeEnvironment([], {
      providers: [CODEX_PROVIDER, CLAUDE_PROVIDER],
    });
    const items = Array.from({ length: 42 }, (_, i) => ({
      id: "id" + i,
      ref: i + 1,
      title: "Study " + (i + 1),
      text: i === 0 ? "" : i === 41 ? "An exact quotation." : "Private excerpt " + (i + 1) + ".",
    }));
    const saved = JSON.stringify({ next: 43, items });
    using folder = installStudyFolder({ "Kepler/data/sources.json": saved });
    const launch = vi.fn(() => Effect.never);
    using _launch = answerRpc(ORCHESTRATION_V2_WS_METHODS.launchThread, launch);
    await page.viewport(1280, 850);
    await using _app = await openApp("/research");
    await page.getByRole("button", { name: "Plan a study" }).click();
    await page.getByRole("button", { name: "Select both models" }).click();
    await page.getByRole("button", { name: /^Sources/ }).click();
    const search = page.getByLabelText("Search saved sources");
    const quote = page.getByLabelText("Find exact quote");
    await expect.element(page.getByRole("checkbox", { name: /^S1 / })).toBeDisabled();
    await expect.element(page.getByRole("checkbox", { name: /^S21 / })).not.toBeInTheDocument();
    await page.getByRole("checkbox", { name: /^S2 / }).click();
    await page.getByRole("button", { name: "Next sources" }).click();
    await expect.element(page.getByRole("checkbox", { name: /^S21 / })).toBeVisible();
    await expect.element(page.getByText(/Still selected for chat outside this view/)).toBeVisible();
    await page.getByRole("button", { name: "Last page" }).click();
    await expect.element(page.getByRole("checkbox", { name: /^S42 / })).toBeVisible();
    await page.getByRole("button", { name: "First page" }).click();
    await expect.element(page.getByRole("checkbox", { name: /^S2 / })).toBeChecked();
    await quote.fill("an exact quotation.");
    await expect.element(page.getByText("No exact match")).toBeVisible();
    await quote.fill("An exact quotation.");
    await expect.element(page.getByText("An exact quotation.", { exact: true })).toBeVisible();
    await page.getByRole("checkbox", { name: /^S42 / }).click();
    await page.getByRole("button", { name: /Review selected/ }).click();
    await expect.element(quote).toHaveValue("");
    await expect.element(page.getByRole("checkbox", { name: /^S2 / })).toBeChecked();
    await page.getByRole("checkbox", { name: /^S2 / }).click();
    await page.getByRole("button", { name: "Clear filters" }).click();
    await search.fill("[S1]");
    await expect.element(page.getByRole("checkbox", { name: /^S1 / })).toBeDisabled();
    await expect.element(page.getByRole("checkbox", { name: /^S10 / })).not.toBeInTheDocument();
    await page.getByRole("button", { name: /Back to chat/ }).click();
    await page.getByRole("button", { name: "Review message" }).click();
    await expect.element(page.getByText(/An exact quotation/).last()).toBeVisible();
    await expect.element(page.getByText(/Private excerpt/)).not.toBeInTheDocument();
    expect(folder.files.get("Kepler/data/sources.json")).toBe(saved);
    expect(launch).not.toHaveBeenCalled();
  });

  it("attaches a source from a large collection by its permanent number without renumbering", async () => {
    using _environment = installFakeEnvironment([]);
    const items = Array.from({ length: 1000 }, (_, i) => ({
      id: "s" + i,
      ref: i + 2,
      title: "Survey " + i,
      text: "Excerpt " + i,
    }));
    using folder = installStudyFolder({
      "Kepler/data/sources.json": JSON.stringify({ next: 1002, items }),
    });
    await page.viewport(390, 844);
    await using _app = await openApp("/research");
    await page.getByRole("button", { name: /Manuscript studio/ }).click();
    const picker = page.getByText("Attach library source", { exact: true });
    await picker.click();
    const query = page.getByPlaceholder("Title, author, DOI, text or [S1]").last();
    await query.fill("[S999]");
    await page.getByRole("option", { name: /S999 · Survey 997/ }).click();
    await expect.poll(() => folder.json("draft.json")?.sources).toEqual([items[997]]);
    await picker.click();
    await expect.element(query).toHaveValue("");
    await query.fill("[S999]");
    await expect.element(page.getByText("No matching sources")).toBeVisible();
  });

  it("imports references only after preview and keeps duplicate and metadata-only sources out of prompts", async () => {
    using _environment = installFakeEnvironment([]);
    using folder = installStudyFolder({
      "Kepler/data/sources.json": JSON.stringify({ next: 7, items: [] }),
    });
    const launch = vi.fn(() => Effect.never);
    using _launch = answerRpc(ORCHESTRATION_V2_WS_METHODS.launchThread, launch);
    await page.viewport(390, 844);
    await using _app = await openApp("/research");
    await page.getByRole("button", { name: /^Sources/ }).click();
    await page.getByText("Import or export references").click();
    const input = page.getByLabelText("Choose a reference file");
    await input.upload([new File(["@invalid"], "bad.bib")]);
    await expect.element(page.getByText(/Could not read the file/)).toBeVisible();
    const file = new File(
      [
        JSON.stringify([
          { title: "Trial report", DOI: "10.1000/a", abstract: "Original evidence." },
          { title: "Second copy", DOI: "10.1000/A" },
          { title: "Only metadata" },
        ]),
      ],
      "zotero.json",
    );
    await input.upload([file]);
    await expect.element(page.getByRole("checkbox", { name: /Second copy/ })).not.toBeChecked();
    expect(folder.json("sources.json").next).toBe(7);
    await page.getByRole("button", { name: "Add selected references" }).click();
    await vi.waitFor(() =>
      expect(folder.json("sources.json")).toMatchObject({
        next: 9,
        items: [
          { ref: 7, text: "Original evidence." },
          { ref: 8, text: "" },
        ],
      }),
    );
    await expect.element(page.getByRole("checkbox", { name: /Trial report/ })).not.toBeChecked();
    await expect.element(page.getByRole("checkbox", { name: /Only metadata/ })).toBeDisabled();
    await expect.element(page.getByRole("button", { name: "Export RIS" })).toBeVisible();
    await input.upload([file]);
    await expect
      .element(page.getByRole("button", { name: "Add selected references" }))
      .toBeDisabled();
    await page.getByRole("button", { name: "Cancel import" }).click();
    expect(folder.json("sources.json").next).toBe(9);
    expect(launch).not.toHaveBeenCalled();
  });
  it("records a human evidence decision and excludes it after editing the manuscript", async () => {
    using _environment = installFakeEnvironment([]);
    const draft = {
      ...emptyDraft,
      body: "The mean was 4 [S8].",
      sources: [{ id: "s", ref: 8, title: "Trial", text: "The mean was 4." }],
    };
    const entry = { id: "audit", at: "2026-01-01T00:00:00Z", task: "Audit my study" };
    const job = {
      id: "audit",
      label: "Reviewer",
      key: "test",
      role: "Methods",
      answer: "Check the data.",
    };
    using folder = installStudyFolder({
      "Kepler/data/draft.json": JSON.stringify(draft),
      "Kepler/data/reviews.json": JSON.stringify({ items: [entry] }),
      "Kepler/data/reviews/audit.json": JSON.stringify({
        ...entry,
        draft,
        checked: [],
        decisions: [],
        rounds: [{ at: entry.at, stage: "review", jobs: [job] }],
      }),
    });
    await page.viewport(390, 844);
    await using _app = await openApp("/research");
    await page.getByRole("button", { name: /Manuscript studio/ }).click();
    await page
      .getByText(/Citation check ·/)
      .first()
      .click();
    await page.getByRole("button", { name: "Assess this claim" }).click();
    const verdict = page.getByRole("button", { name: "Contradicted", exact: true });
    await expect.element(verdict).toBeDisabled();
    await page.getByLabelText("Reason for assessment").fill("Recheck row 4");
    await verdict.click();
    await vi.waitFor(() =>
      expect(folder.json("reviews/audit.json").assessments[0].reason).toBe("Recheck row 4"),
    );
    await expect.element(page.getByText(/human assessments need resolution/)).toBeVisible();
    await page.getByLabelText("Manuscript text").fill("The mean was 5 [S8].");
    await expect.element(page.getByText(/assessments no longer count/)).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Assess this claim" })).toBeVisible();
  });
  it("lists a reviewer's criticisms, shows the passage and records a response to one of them", async () => {
    using _environment = installFakeEnvironment([]);
    const draft = { ...emptyDraft, body: "Opening text. The mean was 4 in both groups." };
    const entry = { id: "audit", at: "2026-01-01T00:00:00Z", task: "Audit my study" };
    const answer =
      "Two problems.\n\n```kepler-findings\n" +
      JSON.stringify([
        { title: "No spread given", severity: "major", quote: "The mean was 4" },
        { title: "Invented quote", severity: "minor", quote: "The median was 9" },
      ]) +
      "\n```";
    const job = { id: "audit", label: "Reviewer", key: "test", role: "Methods", answer };
    using folder = installStudyFolder({
      "Kepler/data/draft.json": JSON.stringify(draft),
      "Kepler/data/reviews.json": JSON.stringify({ items: [entry] }),
      "Kepler/data/reviews/audit.json": JSON.stringify({
        ...entry,
        draft,
        checked: [],
        decisions: [],
        rounds: [{ at: entry.at, stage: "review", jobs: [job] }],
      }),
    });
    await using _app = await openApp("/research");
    await page.getByRole("button", { name: /Manuscript studio/ }).click();
    await page.getByRole("button", { name: /Methods · R1\.1 No spread given/ }).click();
    await expect
      .element(page.getByText(/This quote is not in the reviewed manuscript/))
      .toBeVisible();
    await page.getByRole("button", { name: "Respond", exact: true }).first().click();
    await page.getByLabelText("Your response").fill("Added the standard deviation.");
    await page.getByRole("button", { name: "Fixed", exact: true }).click();
    await vi.waitFor(() =>
      expect(folder.json("reviews/audit.json").decisions[0]).toMatchObject({
        findingId: "R1.1",
        finding: "No spread given",
        action: "Resolved",
      }),
    );
    await page.getByRole("button", { name: "Show in draft" }).click();
    const editor = page.getByLabelText("Manuscript text");
    await expect.element(editor).toHaveFocus();
    const box = editor.element() as HTMLTextAreaElement;
    await vi.waitFor(() =>
      expect(box.value.slice(box.selectionStart, box.selectionEnd)).toBe("The mean was 4"),
    );
  });
  it("reopens an earlier review, records a response there and returns to the latest", async () => {
    using _environment = installFakeEnvironment([]);
    const draft = { ...emptyDraft, body: "The mean was 4." };
    const review = (id: string, task: string, at: string) => ({
      entry: { id, at, task },
      study: {
        id,
        at,
        task,
        draft,
        checked: [],
        decisions: [],
        rounds: [
          {
            at,
            stage: "review",
            jobs: [
              { id: id + "-a", label: "Reviewer", key: "k", role: task, answer: "Look again" },
            ],
          },
        ],
      },
    });
    const old = review("old", "Audit my study", "2026-01-01T00:00:00Z");
    const recent = review("new", "Prepare for submission", "2026-01-02T00:00:00Z");
    using folder = installStudyFolder({
      "Kepler/data/draft.json": JSON.stringify(draft),
      "Kepler/data/reviews.json": JSON.stringify({ items: [recent.entry, old.entry] }),
      "Kepler/data/reviews/old.json": JSON.stringify(old.study),
      "Kepler/data/reviews/new.json": JSON.stringify(recent.study),
    });
    await using _app = await openApp("/research");
    await page.getByRole("button", { name: /Manuscript studio/ }).click();
    await page.getByRole("button", { name: /2 · Review/ }).click();
    await expect.element(page.getByText("Human sign-off")).toBeVisible();
    await page.getByText("Review history · 2").click();
    await expect.element(page.getByText("1 open findings").first()).toBeVisible();
    await page.getByRole("button", { name: "Open review" }).click();
    await expect.element(page.getByText("Earlier review", { exact: true })).toBeVisible();
    await expect.element(page.getByText("Human sign-off")).not.toBeInTheDocument();
    await page.getByText("Respond to this report").click();
    await page.getByLabelText("Your response").fill("Checked again.");
    await page.getByRole("button", { name: "Fixed", exact: true }).click();
    await vi.waitFor(() => expect(folder.json("reviews/old.json").decisions).toHaveLength(1));
    expect(folder.json("reviews/new.json").decisions).toHaveLength(0);
    await page.getByRole("button", { name: "Back to latest review" }).click();
    await expect.element(page.getByText("Latest review", { exact: true })).toBeVisible();
    await expect.element(page.getByText("Human sign-off")).toBeVisible();
  });
  it("screens a PubMed export with two reviewers, settles a disagreement and counts the flow", async () => {
    using _environment = installFakeEnvironment([]);
    using folder = installStudyFolder();
    const launch = vi.fn(() => Effect.never);
    using _launch = answerRpc(ORCHESTRATION_V2_WS_METHODS.launchThread, launch);
    const entry = (pmid: string, title: string, doi: string) =>
      `PMID- ${pmid}\nTI  - ${title}\nFAU - Berg, Ada\nDP  - 2021 Mar\nLID - ${doi} [doi]\nAB  - Abstract of\n      ${title}\n`;
    const results = new File(
      [
        [
          entry("1", "Naps and recall", "10.1/a"),
          entry("2", "Mice and mazes", "10.1/b"),
          entry("3", "Naps and recall", "10.1/A"),
        ].join("\n"),
      ],
      "results.nbib",
    );
    const button = (name: string | RegExp) => page.getByRole("button", { name, exact: true });
    await using _app = await openApp("/research");
    await page.getByRole("button", { name: /^Sources/ }).click();
    await button("Screen papers for a systematic review").click();
    await page.getByLabelText("Your name").fill("Ada");
    await button("Continue").click();
    await page.getByLabelText("Database", { exact: true }).fill("PubMed");
    await page.getByLabelText("Exact search").fill("nap* AND recall");
    await page.getByLabelText("Results reported (optional)").fill("4");
    await page.getByLabelText("Choose the exported results").upload(results);
    await expect.element(page.getByText("Search results added.")).toBeVisible();
    await expect.element(page.getByText(/reported a different number/)).toBeVisible();
    expect(folder.json("screening/records-1.json").items[2].duplicateOf).toBe("R1");

    await button("Titles and abstracts · 2").click();
    await expect.element(page.getByText("Abstract of Naps and recall")).toBeVisible();
    await button("Keep").click();
    await button("Undo last decision · R1").click();
    await button("Keep").click();
    await button("Exclude").click();
    await expect.element(page.getByText(/Other reviewers still have papers/)).toBeVisible();

    await button("Change").click();
    await page.getByLabelText("Your name").fill("Bo");
    await button("Continue").click();
    await button("Titles and abstracts · 2").click();
    // The first reviewer's choice stays hidden until both have decided.
    await expect.element(page.getByText(/^Ada/)).not.toBeInTheDocument();
    await button("Exclude").click();
    await button("Exclude").click();
    await button("Disagreements · 1").click();
    await expect.element(page.getByText("Ada · Keep")).toBeVisible();
    await page.getByLabelText(/Why you decided this/).fill("Fits the criteria");
    await button("Keep").click();
    await expect.element(page.getByText(/No disagreements to settle/)).toBeVisible();
    await button("Full texts · 1").click();
    await button("Include in the review").click();
    await button("Change").click();
    await button("Ada").click();
    await button("Full texts · 1").click();
    await button("Include in the review").click();

    await button("Study flow").click();
    await expect.element(page.getByText(/Every record has a final decision/)).toBeVisible();
    for (const [box, total] of [
      ["Records identified", 3],
      ["Duplicate records removed", 1],
      ["Records screened", 2],
      ["Records excluded", 1],
      ["Reports sought for retrieval", 1],
      ["Reports included", 1],
    ] as const)
      await expect
        .element(page.getByRole("row", { name: new RegExp("^" + box + " " + total + "$") }))
        .toBeVisible();
    const diagram = page.getByRole("img", { name: /PRISMA flow diagram/ }).element();
    const svg = decodeURIComponent((diagram as HTMLImageElement).src);
    expect(svg).toContain("Records identified (n = 3)");
    expect(svg).toContain("Reports included (n = 1)");
    expect(svg).not.toContain("DRAFT");
    expect((diagram as HTMLImageElement).naturalWidth).toBeGreaterThan(600);
    const saved = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    await button("Download the diagram (PNG)").click();
    // Drawing the large picture can take more than a second on a busy computer.
    await vi.waitFor(
      () =>
        expect(saved.mock.contexts.map((link) => (link as HTMLAnchorElement).download)).toEqual([
          "Kepler-prisma-flow.png",
        ]),
      { timeout: 8_000 },
    );
    saved.mockRestore();
    await button("Add included papers to Sources · 1").click();
    await vi.waitFor(() =>
      expect(folder.json("sources.json").items).toMatchObject([
        { ref: 1, record: { doi: "10.1/a" } },
      ]),
    );
    await button("All records").click();
    await page.getByText(/R3 · Naps and recall/).click();
    await button("Not a duplicate").click();
    await button("Titles and abstracts · 1").click();
    expect(folder.json("screening.json").settled.title.R1).toMatchObject({
      by: "Bo",
      note: "Fits the criteria",
    });
    expect(launch).not.toHaveBeenCalled();
  });
  it("collects data and bias judgements and needs a second person to check them", async () => {
    using _environment = installFakeEnvironment([]);
    const record = { title: "Naps", doi: "", date: "2021", abstract: "", url: "", authors: [] };
    const vote = { R1: { choice: "include", at: "t" } };
    using folder = installStudyFolder({
      "Kepler/data/screening.json": JSON.stringify({
        nextRecord: 2,
        nextFile: 2,
        criteria: "",
        reasons: ["Wrong population"],
        needed: 2,
        reviewers: ["Ada", "Bo"],
        searches: [
          {
            id: "s",
            source: "PubMed",
            query: "",
            date: "2026-01-01",
            found: 1,
            files: [1],
            skipped: 0,
          },
        ],
        settled: { title: {}, full: {} },
        fields: ["Sample size"],
      }),
      "Kepler/data/screening/records-1.json": JSON.stringify({
        items: [{ id: "R1", search: "s", record }],
      }),
      "Kepler/data/screening/votes-1.json": JSON.stringify({ title: vote, full: vote }),
      "Kepler/data/screening/votes-2.json": JSON.stringify({ title: vote, full: vote }),
    });
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    await using _app = await openApp("/research");
    await page.getByRole("button", { name: /^Sources/ }).click();
    await button("Screen papers for a systematic review").click();
    await button("Ada").click();
    await button("Data and bias").click();
    await expect.element(page.getByText("Not started")).toBeVisible();
    await button("Open").click();
    await page.getByLabelText("Sample size", { exact: true }).fill("84");
    await page.getByLabelText("Quote and page for Sample size").fill("84 adults, p. 2");
    const domains = [
      "Randomization process",
      "Deviations from intended interventions",
      "Missing outcome data",
      "Measurement of the outcome",
      "Selection of the reported result",
      "Overall",
    ];
    for (const domain of domains) {
      await page
        .getByRole("combobox", { name: domain, exact: true })
        .selectOptions(domain === "Missing outcome data" ? "High" : "Low");
      await page.getByLabelText("Reason for " + domain).fill("p. 4");
    }
    await expect.element(page.getByText(/milder than the worst domain/)).toBeVisible();
    await page.getByRole("combobox", { name: "Overall", exact: true }).selectOptions("High");
    await expect.element(page.getByText(/milder than the worst/)).not.toBeInTheDocument();
    await expect.element(button("I compared this with the paper")).toBeDisabled();
    await button("Change").click();
    await button("Bo").click();
    await button("Data and bias").click();
    await expect.element(page.getByText("Ready for a second person to check")).toBeVisible();
    await button("Open").click();
    await button("I compared this with the paper").click();
    await vi.waitFor(() =>
      expect(folder.json("screening/data-R1.json")).toMatchObject({
        by: "Ada",
        checked: { by: "Bo" },
        values: { "Sample size": { value: "84", quote: "84 adults, p. 2" } },
      }),
    );
    await page.getByLabelText("Sample size", { exact: true }).fill("85");
    await vi.waitFor(() => expect(folder.json("screening/data-R1.json").checked).toBeUndefined());

    await page.getByRole("button", { name: /Manuscript studio/ }).click();
    await page.getByRole("button", { name: /3 · Export/ }).click();
    using download = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    using urls = vi.spyOn(URL, "createObjectURL");
    const exportZip = button("Export private review ZIP");
    await exportZip.click();
    await expect.poll(() => download.mock.calls.length).toBe(1);
    const zip = urls.mock.calls.at(-1)?.[0] as Blob;
    const { default: JSZip } = await import("jszip");
    const saved = await JSZip.loadAsync(await zip.arrayBuffer());
    expect(await saved.file("screening/extracted-data.csv")!.async("string")).toContain("85");
    expect(JSON.parse(await saved.file("screening/data-R1.json")!.async("string"))).toEqual(
      folder.json("screening/data-R1.json"),
    );
    await page.getByLabelText("Choose review ZIP").upload([new File([zip], "study.zip")]);
    await expect.element(page.getByText(/File checksums match/)).toBeVisible();
    folder.files.delete("Kepler/data/screening/records-1.json");
    await exportZip.click();
    await expect.element(page.getByText(/systematic review files are missing/)).toBeVisible();
    expect(download).toHaveBeenCalledTimes(1);
  });
  it("combines finished papers in a forest plot and names the ones it leaves out", async () => {
    using _environment = installFakeEnvironment([]);
    const ids = ["R1", "R2", "R3"];
    const vote = Object.fromEntries(ids.map((id) => [id, { choice: "include", at: "t" }]));
    const bias = Object.fromEntries(
      [
        "Randomization process",
        "Deviations from intended interventions",
        "Missing outcome data",
        "Measurement of the outcome",
        "Selection of the reported result",
        "Overall",
      ].map((domain) => [domain, { level: "Low", reason: "p. 4" }]),
    );
    const done = {
      values: { "Sample size": { value: "84", quote: "" } },
      bias: { "RoB 2": bias },
      by: "Ada",
      at: "t",
    };
    using folder = installStudyFolder({
      "Kepler/data/screening.json": JSON.stringify({
        nextRecord: 4,
        nextFile: 2,
        criteria: "",
        reasons: ["Wrong population"],
        needed: 1,
        reviewers: ["Ada"],
        searches: [
          { id: "s", source: "PubMed", query: "", date: "", found: 3, files: [1], skipped: 0 },
        ],
        settled: { title: {}, full: {} },
        fields: ["Sample size"],
      }),
      "Kepler/data/screening/records-1.json": JSON.stringify({
        items: ids.map((id) => ({
          id,
          search: "s",
          record: { title: "Trial " + id, doi: "", date: "", abstract: "", url: "", authors: [] },
        })),
      }),
      "Kepler/data/screening/votes-1.json": JSON.stringify({ title: vote, full: vote }),
      "Kepler/data/screening/data-R1.json": JSON.stringify(done),
      "Kepler/data/screening/data-R2.json": JSON.stringify({
        ...done,
        effect: { estimate: "0.50", low: "0.25", high: "1.00" },
      }),
      "Kepler/data/screening/data-R3.json": JSON.stringify(done),
    });
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    await using _app = await openApp("/research");
    await page.getByRole("button", { name: /^Sources/ }).click();
    await button("Screen papers for a systematic review").click();
    await button("Ada").click();
    await button("Data and bias").click();
    await expect.element(button("Open").first()).toBeVisible();
    expect(document.body.textContent).not.toContain("Combined result");
    await page.getByText("What to collect").click();
    await page.getByLabelText("Combine results across papers").selectOptions("ratio");
    await expect.element(page.getByText(/At least two finished papers/)).toBeVisible();
    await button("Open").first().click();
    await page.getByLabelText("Estimate", { exact: true }).fill("0,5");
    await expect.element(page.getByText(/Enter all three as plain numbers/)).toBeVisible();
    await page.getByLabelText("Estimate", { exact: true }).fill("0.50");
    await page.getByLabelText("95% interval, from").fill("0.25");
    await page.getByLabelText("95% interval, to").fill("1.00");
    await vi.waitFor(() =>
      expect(folder.json("screening/data-R1.json").effect).toEqual({
        estimate: "0.50",
        low: "0.25",
        high: "1.00",
      }),
    );
    await button("Back to included papers").click();
    await expect.element(page.getByRole("img", { name: /Forest plot of 2 papers/ })).toBeVisible();
    // Two equal results: 0.5 with t(1) = 12.7 in place of 1.96 and a standard error of 0.25, as metafor gives.
    await expect.element(page.getByText("0.50 [0.02, 12.0], from 2 papers")).toBeVisible();
    await expect.element(page.getByText(/^Not included, .*: R3$/)).toBeVisible();
    await page.getByText("What to collect").click();
    await page.getByLabelText("Combine results across papers").selectOptions("");
    await expect.element(page.getByText(/^Not included/)).not.toBeInTheDocument();
    expect(folder.json("screening/data-R1.json").effect.estimate).toBe("0.50");
  });
  it("checks a CSV locally and never drops repeated visits or launches an AI", async () => {
    using _environment = installFakeEnvironment([], { providers: [] });
    using _folder = installStudyFolder();
    const launch = vi.fn(() => Effect.never);
    using _launch = answerRpc(ORCHESTRATION_V2_WS_METHODS.launchThread, launch);
    await page.viewport(390, 844);
    await using _app = await openApp("/research");
    await page.getByRole("button", { name: /Manuscript studio/ }).click();
    await page.getByText("Analysis data").click();
    const input = page.getByLabelText("Analysis file");
    const text = 'id,score,group\n01,3,"A,B"\n1,,X\n01,NA,X\n01,3,"A,B"';
    await input.upload([new File([text], "visits.csv")]);
    await expect.element(page.getByText("Data records · 4")).toBeVisible();
    await expect.element(page.getByText("Exact repeats beyond the first · 1")).toBeVisible();
    await page.getByLabelText("Identifier column").selectOptions("id");
    await expect.element(page.getByText("Records sharing an ID · 3")).toBeVisible();
    await vi.waitFor(() => expect(_folder.json("draft.json")).toMatchObject({ artifact: text }));
    await input.upload([new File(["id,score\n1,2\n3"], "bad.csv")]);
    await expect.element(page.getByText(/Data record 2 has a different/)).toBeVisible();
    await expect.element(page.getByText("Records sharing an ID · 3")).not.toBeInTheDocument();
    expect(launch).not.toHaveBeenCalled();
  });
  it("runs a script that cannot reach the network and compares its numbers with the manuscript", async () => {
    using _environment = installFakeEnvironment([]);
    const draft = {
      ...emptyDraft,
      title: "Naps",
      body: "Recall rose by 2.5 points. The rate was 41%.",
    };
    using folder = installStudyFolder({ "Kepler/data/draft.json": JSON.stringify(draft) });
    // Stands in for Pyodide. It tries each way out that a script would have.
    const runtime = `
      const files = new Map();
      export const loadPyodide = async () => ({
        loadedPackages: {}, loadPackage: async () => {}, setStderr() {},
        setStdout: ({ batched }) => (globalThis.print = batched),
        FS: { mkdirTree() {}, chdir() {}, writeFile: (name, bytes) => files.set(name, bytes), readdir: () => [] },
        runPython: (code) => (code.includes("sys.version") ? "3" : { toJs: () => [] }),
        runPythonAsync: async (script) => {
          delete self.fetch;
          const tries = {
            fetch: () => fetch("${window.location.origin}/leak", { mode: "no-cors" }),
            import: () => import("${window.location.origin}/leak.js"),
            socket: () => new Promise((ok, no) => {
              const socket = new WebSocket("${window.location.origin.replace("http", "ws")}/leak");
              socket.onopen = ok;
              socket.onerror = no;
            }),
            storage: () => new Promise((ok) => ok(indexedDB.open("x"))),
          };
          for (const [name, attempt] of Object.entries(tries))
            print(name + " " + (await attempt().then(() => "REACHED", () => "blocked")));
          print("sees " + [...files.keys()].join(",") + " difference 2.4983 " + script.length);
        },
      });`;
    const tar = (entries: Record<string, string>) => {
      const parts = Object.entries(entries).flatMap(([name, text]) => {
        const bytes = new TextEncoder().encode(text);
        const head = new Uint8Array(512);
        const put = (value: string, at: number) => head.set(new TextEncoder().encode(value), at);
        put("package/" + name, 0);
        put(bytes.length.toString(8).padStart(11, "0"), 124);
        put("0", 156);
        return [head, bytes, new Uint8Array((512 - (bytes.length % 512)) % 512)];
      });
      return new Response(
        new Blob([...parts, new Uint8Array(1024)])
          .stream()
          .pipeThrough(new CompressionStream("gzip")),
      );
    };
    const real = window.fetch;
    const fetching = vi.spyOn(window, "fetch").mockImplementation((input, init) => {
      if (typeof input !== "string" || !input.startsWith("https://registry.npmjs.org/pyodide/"))
        return real(input, init);
      expect(init?.integrity).toMatch(/^sha512-/u);
      return Promise.resolve(
        tar({
          "pyodide.mjs": runtime,
          "pyodide.asm.mjs": "export default 1;",
          "pyodide-lock.json": '{"packages":{}}',
        }),
      );
    });
    try {
      await page.viewport(1280, 900);
      await using _app = await openApp("/research");
      await page.getByRole("button", { name: /Manuscript studio/ }).click();
      await page.getByRole("button", { name: "2 · Review" }).click();
      await page.getByText("Run my script in a locked space").click();
      await page
        .getByLabelText("Script and data files")
        .upload([new File(["print(1)"], "main.py"), new File(["a,b"], "data.csv")]);
      await page.getByRole("button", { name: "Run script" }).click();
      const output = page.getByLabelText("Script output");
      await expect
        .element(output)
        .toHaveTextContent(
          "fetch blocked import blocked socket blocked storage blocked sees main.py,data.csv difference 2.4983 8",
        );
      await expect.element(page.getByText(/^1 of 2 numbers/u)).toBeVisible();
      expect(folder.json("script-runs.json").items[0]).toMatchObject({
        main: "main.py",
        error: null,
        files: [
          { name: "main.py", size: 8 },
          { name: "data.csv", size: 3 },
        ],
      });
      expect(document.querySelector("iframe")).toBeNull();
      // A confirmed result is asked for again once the data behind it changed.
      await page.getByText(/^Sentences with numbers from this output/u).click();
      await page.getByRole("button", { name: "I checked this result" }).click();
      await expect.element(page.getByText(/^You checked this/u)).toBeVisible();
      await expect.element(page.getByText(/^Results to check again/u)).not.toBeInTheDocument();
      await page.getByLabelText("Script and data files").upload(new File(["a,c"], "data.csv"));
      await page.getByRole("button", { name: "Run script" }).click();
      await expect
        .element(page.getByText(/prints the same numbers, but these files changed: data\.csv/u))
        .toBeVisible();
      await page.getByRole("button", { name: "1 · Draft" }).click();
      await page.getByRole("button", { name: "Show results" }).click();
      await page.getByText(/^Sentences with numbers from this output/u).click();
      await page.getByRole("button", { name: "I checked this result" }).click();
      await expect.element(page.getByText(/^Results to check again/u)).not.toBeInTheDocument();
      expect(folder.json("script-runs.json").checks).toHaveLength(1);
    } finally {
      fetching.mockRestore();
    }
  });

  it("keeps PDF text in the study folder and reads scanned pages on this computer", async () => {
    using _environment = installFakeEnvironment([]);
    const lost = {
      title: "lost.pdf",
      at: "2026-12-20T12:00:00.000Z",
      blank: 0,
      parts: 1,
      bytes: 9,
    };
    using folder = installStudyFolder({
      "Kepler/data/papers.json": JSON.stringify({ items: [{ ...lost, id: "lost", pages: 2 }] }),
    });
    // Text an earlier version kept in this browser only.
    const scope = "kepler:sources:v1:" + ENVIRONMENT_ID + ":" + PROJECT_ID;
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("kepler-papers", 1);
      request.onupgradeneeded = () =>
        request.result
          .createObjectStore("papers", { keyPath: ["scope", "id"] })
          .createIndex("scope", "scope");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    db.transaction("papers", "readwrite")
      .objectStore("papers")
      .put({ scope, id: "old", title: "old.pdf", pages: ["Earlier words"] });
    // Stands in for the reader. It checks that it was given an upright picture.
    const engine = `var TesseractCore = async () => {
      const files = new Map();
      return {
        FS: { writeFile: (name, bytes) => files.set(name, bytes) },
        TessBaseAPI: class {
          Init() { return 0; }
          SetImageFile(orientation, angle) { return orientation === 1 && angle === 0 ? 0 : 1; }
          Recognize() {}
          GetUTF8Text() { return "Words from a " + (String.fromCharCode(...files.get("/input").slice(0, 2)) === "P5" ? "picture" : "?"); }
          MeanTextConf() { return 87; }
        },
      };
    };`;
    const real = window.fetch;
    const fetching = vi.spyOn(window, "fetch").mockImplementation((input, init) => {
      if (typeof input !== "string" || !input.startsWith("https://cdn.jsdelivr.net/"))
        return real(input, init);
      expect(init?.integrity).toMatch(/^sha256-/u);
      return Promise.resolve(
        input.endsWith(".gz")
          ? new Response(new Blob(["x"]).stream().pipeThrough(new CompressionStream("gzip")))
          : new Response(engine),
      );
    });
    using _confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    try {
      await page.viewport(1280, 900);
      await using _app = await openApp("/research");
      await page.getByRole("button", { name: /^Sources/ }).click();
      await expect.poll(() => folder.json("papers.json").items.length).toBe(2);
      await page.getByText(/^Search local PDFs/u).click();
      await page.getByLabelText("Search pages").fill("earlier");
      await expect.element(page.getByText(/^old\.pdf · 1\/1/u)).toBeVisible();
      await expect.element(page.getByText(/^lost\.pdf/u)).not.toBeInTheDocument();
      await page.getByLabelText("Search pages").fill("");
      await page.getByText(/^lost\.pdf/u).click();
      await expect.element(page.getByText(/missing or damaged/)).toBeVisible();
      await page.getByLabelText("Read lost.pdf again").upload([samplePdf("")]);
      await expect.element(page.getByText(/^lost\.pdf · 2\/2/u)).toBeVisible();
      await page.getByText(/^lost\.pdf/u).click();
      await expect.element(page.getByText(/Pages without text: 1\./)).toBeVisible();
      page.getByRole("button", { name: "Read the scans" }).element().focus();
      await userEvent.keyboard("{Enter}");
      await expect
        .poll(() => folder.json("papers.json").items[1])
        .toMatchObject({ title: "lost.pdf", pages: 2, blank: 0, scanned: { 2: 87 } });
      const { id } = folder.json("papers.json").items[1];
      expect(atob(folder.files.get("Kepler/data/papers/" + id + ".pdf")!)).toMatch(/^%PDF/u);
      expect(folder.json("papers/" + id + "-1.json")).toEqual([
        "First result",
        "Words from a picture",
      ]);
      await page.getByLabelText("Search pages").fill("words picture");
      await page.getByText(/^lost\.pdf · 1\/2/u).click();
      await expect.element(page.getByText(/about 87% sure/)).toBeVisible();
      page.getByRole("button", { name: "Save page as excerpt" }).element().focus();
      await userEvent.keyboard("{Enter}");
      await expect
        .poll(() => folder.json("sources.json")?.items[0])
        .toMatchObject({
          title: "lost.pdf · p. 2 · read from a scan",
          text: "Words from a picture",
        });
      page.getByRole("button", { name: "Remove PDF index" }).element().focus();
      await userEvent.keyboard("{Enter}");
      await expect.poll(() => folder.json("papers/" + id + "-1.json")).toEqual([]);
      expect(folder.json("papers.json").items).toHaveLength(1);
      expect(document.querySelector("iframe")).toBeNull();
      const left = db.transaction("papers").objectStore("papers").count();
      await expect.poll(() => left.readyState === "done" && left.result).toBe(0);
    } finally {
      fetching.mockRestore();
      db.close();
    }
  });

  it("lets a coauthor suggest text that only the owner can bring into the study", async () => {
    using _environment = installFakeEnvironment([]);
    const at = "2026-12-20T12:00:00.000Z";
    const draft = { ...emptyDraft, title: "Naps", body: "Naps helped.", notes: "Mine" };
    const file = "Kepler/data/suggestions/i1.json";
    const suggested = {
      title: "Naps",
      body: "Naps may help.\n\nSleep matters.",
      base: "r",
      name: "Bo",
      at,
    };
    using folder = installStudyFolder({
      "Kepler/data/draft.json": JSON.stringify(draft),
      [file]: JSON.stringify(suggested),
    });
    const invite = {
      id: "i1",
      name: "Bo",
      passages: false,
      suggest: true,
      createdAt: at,
      expiresAt: "2999-01-01T00:00:00.000Z",
      suggestedAt: at,
    };
    let invites = [invite];
    const create = vi.fn((input: unknown) => {
      const { cwd: _cwd, ...rest } = input as { cwd: string; name: string };
      const next = { ...invite, ...rest, id: "i2", suggestedAt: null as unknown as string };
      invites = [...invites, next];
      return Effect.succeed({ invite: next, credential: "i2.secret" });
    });
    const revoke = vi.fn(() => {
      invites = invites.filter(({ id }) => id !== "i2");
      return Effect.void;
    });
    using _list = answerRpc(WS_METHODS.studyInviteList, () => Effect.succeed({ invites }));
    using _create = answerRpc(WS_METHODS.studyInviteCreate, create);
    using _revoke = answerRpc(WS_METHODS.studyInviteRevoke, revoke);
    await page.viewport(1280, 900);
    await using _app = await openApp("/research");
    await page.getByRole("button", { name: /Manuscript studio/ }).click();
    const suggestion = page.getByLabelText("Suggestion from Bo");
    await expect.element(suggestion).toBeVisible();
    await expect.element(suggestion.getByRole("button", { name: "Use this text" })).toBeDisabled();
    await suggestion.getByRole("button", { name: "Compare" }).click();
    await suggestion.getByRole("button", { name: "Decide one by one" }).click();
    await suggestion.getByRole("button", { name: /^Change 2: add/ }).click();
    await expect.element(suggestion.getByText("Using 1 of 2 changes")).toBeVisible();
    await suggestion.getByRole("button", { name: "Use chosen changes" }).click();
    await expect.element(page.getByLabelText("Manuscript text")).toHaveValue("Naps may help.");
    await expect.element(suggestion).not.toBeInTheDocument();
    await expect
      .poll(() => folder.json("draft.json"))
      .toMatchObject({
        body: "Naps may help.",
        notes: "Mine",
      });
    expect(folder.json("versions/1.json").body).toBe("Naps helped.");
    expect(folder.json("suggestions/i1.json").handled).toBe(true);

    await page.getByRole("button", { name: "Share", exact: true }).click();
    // The test page is on localhost, which no other computer can open.
    await expect.element(page.getByText(/Other computers cannot reach this one yet/)).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Make a link" })).not.toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();
    await page.getByRole("button", { name: "Remove access for Bo" }).click();
    expect(revoke).toHaveBeenCalledOnce();
  });

  it("shows an invited coauthor the manuscript and sends only their text", async () => {
    using _environment = installFakeEnvironment([]);
    const at = "2026-12-20T12:00:00.000Z";
    let status = 200;
    const sent: unknown[] = [];
    const real = window.fetch;
    const fetching = vi.spyOn(window, "fetch").mockImplementation((input, init) => {
      if (input !== STUDY_INVITE_ROUTE) return real(input, init);
      expect(new Headers(init?.headers).get(STUDY_INVITE_HEADER)).toBe("i1.secret");
      if (status !== 200) return Promise.resolve(Response.json({}, { status }));
      if (init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as object;
        sent.push(body);
        return Promise.resolve(Response.json({ ...body, name: "Bo", at }));
      }
      return Promise.resolve(
        Response.json({
          name: "Bo",
          suggest: true,
          expiresAt: "2026-12-30T12:00:00.000Z",
          revision: "r2",
          draft: {
            title: "Naps",
            body: "Naps helped [S1].",
            sources: [{ id: "a", ref: 1, title: "Paper", text: "" }],
          },
          suggestion: null,
        }),
      );
    });
    window.history.replaceState(null, "", window.location.pathname + "#i1.secret");
    try {
      await page.viewport(390, 844);
      await using _app = await openApp("/study");
      await expect.element(page.getByRole("heading", { name: "Naps" })).toBeVisible();
      expect(window.location.hash).toBe("");
      await expect.element(page.getByText("[S1] Paper")).toBeVisible();
      const send = page.getByRole("button", { name: "Send suggestion" });
      await expect.element(send).toBeDisabled();
      const text = page.getByLabelText("Manuscript text");
      await text.fill("Naps may help [S1].");
      await send.click();
      await expect.element(page.getByText(/^Sent\./)).toBeVisible();
      expect(sent).toEqual([{ title: "Naps", body: "Naps may help [S1].", base: "r2" }]);
      status = 403;
      await text.fill("Unsent");
      await send.click();
      await expect.element(page.getByText(/this link has ended/)).toBeVisible();
      await expect.element(text).toHaveValue("Unsent");
    } finally {
      fetching.mockRestore();
      sessionStorage.removeItem("kepler:study-invite");
    }
  });

  it("makes a coauthor copy without private parts that opens as its own study", async () => {
    using _environment = installFakeEnvironment([]);
    const record = {
      platform: "PubMed",
      identifier: "1",
      url: "",
      title: "Paper",
      authors: ["Ada"],
      date: "2021",
      doi: "10.1/a",
      version: "",
      files: [],
      abstract: "SECRET abstract",
      imported: "",
      via: "",
    };
    const sources = [
      { id: "a", ref: 1, title: "Paper", text: "SECRET passage", record, extra: "SECRET field" },
    ];
    const draft = {
      ...emptyDraft,
      title: "Sleep: a trial",
      body: "Naps helped [S1].",
      notes: "SECRET notes",
      artifact: "SECRET,data",
      filename: "SECRET.csv",
      sources,
      unnamed: "SECRET field",
      later: ["SECRET comment"],
    };
    const review = {
      id: "audit",
      at: "2026-01-01T00:00:00Z",
      task: "Audit my study",
      draft,
      rounds: [
        {
          stage: "review",
          at: "t",
          jobs: [
            { id: "job", label: "Reviewer", key: "k", role: "Methods", answer: "SECRET view" },
          ],
        },
      ],
      decisions: [],
      checked: [],
    };
    const { id, at, task } = review;
    using folder = installStudyFolder({
      "Kepler/data/draft.json": JSON.stringify(draft),
      "Kepler/data/sources.json": JSON.stringify({
        next: 3,
        items: [...sources, { id: "b", ref: 2, title: "SECRET thought", text: "SECRET" }],
      }),
      "Kepler/data/reviews.json": JSON.stringify({ items: [{ id, at, task }] }),
      "Kepler/data/reviews/audit.json": JSON.stringify(review),
      "Kepler/data/discussion.json": JSON.stringify({ current: null, note: "SECRET talk" }),
    });
    const { default: JSZip } = await import("jszip");
    using click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    using urls = vi.spyOn(URL, "createObjectURL");
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    const copy = async () => {
      const before = click.mock.calls.length;
      await button("Download the copy").click();
      await expect.poll(() => click.mock.calls.length).toBe(before + 1);
      const blob = urls.mock.calls.at(-1)?.[0] as Blob;
      const zip = await JSZip.loadAsync(await blob.arrayBuffer());
      const names = Object.values(zip.files).filter((file) => !file.dir);
      return new Map(
        await Promise.all(
          names.map(async (file) => [file.name, await file.async("string")] as const),
        ),
      );
    };
    let shared: Map<string, string>;
    {
      await using _app = await openApp("/research");
      await button("Share").click();
      shared = await copy();
      expect([...shared.keys()].toSorted()).toEqual([
        "Kepler/data/draft.json",
        "Kepler/data/sources.json",
        "READ ME.txt",
        "Sleep a trial.docx",
      ]);
      expect([...shared.values()].join("\n")).not.toContain("SECRET");
      await page.getByLabelText("Reviews and your responses").click();
      await expect.element(page.getByLabelText("Notes", { exact: true })).toBeDisabled();
      await expect.element(page.getByLabelText("Notes", { exact: true })).toBeChecked();
      const full = await copy();
      expect(JSON.parse(full.get("Kepler/data/reviews/audit.json")!)).toEqual(review);
      expect(full.get("Kepler/data/draft.json")).toContain("SECRET notes");
      expect([...full.values()].join("\n")).not.toContain("SECRET talk");
      folder.files.delete("Kepler/data/reviews/audit.json");
      await button("Download the copy").click();
      await expect.element(page.getByText(/No copy was made/)).toBeVisible();
      expect(click).toHaveBeenCalledTimes(2);
      await page.getByRole("link", { name: "Open Sharing & access" }).click();
      await expect.element(page.getByText("Network access", { exact: true })).toBeVisible();
    }
    folder.files.clear();
    for (const [name, text] of shared) folder.files.set(name, text);
    await using _coauthor = await openApp("/research");
    await page.getByRole("button", { name: /Manuscript studio/ }).click();
    await expect
      .element(page.getByRole("textbox", { name: "Manuscript text" }))
      .toHaveValue("Naps helped [S1].");
  });
  it("resumes saved findings without contacting a reviewer", async () => {
    using _environment = installFakeEnvironment([]);
    const draft = { ...emptyDraft, body: "Results [S1]." };
    const entry = { id: "audit", at: "2026-01-01T00:00:00Z", task: "Audit my study" };
    const job = {
      id: "audit",
      label: "Reviewer",
      key: "test",
      role: "Methods",
      answer: "Check the control group.",
    };
    const decision = {
      at: entry.at,
      review: job.id,
      action: "Open",
      reason: "Check protocol",
      finding: "Missing control group",
      quote: "",
      source: "",
    };
    using _folder = installStudyFolder({
      "Kepler/data/draft.json": JSON.stringify(draft),
      "Kepler/data/reviews.json": JSON.stringify({ items: [entry] }),
      "Kepler/data/reviews/audit.json": JSON.stringify({
        ...entry,
        draft,
        checked: [],
        decisions: [decision],
        rounds: [{ at: entry.at, stage: "review", jobs: [job] }],
      }),
    });
    const calls: unknown[] = [];
    using _launch = answerRpc(ORCHESTRATION_V2_WS_METHODS.launchThread, (input) => {
      calls.push(input);
      return Effect.never;
    });
    await using _app = await openApp("/research");
    await page.getByRole("button", { name: /Manuscript studio/ }).click();
    await page.getByRole("button", { name: /Methods · Missing control group/ }).click();
    await expect
      .element(page.getByRole("article").filter({ hasText: "Check the control group." }))
      .toHaveFocus();
    await page.getByRole("button", { name: /citation warnings/ }).click();
    await expect.element(page.getByText("Unknown source", { exact: false }).first()).toBeVisible();
    expect(calls).toHaveLength(0);
  });
  it("checks a downloaded archive locally and never drops a missing review on re-export", async () => {
    using _environment = installFakeEnvironment([]);
    const launch = vi.fn(() => Effect.never);
    using _launch = answerRpc(ORCHESTRATION_V2_WS_METHODS.launchThread, launch);
    const draft = {
      ...emptyDraft,
      body: "Original manuscript",
      artifact: "x\n1\n3",
      filename: "x.csv",
    };
    const entry = { id: "audit", at: "2026-01-01T00:00:00Z", task: "Audit my study" };
    const review = {
      ...entry,
      draft,
      checked: [],
      decisions: [],
      rounds: [
        {
          at: entry.at,
          stage: "review",
          jobs: [
            {
              id: "audit",
              label: "Methods",
              role: "Methods",
              key: "test",
              answer: "Check the inputs.",
            },
          ],
        },
      ],
    };
    const path = "Kepler/data/reviews/audit.json";
    using folder = installStudyFolder({
      "Kepler/data/draft.json": JSON.stringify(draft),
      "Kepler/data/reviews.json": JSON.stringify({ items: [entry] }),
      [path]: JSON.stringify(review),
    });
    await page.viewport(390, 844);
    await using _app = await openApp("/research");
    await page.getByRole("button", { name: /Manuscript studio/ }).click();
    await page.getByRole("button", { name: /3 · Export/ }).click();
    using download = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    using urls = vi.spyOn(URL, "createObjectURL");
    const button = page.getByRole("button", { name: "Export private review ZIP" });
    await button.click();
    await expect.poll(() => download.mock.calls.length).toBe(1);
    const blob = urls.mock.calls.at(-1)?.[0];
    if (!(blob instanceof Blob)) throw new Error("Missing export");
    const upload = page.getByLabelText("Choose review ZIP");
    const files = new Map(folder.files);
    await upload.upload([new File([blob], "study.zip", { type: "application/zip" })]);
    await expect.element(page.getByText("Matches the current draft and its inputs.")).toBeVisible();
    await expect.element(page.getByText("Latest review contents match.")).toBeVisible();
    await expect.element(page.getByText(/Recalculated CSV summary matches/)).toBeVisible();
    await page.getByText(/ZIP fingerprint/).click();
    await expect.element(page.getByText(/^[0-9a-f]{64}$/)).toBeVisible();
    await upload.upload([new File(["broken"], "study.zip")]);
    await expect.element(page.getByText(/Cannot read this ZIP/)).toBeVisible();
    await expect.element(page.getByText(/File checksums match/)).not.toBeInTheDocument();
    await page.getByRole("button", { name: "Clear result" }).click();
    await expect.element(page.getByText(/Cannot read this ZIP/)).not.toBeInTheDocument();
    expect(folder.files).toEqual(files);
    folder.files.delete(path);
    await button.click();
    await expect.element(page.getByText(/Export stopped/)).toBeVisible();
    folder.files.set(path, JSON.stringify({ ...review, id: "different" }));
    await button.click();
    await expect.element(button).toBeEnabled();
    await expect.element(page.getByText(/Export stopped/)).toBeVisible();
    expect(download).toHaveBeenCalledTimes(1);
    expect(launch).not.toHaveBeenCalled();
  });

  it("protects a typed research question when switching tasks and sending with too few reviewers", async () => {
    using _environment = installFakeEnvironment([], {
      providers: [CODEX_PROVIDER, CLAUDE_PROVIDER],
    });
    using _folder = installStudyFolder();
    const launch = vi.fn(() => Effect.never);
    using _launch = answerRpc(ORCHESTRATION_V2_WS_METHODS.launchThread, launch);
    await page.viewport(1280, 800);
    await using _app = await openApp("/");
    const composer = page.getByTestId("composer-editor");
    await composer.click();
    const question = "Only check the sample size. Do not rewrite.";
    await userEvent.keyboard(question);
    await page.getByRole("button", { name: "Literature review" }).click();
    await expect.element(page.getByText("Source library")).toBeVisible();
    // The request goes before the typed words, and another request takes its place.
    const written = () => composer.element().textContent.replaceAll(/\s+/gu, " ");
    await vi.waitFor(() => expect(written()).toContain(`My question is: ${question}`));
    await page.getByRole("button", { name: /^Only ask/ }).click();
    await page.getByRole("button", { name: "Review my work" }).click();
    await expect.element(page.getByLabelText("Document input")).toBeInTheDocument();
    await vi.waitFor(() => expect(written()).toMatch(/^Review my manuscript.*Do not rewrite\.$/u));
    await page.getByRole("button", { name: /^Only ask/ }).click();
    await page.getByRole("button", { name: "Research together" }).click();
    const pick = page.getByRole("checkbox", { name: /GPT-5.4/ });
    await expect.element(pick).toBeInTheDocument();
    pick.element().focus();
    await userEvent.keyboard(" ");
    await expect.element(pick).toBeChecked();
    await userEvent.keyboard("{Escape}");
    await composer.click();
    await userEvent.keyboard("{Enter}");
    await expect.element(page.getByText("Pick at least one more.")).toBeInTheDocument();
    expect(written()).toContain(question);
    expect(launch).not.toHaveBeenCalled();
    await userEvent.keyboard("{Escape}");
    useChatMaterial.setState(useChatMaterial.getInitialState());
    await closeManuscript();
  });
  it("sends while a restored manuscript tab is in the background, but not over unsaved changes", async () => {
    const study = { id: ProjectId.make("project-paper"), title: "paper" };
    const thread = threadWithHistory("background", 1);
    using _environment = installFakeEnvironment([thread], {
      acceptCommands: true,
      extraProjects: [study],
    });
    using folder = installStudyFolder({
      "Kepler/data/draft.json": JSON.stringify({ ...emptyDraft, body: "Naps may help." }),
    });
    const ref = scopeThreadRef(ENVIRONMENT_ID, thread.id);
    setManuscriptProject(ref, study.id);
    const panel = useRightPanelStore.getState();
    panel.open(ref, "manuscript");
    panel.close(ref);
    await page.viewport(1400, 900);
    await using _app = await openApp("/" + ENVIRONMENT_ID + "/background");
    const composer = page.getByTestId("composer-editor");
    const sent = (text: string) =>
      dispatchedCommands().some((command) => JSON.stringify(command).includes(text));
    await composer.click();
    await userEvent.keyboard("What is a p value?{Enter}");
    await expect.poll(() => sent("p value")).toBe(true);

    panel.open(ref, "manuscript");
    const pages = page.getByRole("group", { name: "Manuscript pages" });
    await expect.element(pages.getByText("Naps may help.")).toBeVisible();
    pages.getByLabelText("Document input").element().focus();
    await userEvent.keyboard("First ");
    await expect.poll(() => folder.files.has("Kepler/Main.docx")).toBe(true);
    folder.files.set("Kepler/Main.docx", "changed elsewhere");
    await userEvent.keyboard("again ");
    await composer.click();
    await userEvent.keyboard("Read it now{Enter}");
    await expect.element(page.getByText(/^Message not sent. Save your manuscript/)).toBeVisible();
    await expect.element(composer).toHaveTextContent("Read it now");
    expect(sent("Read it now")).toBe(false);
    useRightPanelStore.setState({ byThreadKey: {} });
  });
  it("starts in a chat, with the manuscript, sources and several AIs one click away", async () => {
    using _environment = installFakeEnvironment([], {
      providers: [CODEX_PROVIDER, CLAUDE_PROVIDER],
    });
    using folder = installStudyFolder();
    await page.viewport(1400, 900);
    await using _app = await openApp("/");
    const composer = page.getByTestId("composer-editor");
    await expect.element(composer).toBeVisible();
    await page.getByRole("button", { name: "Literature review" }).click();
    await vi.waitFor(() => expect(composer.element().textContent).toMatch(/literature\s+review/));
    await expect.element(page.getByText("Source library")).toBeVisible();
    // Both ask who should do it, and the AI of this chat can always do it alone.
    await page.getByRole("button", { name: /^Only ask/ }).click();
    await page.getByRole("button", { name: "Review my work" }).click();
    await page.getByRole("button", { name: /^Only ask/ }).click();
    // What someone types on the pages is the Word file and the text an AI reads.
    const pages = page.getByRole("group", { name: "Manuscript pages" });
    const writing = pages.getByLabelText("Document input");
    await expect.element(writing).toBeInTheDocument();
    await expect.element(pages.getByText("Loading document...")).not.toBeInTheDocument();
    writing.element().focus();
    await userEvent.keyboard("We enrolled 40 mice.");
    await vi.waitFor(
      () => expect(folder.json("draft.json")).toMatchObject({ body: "We enrolled 40 mice." }),
      15_000,
    );
    expect(await markdownFromWord(folder.files.get("Kepler/Main.docx")!)).toBe(
      "We enrolled 40 mice.",
    );
    // The message box already holds text, so a question about a passage waits for the researcher.
    await userEvent.tripleClick(pages.getByText("We enrolled 40 mice."), { force: true });
    const question = page.getByLabelText("Ask about this text or say what to change");
    await expect.element(question).toBeVisible();
    question.element().focus();
    await userEvent.keyboard("Is this enough?{Enter}");
    await vi.waitFor(() =>
      expect(composer.element().textContent).toMatch(/Is this enough\?.*We\s+enrolled/s),
    );
    await page.getByRole("button", { name: "Research together" }).click();
    await expect.element(page.getByRole("list", { name: "AIs to ask" })).toBeVisible();
    await closeManuscript();
  });
  it("chooses how hard each of several AIs thinks", async () => {
    const effort = {
      id: "reasoningEffort",
      label: "Reasoning",
      type: "select",
      options: [
        { id: "low", label: "Low" },
        { id: "medium", label: "Medium", isDefault: true },
        { id: "high", label: "High" },
      ],
    };
    using _environment = installFakeEnvironment([], {
      providers: [
        {
          ...CODEX_PROVIDER,
          models: CODEX_PROVIDER.models.map((model) => ({
            ...model,
            capabilities: { optionDescriptors: [effort] },
          })),
        },
        CLAUDE_PROVIDER,
      ],
    });
    using _folder = installStudyFolder();
    await page.viewport(1400, 900);
    await using _app = await openApp("/");
    await page.getByRole("button", { name: "Research together" }).click();
    const pick = page.getByRole("checkbox", { name: /GPT-5.4/ });
    await expect.element(pick).toBeInTheDocument();
    pick.element().focus();
    await userEvent.keyboard(" ");
    const level = page.getByRole("combobox", { name: "Effort of GPT-5.4" });
    await expect.element(level).toHaveTextContent("Medium");
    level.element().focus();
    await userEvent.keyboard("{ArrowDown}");
    await expect.element(page.getByRole("option", { name: "High" })).toBeInTheDocument();
    await userEvent.keyboard("{ArrowDown}{Enter}");
    await expect.element(level).toHaveTextContent("High");
    await userEvent.keyboard("{Escape}");
    useChatMaterial.setState(useChatMaterial.getInitialState());
  });
  it("hands a format it cannot make to the AI of the chat, with the file to start from", async () => {
    using _environment = installFakeEnvironment([], { providers: [CODEX_PROVIDER] });
    using folder = installStudyFolder();
    folder.files.set("Kepler/Main.docx", await wordFromMarkdown("We enrolled 40 mice."));
    await page.viewport(1400, 900);
    await using _app = await openApp("/");
    await page.getByRole("button", { name: "Review my work" }).click();
    const pages = page.getByRole("group", { name: "Manuscript pages" });
    await expect.element(pages.getByText("We enrolled 40 mice.")).toBeVisible();
    // A format Kepler does not make goes to the AI of the chat, with the file to start from.
    await page.getByRole("button", { name: "Export", exact: true }).click();
    await expect.element(page.getByRole("menuitem", { name: /^LaTeX/ })).toBeVisible();
    await page.getByRole("menuitem", { name: /^Ask AI for another format/ }).click();
    await page.getByLabelText("Which format?").fill("a poster");
    await userEvent.keyboard("{Enter}");
    // The review that was already typed stays the researcher's to send.
    await vi.waitFor(() =>
      expect(page.getByTestId("composer-editor").element().textContent).toMatch(
        /format: a poster.*Main\.docx/u,
      ),
    );
    await closeManuscript();
  });
  it("decides on the ticked suggestions together and leaves the others", async () => {
    const thread = threadWithHistory("several", 1);
    const run = thread.runs[0]!;
    const message = (id: string, role: "user" | "assistant", text: string) => ({
      id: MessageId.make(id),
      threadId: thread.id,
      runId: run.id,
      nodeId: null,
      role,
      text,
      attachments: [],
      streaming: false,
      createdBy: role === "user" ? ("user" as const) : ("agent" as const),
      creationSource: role === "user" ? ("web" as const) : ("provider" as const),
      createdAt: run.requestedAt,
      updatedAt: run.requestedAt,
    });
    const change = (before: string, after: string) =>
      "```diff manuscript\n-" + before + "\n+" + after + "\n```";
    using _environment = installFakeEnvironment(
      [
        {
          ...thread,
          messages: [
            message("several-question", "user", "Make the claims softer"),
            message(
              "several-answer",
              "assistant",
              [
                change("Naps prove it.", "Naps may help."),
                change("Sleep cures all.", "Sleep may help."),
                change("Rest is free.", "Rest has a cost."),
              ].join("\n\n"),
            ),
          ],
        },
      ],
      { providers: [CODEX_PROVIDER] },
    );
    using folder = installStudyFolder({
      "Kepler/data/draft.json": JSON.stringify({
        ...emptyDraft,
        body: "Naps prove it.\n\nSleep cures all.\n\nRest is free.",
      }),
    });
    await page.viewport(1400, 900);
    await using _app = await openApp("/" + ENVIRONMENT_ID + "/several");
    await expect.element(page.getByTestId("composer-editor")).toBeVisible();
    useRightPanelStore.getState().open(scopeThreadRef(ENVIRONMENT_ID, thread.id), "manuscript");
    const list = page.getByRole("region", { name: "Suggested changes" });
    await expect.element(list.getByRole("button", { name: "Accept all 3" })).toBeVisible();
    const group = list.getByRole("group", { name: "Make the claims softer" });
    // Without the styles a box has no size to click on.
    const boxes = group.element().querySelectorAll<HTMLElement>("[role=checkbox]");
    boxes[1]!.click();
    boxes[3]!.click();
    await list.getByRole("button", { name: "Accept 2" }).click();
    await vi.waitFor(() =>
      expect(folder.json("draft.json").body).toBe(
        "Naps may help.\n\nSleep cures all.\n\nRest has a cost.",
      ),
    );
    await expect.element(list.getByText(/Suggestion 1 of 1/)).toBeVisible();
    await expect.element(list.getByRole("button", { name: /^Accept all/ })).not.toBeInTheDocument();
    await closeManuscript();
  });
  it("sends replies to suggestions together", async () => {
    const thread = threadWithHistory("replies", 1);
    const run = thread.runs[0]!;
    const change = (before: string, after: string) =>
      "```diff manuscript\n-" + before + "\n+" + after + "\n```";
    using _environment = installFakeEnvironment(
      [
        {
          ...thread,
          messages: [
            {
              id: MessageId.make("replies-answer"),
              threadId: thread.id,
              runId: run.id,
              nodeId: null,
              role: "assistant" as const,
              text: [
                change("Naps prove it.", "Naps may help."),
                "```comment manuscript\n> Rest is free\nName the cost.\n```",
              ].join("\n\n"),
              attachments: [],
              streaming: false,
              createdBy: "agent" as const,
              creationSource: "provider" as const,
              createdAt: run.requestedAt,
              updatedAt: run.requestedAt,
            },
          ],
        },
      ],
      { providers: [CODEX_PROVIDER] },
    );
    using folder = installStudyFolder({
      "Kepler/data/draft.json": JSON.stringify({
        ...emptyDraft,
        body: "Naps prove it.\n\nRest is free.",
      }),
    });
    await page.viewport(1400, 900);
    await using _app = await openApp("/" + ENVIRONMENT_ID + "/replies");
    const composer = page.getByTestId("composer-editor");
    await expect.element(composer).toBeVisible();
    // Half a message is there already, so the replies join it instead of going out.
    await composer.fill("One more thing.");
    useRightPanelStore.getState().open(scopeThreadRef(ENVIRONMENT_ID, thread.id), "manuscript");
    const list = page.getByRole("region", { name: "Suggested changes" });
    await expect.element(list.getByRole("button", { name: "Fix all 1" })).toBeVisible();
    const write = async (text: string) => {
      await list.getByRole("button", { name: "Reply", exact: true }).click();
      await list.getByRole("textbox", { name: "Your reply" }).fill(text);
    };
    await write("Too soft. Say it did help.");
    await list.getByRole("button", { name: "Next change" }).click();
    await write("Leave that to the discussion.");
    expect(folder.json("draft.json").body).toContain("Naps prove it.");
    await list.getByRole("button", { name: "Send replies (2)" }).click();
    await vi.waitFor(() => {
      const { textContent } = composer.element();
      expect(textContent).toMatch(/Naps may help\..*My reply: Too soft\./su);
      expect(textContent).toMatch(/Name the cost\..*My reply: Leave that/su);
    });
    // The change makes way for the next one, and the comment stays until it is settled.
    await expect.element(list.getByText(/Comment 1 of 1/)).toBeVisible();
    await closeManuscript();
  });
  it("collects comments on suggestions in the message box", async () => {
    const thread = threadWithHistory("remark", 1);
    const reply = [
      "```diff manuscript\n-Naps prove it.\n+Naps may help.\n```",
      "```comment manuscript\n> Rest is free\nName the cost.\n```",
    ].join("\n\n");
    using _environment = installFakeEnvironment(
      [
        {
          ...thread,
          items: thread.items.map((item) =>
            item.type === "assistant_message" ? { ...item, text: reply } : item,
          ),
        },
      ],
      { providers: [CODEX_PROVIDER] },
    );
    await page.viewport(1400, 900);
    await using _app = await openApp("/" + ENVIRONMENT_ID + "/remark");
    const composer = page.getByTestId("composer-editor");
    await expect.element(composer).toBeVisible();
    // Until its colours are there, a block is a placeholder that nobody can select.
    await vi.waitFor(
      () => expect(document.querySelectorAll("pre.diffs code")).toHaveLength(2),
      10_000,
    );
    for (const [i, remark] of ["Why may?", "What cost?"].entries()) {
      const block = page.getByRole("toolbar", { name: "Code block actions" }).nth(i);
      const reply = block.getByRole("button", { name: "Reply" });
      await expect.element(reply).toBeInTheDocument();
      (reply.element() as HTMLElement).click();
      await page.getByRole("textbox", { name: "Comment on selected text" }).fill(remark);
      await userEvent.keyboard("{Enter}");
      await vi.waitFor(() => expect(composer.element().textContent).toContain(remark));
    }
  });
  it("settles suggestions from their boxes in the chat, with the manuscript open or closed", async () => {
    const thread = threadWithHistory("settle", 1);
    const run = thread.runs[0]!;
    const reply = [
      "```diff manuscript\n-Naps prove it.\n+Naps may help.\n```",
      "```diff manuscript\n-Rest is free.\n+Rest is cheap.\n```",
      "```diff manuscript\n-We slept.\n+We rested.\n```",
      "```comment manuscript\n> Rest is free\nName the cost.\n```",
    ].join("\n\n");
    using _environment = installFakeEnvironment(
      [
        {
          ...thread,
          items: thread.items.map((item) =>
            item.type === "assistant_message" ? { ...item, text: reply } : item,
          ),
          messages: [
            {
              id: MessageId.make("settle-assistant-0"),
              threadId: thread.id,
              runId: run.id,
              nodeId: null,
              role: "assistant" as const,
              text: reply,
              attachments: [],
              streaming: false,
              createdBy: "agent" as const,
              creationSource: "provider" as const,
              createdAt: run.requestedAt,
              updatedAt: run.requestedAt,
            },
          ],
        },
      ],
      { providers: [CODEX_PROVIDER] },
    );
    using folder = installStudyFolder({
      "Kepler/data/draft.json": JSON.stringify({
        ...emptyDraft,
        body: "Title\n\nNaps prove it.\n\nRest is free.\n\nWe slept.",
      }),
    });
    await page.viewport(1400, 900);
    await using _app = await openApp("/" + ENVIRONMENT_ID + "/settle");
    const box = (i: number) => page.getByRole("toolbar", { name: "Code block actions" }).nth(i);
    const press = async (i: number, name: string) => {
      const button = box(i).getByRole("button", { name, exact: true });
      await expect.element(button).toBeEnabled();
      (button.element() as HTMLElement).click();
    };
    const body = () => folder.json("draft.json").body;
    await press(0, "Accept");
    await expect.element(box(0).getByText("Accepted")).toBeInTheDocument();
    expect(body()).toBe("Title\n\nNaps may help.\n\nRest is free.\n\nWe slept.");
    // The others are marked on the pages once these open, and settle there.
    useRightPanelStore.getState().open(scopeThreadRef(ENVIRONMENT_ID, thread.id), "manuscript");
    await expect.element(page.getByText(/Suggestion 1 of 3/)).toBeVisible();
    await press(1, "Discard");
    await expect.element(box(1).getByText("Discarded")).toBeInTheDocument();
    await press(3, "Close");
    await expect.element(box(3).getByText("Closed")).toBeInTheDocument();
    await expect.element(page.getByText(/Suggestion 1 of 1/)).toBeVisible();
    // What is decided on the pages shows in the chat.
    await page
      .getByRole("region", { name: "Suggested changes" })
      .getByRole("button", { name: "Accept", exact: true })
      .click();
    await expect.element(box(2).getByText("Accepted")).toBeInTheDocument();
    await vi.waitFor(
      () => expect(body()).toBe("Title\n\nNaps may help.\n\nRest is free.\n\nWe rested."),
      10_000,
    );
    await closeManuscript();
  });
  it("takes a citation style from the AI and opens the library from the manuscript", async () => {
    const thread = threadWithHistory("style", 1);
    const run = thread.runs[0]!;
    const style = {
      name: "Naps Weekly",
      cite: { open: "[", close: "]", item: "{number}" },
      reference: "{authors}: {title}[, {year}].",
      authors: { given: "JA", comma: " " },
    };
    using _environment = installFakeEnvironment(
      [
        {
          ...thread,
          messages: [
            {
              id: MessageId.make("style-answer"),
              threadId: thread.id,
              runId: run.id,
              nodeId: null,
              role: "assistant" as const,
              text:
                "```json manuscript look\n" +
                JSON.stringify({ citations: style }) +
                "\n```\n\nDone.",
              attachments: [],
              streaming: false,
              createdBy: "agent" as const,
              creationSource: "provider" as const,
              createdAt: run.requestedAt,
              updatedAt: run.requestedAt,
            },
          ],
        },
      ],
      { providers: [CODEX_PROVIDER], acceptCommands: true },
    );
    using folder = installStudyFolder({
      "Kepler/data/draft.json": JSON.stringify({ ...emptyDraft, body: "Naps help." }),
    });
    await page.viewport(1400, 900);
    await using _app = await openApp("/" + ENVIRONMENT_ID + "/style");
    await expect.element(page.getByTestId("composer-editor")).toBeVisible();
    useRightPanelStore.getState().open(scopeThreadRef(ENVIRONMENT_ID, thread.id), "manuscript");
    // An example shows what it does before anything changes.
    const suggested = page.getByRole("region", { name: "Suggested layout" });
    await expect.element(suggested.getByText("[1]")).toBeVisible();
    await expect.element(suggested.getByText(/Smith JA and Lee K/)).toBeVisible();
    await expect.element(page.getByText("Naps help.")).toBeVisible();
    await suggested.getByRole("button", { name: "Use it" }).click();
    const styles = page.getByRole("combobox", { name: "Citation style" });
    await expect.element(styles).toHaveTextContent("Naps Weekly");
    expect(folder.json("draft.json").citations.name).toBe("Naps Weekly");

    await styles.click();
    await page.getByRole("option", { name: "Other…" }).click();
    await page.getByRole("textbox", { name: "Which citation style?" }).fill("Cell");
    await userEvent.keyboard("{Enter}");
    await vi.waitFor(() =>
      expect(JSON.stringify(dispatchedCommands())).toMatch(/to this style: Cell.*How Kepler takes/),
    );
    await page.getByRole("button", { name: "Sources", exact: true }).click();
    await page.getByRole("menuitem", { name: "Sources library" }).click();
    await vi.waitFor(() =>
      expect(JSON.stringify(useRightPanelStore.getState().byThreadKey)).toContain('"sources"'),
    );
    await closeManuscript();
  });
  it("opens a Word file as it is and goes back to the pages before it", async () => {
    using _environment = installFakeEnvironment([], { providers: [CODEX_PROVIDER] });
    using folder = installStudyFolder();
    folder.files.set("Kepler/Main.docx", await wordFromMarkdown("We enrolled 40 mice."));
    await page.viewport(1400, 900);
    await using _app = await openApp("/");
    await page.getByRole("button", { name: "Review my work" }).click();
    const pages = page.getByRole("group", { name: "Manuscript pages" });
    await expect.element(pages.getByText("We enrolled 40 mice.")).toBeVisible();
    const paper = await wordFromMarkdown("A paper from Word.");
    await page.getByRole("button", { name: "Open", exact: true }).click();
    await page
      .getByLabelText("Import manuscript")
      .upload(new File([base64Bytes(paper)], "Paper.docx"));
    await expect.element(pages.getByText("A paper from Word.")).toBeVisible();
    await vi.waitFor(() => expect(folder.files.get("Kepler/Main.docx")).toBe(paper));
    await page.getByRole("button", { name: "Go to the version before this" }).click();
    const old = page.getByRole("group", { name: "Pages of an earlier version" });
    await expect.element(old.getByText("We enrolled 40 mice.")).toBeVisible();
    await page.getByRole("button", { name: "Use this version" }).click();
    await expect.element(pages.getByText("We enrolled 40 mice.")).toBeVisible();
    expect(folder.json("draft.json")).toMatchObject({ body: "We enrolled 40 mice." });
    expect(folder.json("versions.json").items).toHaveLength(2);
    await closeManuscript();
  });
  it("marks a suggested change on the pages and counts it only after Accept", async () => {
    const thread = threadWithHistory("edit", 1);
    const run = thread.runs[0]!;
    using _environment = installFakeEnvironment([
      {
        ...thread,
        messages: [
          {
            id: MessageId.make("edit-answer"),
            threadId: thread.id,
            runId: run.id,
            nodeId: null,
            role: "assistant" as const,
            text: "Softer:\n\n```diff manuscript\n-Naps prove it.\n+Naps may help.\n```\n\n```diff manuscript\n-Not in the text.\n+Other.\n```",
            attachments: [],
            streaming: false,
            createdBy: "agent" as const,
            creationSource: "provider" as const,
            createdAt: run.requestedAt,
            updatedAt: run.requestedAt,
          },
        ],
      },
    ]);
    using folder = installStudyFolder({
      "Kepler/data/draft.json": JSON.stringify({ ...emptyDraft, body: "Title\n\nNaps prove it." }),
    });
    await page.viewport(1400, 900);
    await using _app = await openApp("/" + ENVIRONMENT_ID + "/edit");
    await expect.element(page.getByTestId("composer-editor")).toBeVisible();
    useRightPanelStore.getState().open(scopeThreadRef(ENVIRONMENT_ID, thread.id), "manuscript");
    // The second change has no certain place, so it can only be discarded.
    await expect.element(page.getByText(/cannot tell where in your manuscript/)).toBeVisible();
    await expect.element(page.getByText(/Suggestion 1 of 1/)).toBeVisible();
    // It is marked in the Word file, while the text an AI reads stays as it was.
    const word = async () => {
      const { default: Zip } = await import("jszip");
      const zip = await Zip.loadAsync(folder.files.get("Kepler/Main.docx")!, { base64: true });
      return zip.file("word/document.xml")!.async("string");
    };
    expect(await word()).toMatch(/<w:ins [^>]*>/);
    expect(folder.json("draft.json").body).toBe("Title\n\nNaps prove it.");
    await page.getByRole("button", { name: "Accept", exact: true }).click();
    await vi.waitFor(
      () => expect(folder.json("draft.json").body).toBe("Title\n\nNaps may help."),
      15_000,
    );
    expect(await word()).not.toMatch(/<w:(?:ins|del) /);
    await closeManuscript();
  });
  it("adds a paper the AI found and a picture it saved, and lists the paper in the references", async () => {
    const thread = threadWithHistory("figure", 1);
    const run = thread.runs[0]!;
    const reply = [
      '```json manuscript sources\n[{"id":"new1","title":"Short naps help","authors":["Mednick, Sara"],"year":"2003","doi":"10.1000/naps"}]\n```',
      "```diff manuscript\n-Naps help.\n+Naps help [new1].\n```",
      "```diff manuscript\n+![Scores](figures/scores.png)\n+Figure 1. Scores.\n```",
      "```diff manuscript\n+![Lost](figures/lost.png)\n```",
    ].join("\n\n");
    using _environment = installFakeEnvironment([
      {
        ...thread,
        messages: [
          {
            id: MessageId.make("figure-answer"),
            threadId: thread.id,
            runId: run.id,
            nodeId: null,
            role: "assistant" as const,
            text: reply,
            attachments: [],
            streaming: false,
            createdBy: "agent" as const,
            creationSource: "provider" as const,
            createdAt: run.requestedAt,
            updatedAt: run.requestedAt,
          },
        ],
      },
    ]);
    const canvas = document.createElement("canvas");
    using folder = installStudyFolder({
      "Kepler/data/draft.json": JSON.stringify({ ...emptyDraft, body: "Title\n\nNaps help." }),
      "figures/scores.png": canvas.toDataURL("image/png").split(",")[1]!,
    });
    const real = window.fetch;
    const fetching = vi.spyOn(window, "fetch").mockImplementation((input, init) =>
      String(input instanceof Request ? input.url : input).startsWith("https://api.crossref.org/")
        ? Promise.resolve(
            Response.json({
              message: {
                DOI: "10.1000/naps",
                title: ["Short naps help"],
                author: [{ given: "Sara", family: "Mednick" }],
                issued: { "date-parts": [[2003]] },
                "container-title": ["Sleep Letters"],
              },
            }),
          )
        : real(input, init),
    );
    await page.viewport(1400, 900);
    await using _app = await openApp("/" + ENVIRONMENT_ID + "/figure");
    await expect.element(page.getByTestId("composer-editor")).toBeVisible();
    useRightPanelStore.getState().open(scopeThreadRef(ENVIRONMENT_ID, thread.id), "manuscript");
    await expect.element(page.getByText("Added to your sources", { exact: true })).toBeVisible();
    await expect
      .element(page.getByText(/could not open this picture: figures\/lost.png/))
      .toBeVisible();
    await expect.element(page.getByText(/Suggestion 1 of 2/)).toBeVisible();
    expect(folder.json("sources.json").items).toMatchObject([
      { ref: 1, record: { doi: "10.1000/naps", journal: "Sleep Letters" } },
    ]);
    const word = async () => {
      const { default: Zip } = await import("jszip");
      const zip = await Zip.loadAsync(folder.files.get("Kepler/Main.docx")!, { base64: true });
      return zip.file("word/document.xml")!.async("string");
    };
    expect(await word()).toContain("<w:drawing>");
    expect(await word()).toContain("Sleep Letters");
    await page.getByRole("button", { name: "Accept", exact: true }).click();
    await expect.element(page.getByText(/Suggestion 1 of 1/)).toBeVisible();
    await page.getByRole("button", { name: "Accept", exact: true }).click();
    await vi.waitFor(
      () =>
        expect(folder.json("draft.json").body).toBe(
          "Title\n\nNaps help [S1].\n\nFigure 1. Scores.\n\n## References",
        ),
      15_000,
    );
    expect(await word()).toMatch(/<w:drawing>[\s\S]*Sleep Letters/u);
    fetching.mockRestore();
    await closeManuscript();
  });

  it("opens a paper at the words a suggested sentence rests on", async () => {
    const thread = threadWithHistory("basis", 1);
    const run = thread.runs[0]!;
    const words = "Napping cut errors by 20 percent";
    const reply = [
      "```diff manuscript\n-Naps help.\n+Naps cut errors by a fifth [S1].\n```",
      "```json manuscript quotes\n" +
        JSON.stringify([
          { sentence: "Naps cut errors by a fifth [S1].", source: "S1", quote: words },
        ]) +
        "\n```",
    ].join("\n\n");
    using _environment = installFakeEnvironment([
      {
        ...thread,
        messages: [
          {
            id: MessageId.make("basis-answer"),
            threadId: thread.id,
            runId: run.id,
            nodeId: null,
            role: "assistant" as const,
            text: reply,
            attachments: [],
            streaming: false,
            createdBy: "agent" as const,
            creationSource: "provider" as const,
            createdAt: run.requestedAt,
            updatedAt: run.requestedAt,
          },
        ],
      },
    ]);
    using _files = acceptUploads();
    const source = { id: "a", ref: 1, title: "First result of naps", text: "" };
    using _folder = installStudyFolder({
      "Kepler/data/draft.json": JSON.stringify({ ...emptyDraft, body: "Title\n\nNaps help." }),
      "Kepler/data/sources.json": JSON.stringify({ next: 2, items: [source] }),
      "Kepler/data/papers.json": JSON.stringify({
        items: [
          { id: "p", title: "naps.pdf", at: "", pages: 2, blank: 0, parts: 1, bytes: 9, pdf: true },
        ],
      }),
      "Kepler/data/papers/p-1.json": JSON.stringify(["First result of naps", words]),
    });
    const real = window.fetch;
    const fetching = vi
      .spyOn(window, "fetch")
      .mockImplementation((input, init) =>
        /\/file$/u.test(String(input instanceof Request ? input.url : input))
          ? Promise.resolve(new Response(samplePdf(words)))
          : real(input, init),
      );
    await page.viewport(1400, 900);
    await using _app = await openApp("/" + ENVIRONMENT_ID + "/basis");
    await expect.element(page.getByTestId("composer-editor")).toBeVisible();
    useRightPanelStore.getState().open(scopeThreadRef(ENVIRONMENT_ID, thread.id), "manuscript");
    const change = page.getByRole("region", { name: "Suggested changes" });
    await expect.element(change.getByText("Word for word in naps.pdf, page 2.")).toBeVisible();
    await change.getByRole("button", { name: "Open page 2" }).click();
    const paper = page.getByRole("region", { name: "Source", exact: true });
    await expect
      .poll(() => paper.element().querySelector(".pdf-find-match")?.textContent)
      .toBe(words);
    await paper.getByRole("button", { name: "Close the source" }).click();
    await expect.element(paper).not.toBeInTheDocument();
    await expect.element(change.getByRole("button", { name: "Accept", exact: true })).toBeVisible();
    fetching.mockRestore();
    await closeManuscript();
  });

  it("goes on from what an answer proposes, and from comments and sources that do not match", async () => {
    const thread = threadWithHistory("onward", 1);
    const run = thread.runs[0]!;
    const ghost = "Nobody A. Zebras that nap all day. 2031.";
    const paper = {
      DOI: "10.1000/naps",
      title: ["Short naps improve recall in adults"],
      author: [{ family: "Mednick", given: "Sara" }],
      issued: { "date-parts": [[2003]] },
      published: { "date-parts": [[2003]] },
    };
    const matches = [
      { sentence: "Naps help [S1].", source: "S1", quote: "Naps helped all of them", match: "yes" },
      {
        sentence: "Rest is free [S1].",
        source: "S1",
        quote: "Rest cost them nothing",
        match: "yes",
      },
      {
        sentence: "Dogs nap (Nobody, 2031).",
        source: ghost,
        match: "no",
        why: "Not about people.",
      },
    ];
    const steps = [
      { label: "Settle the dose", message: "How long should a nap be?", mode: "discuss" },
      { label: "Shorten it", message: "Make the text shorter.", mode: "chat" },
    ];
    const reply = [
      "Two remarks.",
      "```comment manuscript\n> Naps help\nSays more than the trial did.\n```",
      "```comment manuscript\n> Rest is free\nName the cost.\n```",
      "```json manuscript matches\n" + JSON.stringify(matches) + "\n```",
      "```json next\n" + JSON.stringify(steps) + "\n```",
    ].join("\n\n");
    using _environment = installFakeEnvironment(
      [
        {
          ...thread,
          items: thread.items.map((item) =>
            item.type === "assistant_message" ? { ...item, text: reply } : item,
          ),
          messages: [
            {
              id: MessageId.make("onward-assistant-0"),
              threadId: thread.id,
              runId: run.id,
              nodeId: null,
              role: "assistant" as const,
              text: reply,
              attachments: [],
              streaming: false,
              createdBy: "agent" as const,
              creationSource: "provider" as const,
              createdAt: run.requestedAt,
              updatedAt: run.requestedAt,
            },
          ],
        },
      ],
      { providers: [CODEX_PROVIDER, CLAUDE_PROVIDER] },
    );
    using folder = installStudyFolder({
      "Kepler/data/draft.json": JSON.stringify({
        ...emptyDraft,
        body: "Title\n\nNaps help [S1]. Rest is free [S1]. Mood rose in most groups [S1].",
      }),
      "Kepler/data/sources.json": JSON.stringify({
        next: 2,
        items: [
          {
            id: "a",
            ref: 1,
            title: "Short naps improve recall in adults",
            text: "Naps helped\nall of them.",
            record: {
              platform: "RIS",
              identifier: "",
              url: "",
              title: "Short naps improve recall in adults",
              authors: ["Mednick, Sara"],
              date: "2019",
              doi: "10.1000/naps",
              version: "",
              files: [],
              abstract: "",
              imported: "",
              via: "",
            },
          },
        ],
      }),
    });
    await page.viewport(1400, 900);
    const reallyFetch = window.fetch.bind(window);
    const fetching = vi.spyOn(window, "fetch").mockImplementation((input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url.startsWith("https://www.ebi.ac.uk/"))
        return Promise.resolve(Response.json({ resultList: { result: [] } }));
      if (!url.startsWith("https://api.crossref.org/")) return reallyFetch(input, init);
      return Promise.resolve(
        Response.json({ message: url.includes("naps") ? paper : { items: [paper] } }),
      );
    });
    await using _app = await openApp("/" + ENVIRONMENT_ID + "/onward");
    const composer = page.getByTestId("composer-editor");
    await expect.element(page.getByText("Two remarks.")).toBeVisible();
    await expect.element(page.getByText(/json next/)).not.toBeInTheDocument();
    // An AI cannot vouch for its own quote.
    await page.getByRole("button", { name: "Show citations" }).click();
    await expect.element(page.getByText("Word for word in your saved source.")).toBeVisible();
    await expect.element(page.getByText(/did not find this quote/)).toBeVisible();
    await expect.element(page.getByText(/that were not checked: 1/)).toBeVisible();
    // Nor for its papers: one has the wrong year, and the other does not exist.
    await expect.element(page.getByText("No published record found.")).toBeVisible();
    await expect.element(page.getByText(/your reference differs: year\./)).toBeVisible();
    await page.getByRole("button", { name: "Use the published details" }).click();
    await expect.element(page.getByText(/the reference is right/)).toBeVisible();
    expect(folder.json("sources.json").items[0].record.date).toBe("2003");
    fetching.mockRestore();
    await page.getByRole("button", { name: /Settle the dose/ }).click();
    await expect.element(page.getByRole("list", { name: "AIs to ask" })).toBeVisible();
    await page.getByRole("button", { name: "Suggest models" }).click();
    await page.getByRole("button", { name: "Done" }).click();
    expect(useChatMaterial.getState().modes[thread.id]).toBe("discuss");
    expect(
      useChatMaterial.getState().models[thread.id]?.map(({ instanceId }) => instanceId),
    ).toEqual(expect.arrayContaining(["codex", "claudeAgent"]));
    await vi.waitFor(() =>
      expect(composer.element().textContent).toContain("How long should a nap be?"),
    );
    // A comment is settled by the AI of this chat, not by the ones that look for problems.
    useRightPanelStore.getState().open(scopeThreadRef(ENVIRONMENT_ID, thread.id), "manuscript");
    const remarks = page.getByRole("region", { name: "Suggested changes" });
    await expect.element(remarks.getByText("Says more than the trial did.").first()).toBeVisible();
    await expect.element(remarks.getByRole("button", { name: "Close all 2" })).toBeVisible();
    await remarks.getByRole("button", { name: "Next change" }).click();
    await remarks.getByRole("button", { name: "Later" }).click();
    await page.getByText("Comments saved for later: 1").click();
    const saved = page.getByRole("list", { name: "Comments saved for later" });
    await expect.element(saved.getByText("Name the cost.")).toBeVisible();
    await remarks.getByRole("button", { name: "Fix", exact: true }).click();
    await vi.waitFor(() =>
      expect(composer.element().textContent).toMatch(/settles this:.*Naps help.*Says more/su),
    );
    expect(useChatMaterial.getState().modes[thread.id]).toBeUndefined();
    await saved.getByRole("button", { name: "Move back" }).click();
    await remarks.getByRole("button", { name: "Close all 2" }).click();
    await expect.element(remarks).not.toBeInTheDocument();
    useChatMaterial.setState(useChatMaterial.getInitialState());
    await closeManuscript();
  });
  it("asks only the ticked AIs, and never the one the chat happens to be on", async () => {
    const thread = threadWithHistory("ticked", 1);
    const helium = { ...CLAUDE_PROVIDER, instanceId: "opencode", driver: "opencode" };
    const run = thread.runs[0]!;
    const reply =
      'They differ.\n\n```json next\n[{"label":"Weigh them","message":"Who is right?","mode":"review"}]\n```';
    using _environment = installFakeEnvironment(
      [
        {
          ...thread,
          // A chat that has run can go on with another AI.
          providerThreads: [
            { id: "native", appThreadId: thread.id } as unknown as OrchestrationV2ProviderThread,
          ],
          items: thread.items.map((item) =>
            item.type === "assistant_message" ? { ...item, text: reply } : item,
          ),
          messages: [
            {
              id: MessageId.make("ticked-assistant-0"),
              threadId: thread.id,
              runId: run.id,
              nodeId: null,
              role: "assistant" as const,
              text: reply,
              attachments: [],
              streaming: false,
              createdBy: "agent" as const,
              creationSource: "provider" as const,
              createdAt: run.requestedAt,
              updatedAt: run.requestedAt,
            },
          ],
        },
      ],
      {
        acceptCommands: true,
        providers: [CODEX_PROVIDER, CLAUDE_PROVIDER, helium],
        settings: { providerInstances: { opencode: { driver: "opencode", enabled: true } } },
      },
    );
    const model = CLAUDE_PROVIDER.models[0]!.slug;
    const ticked = [CLAUDE_PROVIDER, helium].map(({ instanceId }) => ({ instanceId, model }));
    useChatMaterial.setState({ models: { [thread.id]: ticked } });
    await page.viewport(1400, 900);
    await using _app = await openApp("/" + ENVIRONMENT_ID + "/ticked");
    await page.getByRole("button", { name: /Weigh them/ }).click();
    await vi.waitFor(() => {
      const sent = dispatchedCommands().find((command) =>
        JSON.stringify(command).includes("Who is right?"),
      );
      expect(sent).toMatchObject({ modelSelection: { instanceId: "claudeAgent", model } });
      expect(JSON.stringify(sent)).not.toContain("codex");
    });
    // One message by several AIs, then an ordinary chat again, with the ticks kept for next time.
    await expect.element(page.getByText("Review sent. Back to Chat.")).toBeVisible();
    await page.getByRole("button", { name: "Chat", exact: true }).click();
    await page.getByRole("button", { name: /Ask several AIs/ }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /^Review/ })
      .first()
      .click();
    await expect.element(page.getByText(/leads: it asks the others/)).toBeVisible();
    // Kept on, every message goes to them, also after one that a button sends to this chat alone.
    await page.getByRole("button", { name: "Done" }).click();
    // Without styles a switch has no size to click on.
    const keepOn = page.getByRole("switch", { name: "Keep on" });
    (keepOn.element() as HTMLElement).focus();
    await userEvent.keyboard(" ");
    const composer = page.getByTestId("composer-editor");
    const send = async (text: string) => {
      (composer.element() as HTMLElement).focus();
      await userEvent.keyboard(text + "{Enter}");
      await vi.waitFor(() =>
        expect(dispatchedCommands().some((command) => JSON.stringify(command).includes(text))).toBe(
          true,
        ),
      );
    };
    const review = page.getByRole("button", { name: "Review, 2 AIs" });
    await send("First round");
    await expect.element(review).toBeVisible();
    setTogetherMode(thread.id, undefined);
    await expect.element(page.getByRole("switch", { name: "Keep Review on" })).toBeChecked();
    await send("Only you");
    await expect.element(review).toBeVisible();
    (keepOn.element() as HTMLElement).focus();
    await userEvent.keyboard(" ");
    await send("Last round");
    await expect.element(page.getByText("Review sent. Back to Chat.")).toBeVisible();
    // Back in an ordinary chat, its own AI answers again.
    await page.getByRole("button", { name: "Chat", exact: true }).click();
    await page.getByRole("button", { name: /Ask several AIs/ }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /^Review/ })
      .first()
      .click();
    await page.getByRole("button", { name: /^Only ask/ }).click();
    await expect.element(page.getByRole("button", { name: "Chat", exact: true })).toBeVisible();
    useChatMaterial.setState(useChatMaterial.getInitialState());
  });
  it("saves an attached manuscript in the study and asks before it replaces one", async () => {
    using _environment = installFakeEnvironment([], {
      providers: [CODEX_PROVIDER],
    });
    using folder = installStudyFolder();
    using _uploads = acceptUploads();
    await page.viewport(1400, 900);
    await using _app = await openApp("/");
    await expect.element(page.getByTestId("composer-editor")).toBeVisible();
    const word = async (name: string, markdown: string) =>
      new File([base64Bytes(await wordFromMarkdown(markdown))], name);
    const attach = (file: File) => {
      const files = new DataTransfer();
      files.items.add(file);
      const input = document.querySelector<HTMLInputElement>("input[type=file].hidden")!;
      input.files = files.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    };
    const paper = (result: string) =>
      "# Introduction\n\nWhy.\n\n# Methods\n\nHow.\n\n# Results\n\n" + result;
    attach(await word("Letter.docx", "Dear editor, thank you for the reviews."));
    await expect.element(page.getByText("Letter.docx").first()).toBeVisible();
    attach(await word("Naps.docx", paper("Naps helped.")));
    await expect.element(page.getByText("Saved as your manuscript")).toBeVisible();
    expect(folder.json("draft.json")).toMatchObject({ title: "Naps", body: paper("Naps helped.") });

    attach(await word("Naps 2.docx", paper("Naps did not help.")));
    await expect.element(page.getByText("Replace your manuscript with this file?")).toBeVisible();
    expect(folder.json("draft.json").body).toBe(paper("Naps helped."));
    await page.getByRole("button", { name: "Replace", exact: true }).click();
    await vi.waitFor(() =>
      expect(folder.json("draft.json").body).toBe(paper("Naps did not help.")),
    );
    expect(folder.json("versions.json").items).toHaveLength(1);
    await page.getByRole("button", { name: "Open manuscript" }).first().click();
    const pages = page.getByRole("group", { name: "Manuscript pages" });
    await expect.element(pages.getByText("Naps did not help.")).toBeVisible();
    await closeManuscript();
  });
  it("starts every kind of work from the list under the message box", async () => {
    using _environment = installFakeEnvironment([], {
      providers: [CODEX_PROVIDER, CLAUDE_PROVIDER],
    });
    using _folder = installStudyFolder();
    await page.viewport(1400, 900);
    await using _app = await openApp("/");
    const composer = page.getByTestId("composer-editor");
    const choices = page.getByRole("button", { name: "Chat", exact: true });
    await choices.click();
    await page.getByRole("button", { name: /Ask several AIs/ }).click();
    await page.getByRole("button", { name: /^Compare/ }).click();
    await page.getByRole("button", { name: /^Only ask/ }).click();
    await choices.click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /^Literature review/ })
      .click();
    await page.getByRole("button", { name: "Suggest models" }).click();
    await page.getByRole("button", { name: "Done" }).click();
    await page.getByRole("button", { name: "Synthesize, 2 AIs" }).click();
    await page.getByRole("button", { name: "Back to all choices" }).click();
    await page.getByRole("button", { name: /Review my sources/ }).click();
    await page.getByRole("button", { name: /Check every citation/ }).click();
    await expect.element(choices).toBeVisible();
    await vi.waitFor(() =>
      expect(composer.element().textContent).toMatch(/^Check every citation in my manuscript/u),
    );
    // The pages offer the same work.
    await page.getByRole("button", { name: "Sources", exact: true, expanded: false }).click();
    await expect
      .element(page.getByRole("menuitem", { name: /Check every citation/ }))
      .toBeVisible();
    await page.getByRole("menuitem", { name: "Cite a source…" }).click();
    await page.getByPlaceholder("Title, author, DOI, text or [S1]").click();
    await expect.element(page.getByText("No matching sources")).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await page.getByRole("button", { name: "Ask AI" }).click();
    await page.getByRole("button", { name: /Ask several AIs/ }).click();
    await page.getByRole("button", { name: /^Discuss/ }).click();
    await expect.element(page.getByRole("list", { name: "AIs to ask" })).toBeVisible();
    useChatMaterial.setState(useChatMaterial.getInitialState());
    await closeManuscript();
  });
  it("launches one supervised chat per selected provider only after review", async () => {
    using _environment = installFakeEnvironment([], {
      providers: [CODEX_PROVIDER, CLAUDE_PROVIDER],
    });
    using _folder = installStudyFolder();
    const calls: unknown[] = [];
    using _launch = answerRpc(ORCHESTRATION_V2_WS_METHODS.launchThread, (input) => {
      calls.push(input);
      return Effect.never;
    });
    await using _app = await openApp("/research");
    await expect.element(page.getByRole("heading", { name: "Research tools" })).toBeVisible();
    const models = page.getByRole("combobox", { name: "Add a model" });
    await page.getByLabelText("Research question").fill("Which estimates disagree?");
    await models.selectOptions(page.getByRole("option", { name: /gpt-5\.4/i }));
    await models.selectOptions(page.getByRole("option", { name: /Claude Opus 4\.6/ }));
    await page.getByRole("button", { name: "Review message" }).click();
    expect(calls).toHaveLength(0);
    await page.getByRole("button", { name: "Send to selected models" }).click();
    await vi.waitFor(() => expect(calls).toHaveLength(2));
    for (const instanceId of ["codex", "claudeAgent"]) {
      expect(calls).toContainEqual(
        expect.objectContaining({
          projectId: PROJECT_ID,
          modelSelection: expect.objectContaining({ instanceId }),
          initialMessage: expect.objectContaining({
            text: expect.stringContaining("Which estimates disagree?"),
          }),
          runtimeMode: "approval-required",
          workspaceStrategy: { type: "root" },
        }),
      );
    }
  });

  it("sends added files to every assistant and keeps them for the follow-up", async () => {
    using _environment = installFakeEnvironment([], {
      providers: [CODEX_PROVIDER, CLAUDE_PROVIDER],
    });
    using folder = installStudyFolder();
    const calls: { initialMessage: { attachments: unknown[] } }[] = [];
    using _launch = answerRpc(ORCHESTRATION_V2_WS_METHODS.launchThread, (input) => {
      calls.push(input as (typeof calls)[number]);
      const { threadId } = input as { threadId: string };
      return Effect.succeed({ threadId, sequence: 1 });
    });
    using _uploads = acceptUploads();
    await using _app = await openApp("/research");
    await page.getByLabelText("Research question").fill("What does the data show?");
    const models = page.getByRole("combobox", { name: "Add a model" });
    await models.selectOptions(page.getByRole("option", { name: /gpt-5\.4/i }));
    await models.selectOptions(page.getByRole("option", { name: /Claude Opus 4\.6/ }));
    await page
      .getByLabelText("Add files")
      .upload([new File(["a,b"], "trial.sav"), new File(["x"], "model.R")]);
    await expect.element(page.getByRole("button", { name: "× trial.sav" })).toBeVisible();
    await expect.element(page.getByRole("button", { name: "× model.R" })).toBeVisible();
    await page.getByRole("button", { name: "Review message" }).click();
    await expect.element(page.getByText(/Attached files: /)).toBeVisible();
    await page.getByRole("button", { name: "Send to selected models" }).click();
    await vi.waitFor(() => expect(calls).toHaveLength(2));
    for (const call of calls)
      expect(call.initialMessage.attachments).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ type: "file", name: "trial.sav" }),
          expect.objectContaining({ type: "file", name: "model.R" }),
        ]),
      );
    await vi.waitFor(() =>
      expect(folder.json("discussion.json").current.question).toMatch(
        /Attached files: .*trial\.sav/,
      ),
    );
    await page.getByRole("button", { name: "× model.R" }).click();
    await expect.element(page.getByRole("button", { name: "× trial.sav" })).toBeVisible();
    await expect.element(page.getByRole("button", { name: "× model.R" })).not.toBeInTheDocument();
  });

  it("selects the study of an open chat and brings later chat replies back to the group", async () => {
    const other = ProjectId.make("project-other");
    const thread = threadWithHistory("naps", 2);
    const messages = thread.runs.map((run, i) => ({
      id: MessageId.make("naps-assistant-" + i),
      threadId: thread.id,
      runId: run.id,
      nodeId: null,
      role: "assistant" as const,
      text: "Answer " + i + " for naps.",
      attachments: [],
      streaming: false,
      createdBy: "agent" as const,
      creationSource: "provider" as const,
      createdAt: run.requestedAt,
      updatedAt: run.requestedAt,
    }));
    using _environment = installFakeEnvironment([{ ...thread, messages }], {
      extraProjects: [{ id: other, title: "Other study" }],
    });
    using _folder = installStudyFolder({
      "Kepler/data/discussion.json": JSON.stringify({
        current: { history: [], question: "Do naps help?", ids: ["naps"], team: [] },
      }),
    });
    await page.viewport(1280, 850);
    await using _app = await openApp("/research");
    const study = page.getByLabelText("Research project");
    const room = page.getByRole("button", { name: "Research tools", exact: true });
    await study.selectOptions(PROJECT_ID);
    await expect.element(page.getByText("Answer 0 for naps.").first()).toBeVisible();
    await page.getByText("You continued this in its chat. Latest reply").click();
    await expect.element(page.getByText("Answer 1 for naps.").first()).toBeVisible();
    await page.getByLabelText("Share this later reply with the group").click();
    await page.getByLabelText("Research question").fill("Next?");
    await page
      .getByRole("combobox", { name: "Add a model" })
      .selectOptions(page.getByRole("option", { name: /GPT-5\.4/ }));
    await page.getByRole("button", { name: "Review message" }).click();
    await expect.element(page.getByText("Review the exact message")).toBeVisible();
    expect(document.querySelector("pre")?.textContent).toContain("Answer 1 for naps.");
    await page.getByRole("button", { name: "Back", exact: true }).click();

    await study.selectOptions(other);
    await page.getByText("Thread naps").first().click();
    await expect.element(page.getByText("naps: question 1")).toBeVisible();
    await room.click();
    await expect.element(study).toHaveValue(PROJECT_ID);
  });
  it("keeps a finished discussion readable on a computer that does not have its chats", async () => {
    const thread = threadWithHistory("siesta", 1);
    const reply = {
      id: MessageId.make("siesta-reply"),
      threadId: thread.id,
      runId: thread.runs[0]!.id,
      nodeId: null,
      role: "assistant" as const,
      text: "Naps help a little.",
      attachments: [],
      streaming: false,
      createdBy: "agent" as const,
      creationSource: "provider" as const,
      createdAt: thread.runs[0]!.requestedAt,
      updatedAt: thread.runs[0]!.requestedAt,
    };
    let moved = "";
    {
      using _environment = installFakeEnvironment([{ ...thread, messages: [reply] }]);
      using folder = installStudyFolder({
        "Kepler/data/discussion.json": JSON.stringify({
          current: { history: [], question: "Do naps help?", ids: ["siesta"], team: [] },
        }),
      });
      await using _app = await openApp("/research");
      await vi.waitFor(() =>
        expect(folder.json("discussion.json").current.answers).toEqual([
          { id: "siesta", title: "Codex · GPT-5.4", text: "Naps help a little." },
        ]),
      );
      moved = folder.files.get("Kepler/data/discussion.json")!;
    }
    localStorage.clear();
    using _other = installFakeEnvironment([]);
    using _folder = installStudyFolder({ "Kepler/data/discussion.json": moved });
    await using _app = await openApp("/research");
    await expect.element(page.getByText("Naps help a little.")).toBeVisible();
    await expect.element(page.getByText(/chat is not listed on this computer/)).toBeVisible();
    await page.getByLabelText("Research question").fill("Why?");
    await page
      .getByRole("combobox", { name: "Add a model" })
      .selectOptions(page.getByRole("option", { name: /GPT-5\.4/ }));
    await page.getByRole("button", { name: "Review message" }).click();
    await expect.element(page.getByText("Review the exact message")).toBeVisible();
    expect(document.querySelector("pre")?.textContent).toContain("Naps help a little.");
  });
  it("combines a round into one answer above the separate ones", async () => {
    const providers = [
      CODEX_PROVIDER,
      { ...CLAUDE_PROVIDER, auth: { status: "authenticated" as const, type: "max" } },
    ];
    const threads = (["nap-yes", "nap-no"] as const).map((id) => {
      const thread = threadWithHistory(id, 1);
      const run = thread.runs[0]!;
      const reply = {
        id: MessageId.make(id + "-reply"),
        threadId: thread.id,
        runId: run.id,
        nodeId: null,
        role: "assistant" as const,
        text: `Answer from ${id}.`,
        attachments: [],
        streaming: false,
        createdBy: "agent" as const,
        creationSource: "provider" as const,
        createdAt: run.requestedAt,
        updatedAt: run.requestedAt,
      };
      return { ...thread, messages: [reply] };
    });
    using _environment = installFakeEnvironment(threads, { providers });
    using folder = installStudyFolder({
      "Kepler/data/discussion.json": JSON.stringify({
        current: {
          history: [],
          question: "Do naps help?",
          ids: ["nap-yes", "nap-no"],
          team: roomChoices(providers as unknown as Parameters<typeof roomChoices>[0]).map(
            (choice) => choice.key,
          ),
        },
      }),
    });
    const calls: { message: { text: string } }[] = [];
    using _launch = answerRpc(ORCHESTRATION_V2_WS_METHODS.launchThread, (input) => {
      calls.push(input as (typeof calls)[number]);
      return Effect.succeed({ threadId: (input as { threadId: string }).threadId, sequence: 1 });
    });
    await page.viewport(1280, 850);
    await using _app = await openApp("/research");
    // The round is shown once, not again under the project's conversations.
    await expect.element(page.getByText("Answer from nap-no.")).toBeVisible();
    await page.getByRole("button", { name: "Combine into one answer" }).click();
    await expect.element(page.getByText("Review the exact message")).toBeVisible();
    await expect.element(page.getByText("This message may cost money")).not.toBeInTheDocument();
    expect(calls).toHaveLength(0);
    const message = document.querySelector("pre")!.textContent;
    expect(message).toContain("The question was: Do naps help?");
    expect(message).toContain("Answer from nap-yes.");
    expect(message).toContain("Answer from nap-no.");
    await page.getByRole("button", { name: "Send to selected models" }).click();
    await expect.element(page.getByText("Combined answer")).toBeVisible();
    await expect.element(page.getByText(/^Answers from each AI/)).toBeVisible();
    expect(calls).toHaveLength(1);
    expect(folder.json("discussion.json").current).toMatchObject({
      ids: ["nap-yes", "nap-no"],
      combined: { title: expect.stringContaining("Claude"), text: "" },
    });
  });
  it("asks before a re-run and saves what the app recorded, not what the reviewer claims", async () => {
    const thread = threadWithHistory("rerun", 2);
    const last = thread.runs[1]!;
    const command = (id: string, input: string, over: object) => ({
      ...thread.items[0]!,
      id: TurnItemId.make(id),
      runId: last.id,
      ordinal: 10 + id.length,
      type: "command_execution" as const,
      input,
      ...over,
    });
    const items = [
      ...thread.items,
      command("a", "Rscript analysis.R", { exitCode: 0, outputOmitted: true }),
      command("bb", "python3 table2.py", { exitCode: 1 }),
    ] as typeof thread.items;
    const messages = thread.runs.map((run, i) => ({
      id: MessageId.make("rerun-assistant-" + i),
      threadId: thread.id,
      runId: run.id,
      nodeId: null,
      role: "assistant" as const,
      text: i ? "Table 2 matches." : "May I use R 4.4?",
      attachments: [],
      streaming: false,
      createdBy: "agent" as const,
      creationSource: "provider" as const,
      createdAt: run.requestedAt,
      updatedAt: run.requestedAt,
    }));
    using _environment = installFakeEnvironment([{ ...thread, items, messages }]);
    using _output = answerRpc(ORCHESTRATION_V2_WS_METHODS.getTurnItem, () =>
      Effect.succeed({ item: { ...items.at(-2)!, output: "mean 4.2" } }),
    );
    const draft = { ...emptyDraft, body: "The mean was 4.2." };
    const entry = { id: "r", at: "2026-01-01T00:00:00Z", task: "Re-run my analysis" };
    const job = { id: "rerun", label: "Reviewer", key: "test", role: "Re-run my analysis" };
    using folder = installStudyFolder({
      "Kepler/data/draft.json": JSON.stringify(draft),
      "Kepler/data/reviews.json": JSON.stringify({ items: [entry] }),
      "Kepler/data/reviews/r.json": JSON.stringify({
        ...entry,
        draft,
        checked: [],
        decisions: [],
        rounds: [{ at: entry.at, stage: "review", jobs: [job] }],
      }),
    });
    await using _app = await openApp("/research");
    await page.getByRole("button", { name: /Manuscript studio/ }).click();
    await page.getByRole("button", { name: /2 · Review/ }).click();
    await page.getByRole("button", { name: "Record completed report" }).click();
    await expect.element(page.getByText("Commands it ran · 2")).toBeVisible();
    await expect.element(page.getByText(/Ended with an error/)).toBeVisible();
    await vi.waitFor(() =>
      expect(folder.json("reviews/r.json").rounds[0].jobs[0]).toMatchObject({
        answer: "Table 2 matches.",
        commands: {
          total: 2,
          complete: true,
          runs: [
            { command: "Rscript analysis.R", outcome: "finished", output: "mean 4.2" },
            { command: "python3 table2.py", outcome: "error", exitCode: 1 },
          ],
        },
      }),
    );

    await page.getByLabelText("Review type").selectOptions("Re-run my analysis");
    await page
      .getByRole("combobox", { name: "Add a reviewer" })
      .selectOptions(page.getByRole("option", { name: /GPT-5\.4/ }));
    await page.getByRole("button", { name: "Check before sending" }).click();
    const send = page.getByRole("button", { name: "Send to reviewers" });
    await expect.element(send).toBeDisabled();
    await page.getByLabelText("I trust the scripts in this study folder").click();
    await expect.element(send).toBeEnabled();
  });
  it("asks before a pay-per-use account gets a message and stops at the monthly limit", async () => {
    using _environment = installFakeEnvironment([], {
      providers: [
        { ...CLAUDE_PROVIDER, auth: { status: "authenticated", type: "apiKey", label: "API key" } },
      ],
    });
    using _folder = installStudyFolder();
    const calls: unknown[] = [];
    using _launch = answerRpc(ORCHESTRATION_V2_WS_METHODS.launchThread, (input) => {
      calls.push(input);
      return Effect.die("The account has no credit left");
    });
    const totals = {
      uncachedInputTokens: 1,
      cachedInputTokens: 0,
      cacheCreationTokens: 0,
      outputTokens: 1,
      reasoningTokens: 0,
    };
    let spent = 3;
    using _usage = answerRpc(WS_METHODS.serverGetUsageSummary, () =>
      Effect.succeed({
        contractVersion: 6,
        readAt: "2026-01-02T00:00:00Z",
        timeZone: "UTC",
        sinceDay: "2026-01-01",
        untilDay: "2026-01-02",
        buckets: [
          {
            day: "2026-01-02",
            provider: "claude",
            model: "claude-opus-4-6",
            totals,
            costUsd: spent,
            t3CostUsd: spent,
            cacheSavingsUsd: 0,
            costSource: "modelPriced",
            records: 1,
            unpricedRecords: 0,
            sessions: 2,
          },
        ],
        sources: [
          {
            fingerprint: { hostId: "h", provider: "claude", resolvedHomePath: "/h", volumeId: "" },
            status: "ok",
            scannedFiles: 1,
            skippedFiles: 0,
            malformedRecords: 0,
            distinctSessions: 2,
            message: null,
          },
        ],
        pricing: { status: "fresh", source: "test", fetchedAt: null, knownModels: 1 },
        scanDurationMs: 1,
      }),
    );
    const agree = page.getByLabelText("Yes, send this to accounts that charge for each use");
    {
      await using _app = await openApp("/research");
      await page.getByLabelText("Research question").fill("Which estimates disagree?");
      await page
        .getByRole("combobox", { name: "Add a model" })
        .selectOptions(page.getByRole("option", { name: /Claude Opus 4\.6/ }));
      await page.getByRole("button", { name: "Review message" }).click();
      const send = page.getByRole("button", { name: "Send to selected models" });
      const limit = page.getByLabelText(/Monthly limit for each AI company/);
      await expect.element(page.getByText(/\$3\.00 spent from Kepler this month/)).toBeVisible();
      await expect.element(page.getByText(/about \$1\.50 on average/)).toBeVisible();
      await expect.element(send).toBeDisabled();
      await limit.fill("3");
      await agree.click();
      await expect.element(page.getByText(/You reached your monthly limit/)).toBeVisible();
      await expect.element(send).toBeDisabled();
      await limit.fill("4");
      await expect
        .element(page.getByText(/probably take you past your monthly limit/))
        .toBeVisible();
      await expect.element(send).toBeDisabled();
      // Another chat spends past the new limit while this message is on screen.
      await limit.fill("5");
      spent = 6;
      await send.click();
      await expect.element(page.getByText(/^Not sent\./)).toBeVisible();
      expect(calls).toHaveLength(0);
      await limit.fill("9");
      // Going back cancels the consent as well as the message.
      await page.getByRole("button", { name: "Back", exact: true }).click();
      await page.getByRole("button", { name: "Review message" }).click();
      await expect.element(agree).not.toBeChecked();
      await expect.element(send).toBeDisabled();
      await agree.click();
      await send.click();
      // A start that failed is reported and left alone, since sending again could cost twice.
      await expect.element(page.getByText(/^Launch unconfirmed\./)).toBeVisible();
      expect(calls).toHaveLength(1);
    }
    // The ordinary chat keeps the same promise.
    await using _chat = await openApp("/");
    const composer = page.getByTestId("composer-editor");
    await composer.fill("Which estimates disagree?");
    const press = async (name: string) => {
      const button = page.getByRole("button", { name });
      await expect.element(button).toBeEnabled();
      button.element().focus();
      await userEvent.keyboard("{Enter}");
      await expect.element(button).not.toBeInTheDocument();
    };
    await userEvent.keyboard("{Enter}");
    await press("Do not send");
    expect(calls).toHaveLength(1);
    await composer.click();
    await userEvent.keyboard("{Enter}");
    await expect.element(agree).toBeVisible();
    agree.element().focus();
    await userEvent.keyboard(" ");
    await press("Send, and do not ask again in this chat");
    await vi.waitFor(() => expect(calls).toHaveLength(2));
  });
  it("explains a used-up account and prepares a second opinion that only a plan may answer", async () => {
    const prompt = roomPrompt(
      "ask",
      "Do naps help?",
      [{ title: "Nap trial", text: "Naps helped 9 of 10.", ref: 2 }],
      [],
    );
    const messagesOf = (thread: ReturnType<typeof threadWithHistory>, texts: string[]) =>
      texts.map((text, i) => ({
        id: MessageId.make(thread.id + "-" + i),
        threadId: thread.id,
        runId: thread.runs[0]!.id,
        nodeId: null,
        role: i ? ("assistant" as const) : ("user" as const),
        text,
        attachments: [],
        streaming: false,
        createdBy: "agent" as const,
        creationSource: "provider" as const,
        createdAt: thread.runs[0]!.requestedAt,
        updatedAt: thread.runs[0]!.requestedAt,
      }));
    const answered = threadWithHistory("answered", 1);
    const limited = threadWithHistory("limited", 1);
    using _environment = installFakeEnvironment(
      [
        { ...answered, messages: messagesOf(answered, [prompt, "Yes, they help [S2]."]) },
        {
          ...limited,
          runs: limited.runs.map((run) => ({ ...run, status: "failed" as const })),
          messages: messagesOf(limited, [prompt]),
          shell: { status: "failed", lastErrorClass: "usage_limit" },
        },
      ],
      {
        providers: [
          CODEX_PROVIDER,
          { ...CLAUDE_PROVIDER, auth: { status: "authenticated", type: "apiKey" } },
          {
            ...CLAUDE_PROVIDER,
            instanceId: "plan",
            displayName: "My plan",
            auth: { status: "authenticated", type: "max" },
          },
        ],
      },
    );
    using _folder = installStudyFolder({
      "Kepler/data/sources.json": JSON.stringify({
        next: 3,
        items: [
          { id: "a", ref: 1, title: "Other", text: "Private excerpt." },
          { id: "b", ref: 2, title: "Nap trial", text: "Naps helped 9 of 10." },
        ],
      }),
    });
    const launch = vi.fn(() => Effect.never);
    using _launch = answerRpc(ORCHESTRATION_V2_WS_METHODS.launchThread, launch);
    await page.viewport(1280, 850);
    await using _app = await openApp("/research");
    await expect
      .element(page.getByText(/reached its usage limit\. Nothing was sent/))
      .toBeVisible();
    await page.getByRole("button", { name: "Get a second opinion" }).click();
    await expect
      .element(page.getByLabelText("Research question"))
      .toHaveValue(
        "Give a second opinion on the selected answer. Say where you agree, what you doubt and what is missing.\n\nThe question was: Do naps help?",
      );
    await expect.element(page.getByText("My plan · Claude Opus 4.6").last()).toBeVisible();
    await page.getByRole("button", { name: "Review message" }).click();
    await expect.element(page.getByText("Review the exact message")).toBeVisible();
    const message = document.querySelector("pre")?.textContent;
    expect(message).toContain("Yes, they help [S2].");
    expect(message).toContain("Naps helped 9 of 10.");
    expect(message).not.toContain("Private excerpt.");
    await expect.element(page.getByText("This message may cost money")).not.toBeInTheDocument();
    expect(launch).not.toHaveBeenCalled();
  });
  it("previews a two-provider review and screens papers beside chat without sending", async () => {
    using _environment = installFakeEnvironment([], {
      providers: [CODEX_PROVIDER, CLAUDE_PROVIDER],
    });
    using _folder = installStudyFolder({
      "Kepler/data/draft.json": JSON.stringify({
        ...emptyDraft,
        title: "Sleep and recall",
        body: "A replication study.",
      }),
    });
    const launch = vi.fn(() => Effect.never);
    using _launch = answerRpc(ORCHESTRATION_V2_WS_METHODS.launchThread, launch);
    await page.viewport(1280, 800);
    await using _app = await openApp("/");
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    await button("Literature review").click();
    await button("Screen papers for a systematic review").click();
    await expect.element(page.getByText("Systematic review screening")).toBeVisible();
    await button("Back to sources").click();
    await button("Go to manuscript").click();
    const pages = page.getByRole("group", { name: "Manuscript pages" });
    await expect.element(pages.getByText("A replication study.")).toBeVisible();
    await button("Review and export").click();
    await expect.element(page.getByLabelText("Review type")).toHaveValue("Review swarm");
    const models = page
      .getByRole("combobox")
      .filter({ has: page.getByRole("option", { name: "Add a reviewer from Providers" }) });
    await models.selectOptions(models.getByRole("option", { name: /gpt-5\.4/i }));
    await models.selectOptions(models.getByRole("option", { name: /Claude Opus 4\.6/ }));
    await button("Check before sending").click();
    await expect.element(page.getByText(/manuscript \(words: 3\)/)).toBeVisible();
    await expect
      .element(page.getByRole("list", { name: "Who receives this" }).getByRole("listitem").nth(1))
      .toBeVisible();
    await button("Evidence and data").click();
    await expect.element(page.getByText("Analysis data")).toBeVisible();
    await expect.element(page.getByLabelText("Manuscript text")).not.toBeInTheDocument();
    await button("Back to manuscript").click();
    await expect.element(pages.getByText("A replication study.")).toBeVisible();
    await button("Review and export").click();
    await button("Review").click();
    await expect.element(page.getByRole("list", { name: "Who receives this" })).toBeVisible();
    await button("Back to manuscript").click();
    pages.getByLabelText("Document input").element().focus();
    await userEvent.keyboard("Revised ");
    await button("Review and export").click();
    await expect.element(button("Check before sending")).toBeVisible();
    await expect
      .element(page.getByRole("list", { name: "Who receives this" }))
      .not.toBeInTheDocument();
    await button("Check before sending").click();
    await expect.element(page.getByText(/manuscript \(words: 4\)/)).toBeVisible();
    await button("Back to manuscript").click();
    await expect
      .element(page.getByTestId("composer-editor"))
      .toHaveTextContent("Help me with a literature review. My question is:");
    expect(launch).not.toHaveBeenCalled();
    await closeManuscript();
  });
  it("previews distinct manuscript reviewer roles before launching two independent chats", async () => {
    using _environment = installFakeEnvironment([], {
      providers: [CODEX_PROVIDER, CLAUDE_PROVIDER],
    });
    using _folder = installStudyFolder();
    const calls: unknown[] = [];
    using _launch = answerRpc(ORCHESTRATION_V2_WS_METHODS.launchThread, (input) => {
      calls.push(input);
      return Effect.never;
    });
    await using _app = await openApp("/research");
    await page.getByRole("button", { name: /Manuscript studio/ }).click();
    await page.getByLabelText("Manuscript text").fill("A replication study");
    await page.getByText("Analysis data").click();
    await page
      .getByLabelText("Analysis file")
      .upload([new File(["ID,result\n01,3\n01,5"], "measurements.csv")]);
    await expect.element(page.getByText("Data records · 2")).toBeVisible();
    await page.getByRole("button", { name: "Continue to review" }).click();
    const models = page
      .getByRole("combobox")
      .filter({ has: page.getByRole("option", { name: "Add a reviewer from Providers" }) });
    await models.selectOptions(models.getByRole("option", { name: /gpt-5\.4/i }));
    await models.selectOptions(models.getByRole("option", { name: /Claude Opus 4\.6/ }));
    await page.getByRole("button", { name: "Check before sending" }).click();
    const recipients = page.getByRole("list", { name: "Who receives this" });
    await expect.element(recipients.getByRole("listitem").nth(1)).toBeVisible();
    await expect.element(page.getByText(/manuscript \(words: 3\)/)).toBeVisible();
    await page.getByText("CSV data check", { exact: true }).click();
    await page.getByLabelText("Identifier column").selectOptions("ID");
    await expect.element(page.getByText("Records sharing an ID · 2")).toBeVisible();
    expect(calls).toHaveLength(0);
    await page.getByRole("button", { name: "Send to reviewers" }).click();
    await vi.waitFor(() => expect(calls).toHaveLength(2));
    for (const role of ["Methods and design", "Statistics and uncertainty"])
      expect(calls).toContainEqual(
        expect.objectContaining({
          initialMessage: expect.objectContaining({
            text: expect.stringContaining("Role: " + role),
          }),
        }),
      );
  });
  it("keeps a question and evidence while switching tasks without sending them", async () => {
    using _environment = installFakeEnvironment([], {
      providers: [CODEX_PROVIDER, CLAUDE_PROVIDER],
    });
    using _folder = installStudyFolder();
    const launch = vi.fn(() => Effect.never);
    using _launch = answerRpc(ORCHESTRATION_V2_WS_METHODS.launchThread, launch);
    await page.viewport(1280, 850);
    await using _app = await openApp("/research");
    await page.getByRole("button", { name: "Plan a study" }).click();
    await page.getByRole("button", { name: "Select both models" }).click();
    await page.getByRole("button", { name: /^Sources/ }).click();
    await page.getByText("Add excerpt", { exact: true }).click();
    await page.getByLabelText("Citation and page").fill("Field survey p. 5");
    await page.getByLabelText("Source text").fill("Most observations were made at noon.");
    await page.getByRole("button", { name: "Save excerpt" }).click();
    await page.getByRole("checkbox", { name: /Field survey/ }).click();
    await page.getByRole("button", { name: /Back to chat/ }).click();
    await expect
      .element(page.getByLabelText("Research question"))
      .toHaveValue(
        "Help me turn this topic into a testable research question. Ask about my population, comparison and outcome first.",
      );
    await page.getByRole("button", { name: "Review message" }).click();
    await expect.element(page.getByText(/Most observations were made/).last()).toBeVisible();
    expect(launch).not.toHaveBeenCalled();
  });
  it("lets a new researcher try citation checking before creating a project or signing in", async () => {
    using _environment = installFakeEnvironment([], {
      providers: [],
      emptyHome: { newProjectsRoot: "/home/researcher/Studies" },
    });
    const launch = vi.fn(() => Effect.never);
    using _launch = answerRpc(ORCHESTRATION_V2_WS_METHODS.launchThread, launch);
    await page.viewport(390, 844);
    await using _app = await openApp("/");
    await expect.element(page.getByText("/home/researcher/Studies")).toBeVisible();
    const name = page.getByRole("textbox", { name: "Project name" });
    await name.fill("Sleep study");
    await page.getByText("Try an example study without an account").click();
    await page.getByRole("button", { name: /A · Readmission/ }).click();
    await page.getByText(/Citation review/).click();
    await expect.element(page.getByText(/Check which group this number/)).toBeVisible();
    await expect.element(name).toHaveValue("Sleep study");
    expect(launch).not.toHaveBeenCalled();
  });
  it("offers local work without a configured model and shows the next step for a draft", async () => {
    using _environment = installFakeEnvironment([], { providers: [] });
    using _folder = installStudyFolder();
    await page.viewport(390, 844);
    await using _app = await openApp("/research");
    await expect.element(page.getByText(/One account is enough/)).toBeVisible();
    await page.getByText("Try an example study without an account").click();
    await page.getByRole("button", { name: /A · Readmission/ }).click();
    await expect.element(page.getByText(/A swaps the groups/)).toBeVisible();
    await page.getByText(/Citation review/).click();
    await expect.element(page.getByText(/Check which group this number/)).toBeVisible();
    await page.getByRole("button", { name: /B · Readmission/ }).click();
    await expect.element(page.getByText(/Correct. B matches/)).toBeVisible();
    await page.getByRole("button", { name: /Manuscript studio/ }).click();
    await page.getByLabelText("Manuscript text").fill("");
    await page.getByText("Start from a template").click();
    await page.getByRole("button", { name: "Use template" }).click();
    await expect
      .element(page.getByLabelText("Manuscript text"))
      .toHaveValue(
        "## Abstract\n\n## Introduction\n\n## Methods\n\n## Results\n\n## Discussion\n\n## References\n\n",
      );
    await page.getByLabelText("Manuscript text").fill("An unfinished paper");
    await page.getByRole("button", { name: "Continue to review" }).click();
    await expect.element(page.getByText(/Choose a reviewer to see/)).toBeVisible();
    await page.getByRole("button", { name: /1 · Draft/ }).click();
    await expect.element(page.getByLabelText("Manuscript text")).toHaveValue("An unfinished paper");
  });
  it("opens guided setup for the account a researcher already has", async () => {
    using _environment = installFakeEnvironment([], {
      providers: [{ ...CODEX_PROVIDER, auth: { status: "unauthenticated" } }],
    });
    using _folder = installStudyFolder();
    await using _app = await openApp("/research");
    await expect.element(page.getByText("I use ChatGPT")).toBeVisible();
    await expect
      .element(page.getByText("Set up", { exact: true }))
      .toHaveAttribute("href", expect.stringContaining("/welcome?setup=codex"));
  });
  it("offers the only connected model in one click and starts on a one-reviewer task", async () => {
    using _environment = installFakeEnvironment([], { providers: [CODEX_PROVIDER] });
    using _folder = installStudyFolder();
    await using _app = await openApp("/research");
    await page.getByRole("button", { name: /^Use .*GPT-5\.4/ }).click();
    await expect.element(page.getByText("Who should answer? · 1/4")).toBeVisible();
    await page.getByRole("button", { name: /Manuscript studio/ }).click();
    await page.getByRole("button", { name: /2 · Review/ }).click();
    await expect.element(page.getByLabelText("Review type")).toHaveValue("Audit my study");
  });
  it("moves a study out of the browser once, with one permanent number per source", async () => {
    using _environment = installFakeEnvironment([], { providers: [] });
    using folder = installStudyFolder();
    const key = "kepler:sources:v1:" + ENVIRONMENT_ID + ":" + PROJECT_ID;
    const [a, b] = ["a", "b"].map((id) => ({ id, title: "Paper " + id, text: "Text of " + id }));
    localStorage.setItem(key, JSON.stringify([a, b]));
    const draft = {
      title: "Old study",
      body: "A claim [S1].",
      notes: "",
      template: "IMRaD",
      guide: "General",
      sources: [b],
      artifact: "",
      filename: "",
    };
    localStorage.setItem(key + ":studio:1", JSON.stringify({ draft, history: [] }));
    await using _app = await openApp("/research");
    await page.getByRole("button", { name: /Manuscript studio/ }).click();
    await expect.element(page.getByLabelText("Manuscript text")).toHaveValue("A claim [S1].");
    await vi.waitFor(() => expect(folder.json("draft.json")?.sources[0].ref).toBe(1));
    // The manuscript already called paper b [S1], so it keeps that number in the library too.
    expect(folder.json("sources.json")).toMatchObject({
      next: 3,
      items: [
        { id: "a", ref: 2 },
        { id: "b", ref: 1 },
      ],
    });
  });

  it("never writes over a draft that changed elsewhere", async () => {
    using _environment = installFakeEnvironment([], { providers: [] });
    using folder = installStudyFolder();
    await using _app = await openApp("/research");
    await page.getByRole("button", { name: /Manuscript studio/ }).click();
    const text = page.getByLabelText("Manuscript text");
    await text.fill("Mine");
    await vi.waitFor(() => expect(folder.json("draft.json")?.body).toBe("Mine"));
    const other = JSON.stringify({ ...folder.json("draft.json"), body: "Theirs" });
    folder.files.set("Kepler/data/draft.json", other);
    await text.fill("Mine again");
    await expect.element(page.getByText(/changed somewhere else/)).toBeVisible();
    expect(folder.files.get("Kepler/data/draft.json")).toBe(other);
    await page.getByRole("button", { name: "Use the file" }).click();
    await expect.element(text).toHaveValue("Theirs");
  });

  it("compares a review with the current draft before the first Word save", async () => {
    using _environment = installFakeEnvironment([]);
    const draft = {
      ...emptyDraft,
      body: "Results [S1, S2].",
      filename: "data.csv",
      artifact: "x\n1",
    };
    const entry = { id: "audit", at: "2026-01-01T00:00:00Z", task: "Audit my study" };
    using folder = installStudyFolder({
      "Kepler/data/draft.json": JSON.stringify({
        ...draft,
        body: "Results [S2].",
        artifact: "x\n2",
      }),
      "Kepler/data/reviews.json": JSON.stringify({ items: [entry] }),
      "Kepler/data/reviews/audit.json": JSON.stringify({
        ...entry,
        draft,
        checked: [],
        decisions: [],
        rounds: [
          {
            at: entry.at,
            stage: "review",
            jobs: [
              {
                id: "methods",
                label: "Reviewer",
                key: "test",
                role: "Methods",
                answer: "Check the inputs.",
              },
            ],
          },
        ],
      }),
    });
    await using _app = await openApp("/research");
    await page.getByRole("button", { name: /Manuscript studio/ }).click();
    await page.getByRole("button", { name: "Compare versions" }).click();
    await expect.element(page.getByRole("combobox", { name: "Before" })).toHaveValue("reviewed");
    await expect.element(page.getByText(/Analysis input changed/)).toBeVisible();
    await page.getByText(/Changed citation counts/).click();
    await expect.element(page.getByText("[S1] 1 → 0")).toBeVisible();
    expect(folder.files.has("Kepler/Main.docx")).toBe(false);
  });

  it("reviews a coauthor's Word edits before importing and keeps the previous draft recoverable", async () => {
    using _environment = installFakeEnvironment([]);
    const current = {
      ...emptyDraft,
      title: "Sleep and delayed recall",
      body: "My own text [S1].",
      notes: "Private notes",
      sources: [{ id: "s", ref: 1, title: "Trial", text: "Average recall improved." }],
    };
    using folder = installStudyFolder({ "Kepler/data/draft.json": JSON.stringify(current) });
    const launch = vi.fn(() => Effect.never);
    using _launch = answerRpc(ORCHESTRATION_V2_WS_METHODS.launchThread, launch);
    await page.viewport(1320, 880);
    await using _app = await openApp("/research");
    await page.getByRole("button", { name: /Manuscript studio/ }).click();
    const text = page.getByLabelText("Manuscript text");
    await expect.element(text).toHaveValue(current.body);
    const original = new Map(folder.files);
    const file = await revisedPaper();
    const choose = page.getByLabelText("Import manuscript");
    await choose.upload([file]);
    await expect.element(page.getByText("Choose how to handle tracked changes")).toBeVisible();
    const replace = page.getByRole("button", { name: "Replace draft text" });
    await expect.element(replace).toBeDisabled();
    await expect.element(page.getByLabelText("Manuscript changes")).toBeVisible();
    await page.getByRole("button", { name: "Original text" }).click();
    await expect.element(page.getByText(/20% after sleep/)).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(text).toHaveValue(current.body);
    expect(folder.files).toEqual(original);
    await choose.upload([file]);
    await page.getByRole("button", { name: "Decide one by one" }).click();
    const oneEdit = page.getByRole("button", { name: "Change 2: replace “[S1]” with “[S2]”" });
    oneEdit.element().focus();
    await userEvent.keyboard("{Enter}");
    await expect.element(oneEdit).toHaveAttribute("aria-pressed", "false");
    await expect.element(replace).toBeEnabled();
    await page.getByRole("button", { name: "With edits accepted" }).click();
    await expect.element(page.getByText(/^## Results\s+Recall improved by 10%/)).toBeVisible();
    await page.getByRole("button", { name: "Compare with current draft" }).click();
    await expect.element(page.getByText(/Changed citation counts/)).toBeVisible();
    expect(folder.files).toEqual(original);
    await expect.element(replace).toBeEnabled();
    replace.element().focus();
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => folder.json("draft.json")?.body).toContain("10% after sleep [S2]");
    expect(folder.json("versions/1.json")).toEqual(current);
    expect(folder.json("draft.json")).toMatchObject({
      title: current.title,
      notes: current.notes,
      sources: current.sources,
    });
    // The same text again: only the comments are new, so no version is added.
    await choose.upload([file]);
    await page.getByRole("button", { name: "With edits accepted" }).click();
    await expect.element(replace).toBeDisabled();
    page
      .getByRole("checkbox", { name: /Add these comments to my notes/ })
      .element()
      .focus();
    await userEvent.keyboard(" ");
    page.getByRole("button", { name: "Add comments to notes" }).element().focus();
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => folder.json("draft.json")?.notes).toContain("Coauthor: I will look");
    expect(folder.json("draft.json")?.notes).toMatch(/^Private notes\n\n/u);
    expect(folder.files.has("Kepler/data/versions/2.json")).toBe(false);
    expect(folder.files.has("Kepler/Main.docx")).toBe(false);
    expect(launch).not.toHaveBeenCalled();
  });

  it("imports a LaTeX project with numbered citations and gives back the author's own keys", async () => {
    using _environment = installFakeEnvironment([]);
    using folder = installStudyFolder();
    const main = String.raw`\\documentclass{article}
\\title{Naps and memory}
\\begin{document}
\\section{Introduction}
Naps improved recall by 41\\% \\citep[p.~4]{garcia2025,lost}.
\\input{methods} The mean $\frac{a}{b}$ and $\frac{a$ differ.
\\bibliography{refs}
\\end{document}`;
    const { default: JSZip } = await import("jszip");
    const zip = new JSZip();
    zip.file("paper/main.tex", main);
    zip.file(
      "paper/refs.bib",
      "@article{garcia2025, title={Naps help}, doi={10.1/nap}, year=2025}\n@book{unused, title={Not cited}}",
    );
    await using _app = await openApp("/research");
    await page.getByRole("button", { name: /Manuscript studio/ }).click();
    await page
      .getByLabelText("Import manuscript")
      .upload([new File([await zip.generateAsync({ type: "blob" })], "paper.zip")]);
    await expect
      .element(page.getByText("Cited papers found: 1. New in your sources: 1."))
      .toBeVisible();
    await expect.element(page.getByText(/Parts that were not included · methods/u)).toBeVisible();
    await expect
      .element(page.getByText(/Citations without a matching reference · lost/u))
      .toBeVisible();
    page.getByRole("button", { name: "Import text" }).element().focus();
    await userEvent.keyboard("{Enter}");
    const body = main.replace("{garcia2025,", "{[S1],");
    await expect.element(page.getByLabelText("Manuscript text")).toHaveValue(body);
    await expect.element(page.getByLabelText("Study title")).toHaveValue("Naps and memory");
    await expect.poll(() => folder.json("draft.json")?.body).toBe(body);
    expect(folder.json("sources.json").items).toHaveLength(1);
    await expect
      .element(page.getByRole("button", { name: "Create Main.docx" }))
      .not.toBeInTheDocument();
    await page.getByText("Equations", { exact: true }).click();
    await page.getByRole("button", { name: "Show equations" }).click();
    await expect.element(page.getByText(/could not show: 1/u)).toBeVisible();
    expect(document.querySelectorAll("mfrac")).toHaveLength(1);
    await page.getByRole("button", { name: "Save version" }).click();
    await expect.poll(() => folder.files.get("Kepler/Versions/v001.tex")).toBe(main);
  });

  it("blocks manuscript replacement if the study cannot store a recovery version", async () => {
    using _environment = installFakeEnvironment([]);
    const current = { ...emptyDraft, body: "Only copy" };
    using folder = installStudyFolder({
      "Kepler/data/draft.json": JSON.stringify(current),
      "Kepler/data/versions.json": "invalid",
    });
    await using _app = await openApp("/research");
    await page.getByRole("button", { name: /Manuscript studio/ }).click();
    await expect.element(page.getByLabelText("Manuscript text")).toHaveValue(current.body);
    const original = new Map(folder.files);
    await page.getByLabelText("Import manuscript").upload([new File(["New copy"], "new.md")]);
    await expect.element(page.getByRole("button", { name: "Replace draft text" })).toBeEnabled();
    page.getByRole("button", { name: "Replace draft text" }).element().focus();
    await userEvent.keyboard("{Enter}");
    await expect.element(page.getByText(/Could not keep the previous version/)).toBeVisible();
    expect(folder.files).toEqual(original);
  });

  it("reviews extracted PDF text and identifies pages with no text before creating a draft", async () => {
    using _environment = installFakeEnvironment([]);
    using folder = installStudyFolder();
    await page.viewport(390, 844);
    await using _app = await openApp("/research");
    await page.getByRole("button", { name: /Manuscript studio/ }).click();
    await page.getByLabelText("Import manuscript").upload([samplePdf("")]);
    await expect.element(page.getByText(/Pages without extracted text · 2/)).toBeVisible();
    expect(folder.files.has("Kepler/data/draft.json")).toBe(false);
    await expect.element(page.getByRole("button", { name: "Import text" })).toBeEnabled();
    page.getByRole("button", { name: "Import text" }).element().focus();
    await userEvent.keyboard("{Enter}");
    await expect.element(page.getByLabelText("Manuscript text")).toHaveValue("First result\n\n");
    await expect.element(page.getByLabelText("Study title")).toHaveValue("example");
    expect(folder.files.has("Kepler/data/versions.json")).toBe(false);
  });

  it("compares saved versions without overwriting a draft or contacting a model", async () => {
    using _environment = installFakeEnvironment([]);
    const launch = vi.fn(() => Effect.never);
    using _launch = answerRpc(ORCHESTRATION_V2_WS_METHODS.launchThread, launch);
    const current = {
      ...emptyDraft,
      title: "Sleep and delayed recall",
      body: "## Results\n\nRecall improved by 12% after sleep [S1].\n\nThe effect was no longer detectable at 30 days.\n\n## Limitations\n\nThe sample was small.",
      sources: [{ id: "s", ref: 1, title: "Trial A", text: "Average recall improved by 12%." }],
    };
    const old = {
      ...current,
      body: "## Results\n\nRecall improved by 20% after sleep [S1].\n\nThe effect persisted at 30 days.",
      sources: [],
    };
    using folder = installStudyFolder({
      "Kepler/data/draft.json": JSON.stringify(current),
      "Kepler/data/versions.json": JSON.stringify({
        items: [
          {
            number: 2,
            name: "Missing snapshot",
            at: "2026-12-11T12:00:00Z",
            words: 42,
            file: "Kepler/Versions/v002.docx",
          },
          {
            number: 1,
            name: "First draft",
            at: "2026-12-10T12:00:00Z",
            words: 15,
            file: "Kepler/Versions/v001.docx",
          },
        ],
        main: null,
      }),
      "Kepler/data/versions/1.json": JSON.stringify(old),
    });
    await page.viewport(1320, 880);
    await using _app = await openApp("/research");
    await page.getByRole("button", { name: /Manuscript studio/ }).click();
    await expect.element(page.getByRole("button", { name: "Open version 1" })).toBeVisible();
    const original = new Map(folder.files);
    await page.getByRole("button", { name: "Compare versions" }).click();
    await expect.element(page.getByText(/A version could not be read/)).toBeVisible();
    const before = page.getByRole("combobox", { name: "Before" });
    const after = page.getByRole("combobox", { name: "After" });
    await before.selectOptions(page.getByRole("option", { name: /v1 · First draft/ }).first());
    await expect.element(page.getByText(/Added sources · S1/)).toBeVisible();
    await expect.element(page.getByText(/Changed citation counts/)).not.toBeInTheDocument();
    await expect.element(page.getByLabelText("Manuscript changes")).toBeVisible();
    await before.selectOptions(page.getByRole("option", { name: "Current draft" }).first());
    await expect.element(after).toHaveValue("1");
    await expect.element(page.getByText(/Removed sources · S1/)).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(page.getByText("Compare manuscript versions")).not.toBeInTheDocument();
    await expect.element(page.getByLabelText("Manuscript text")).toHaveValue(current.body);
    expect(folder.files).toEqual(original);
    expect(launch).not.toHaveBeenCalled();
  });

  it("keeps Word edits and every earlier draft as versions", async () => {
    using _environment = installFakeEnvironment([], { providers: [] });
    using folder = installStudyFolder();
    await using _app = await openApp("/research");
    await page.getByRole("button", { name: /Manuscript studio/ }).click();
    const text = page.getByLabelText("Manuscript text");
    const first = "## Results\n\nSleep **helps** recall by 20% [S1].\n\n- one\n- two";
    await text.fill(first);
    await page.getByRole("button", { name: "Create Main.docx" }).click();
    await expect.element(page.getByText("Main.docx now has this draft.")).toBeVisible();
    expect(await markdownFromWord(folder.files.get("Kepler/Main.docx")!)).toBe(first);

    const edited = await wordFromMarkdown("Also changed in Word");
    folder.files.set("Kepler/Main.docx", edited);
    await text.fill("Changed in Kepler");
    await page.getByRole("button", { name: "Update Main.docx" }).click();
    await expect.element(page.getByRole("button", { name: "Preview Word changes" })).toBeVisible();
    await expect.poll(() => folder.json("draft.json").body).toBe("Changed in Kepler");
    const beforePreview = new Map(folder.files);
    await page.getByRole("button", { name: "Preview Word changes" }).click();
    await expect.element(page.getByText(/Word preview uses extracted text/)).toBeVisible();
    await expect.element(page.getByLabelText("Manuscript changes")).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(page.getByText("Compare manuscript versions")).not.toBeInTheDocument();
    expect(folder.files).toEqual(beforePreview);
    await page.getByRole("button", { name: "Decide one by one" }).click();
    await page
      .getByRole("button", { name: "Change 1: replace “Changed” with “Also changed”" })
      .click();
    await page.getByRole("button", { name: "Use chosen changes" }).click();
    await expect.element(text).toHaveValue("Changed in Word");
    expect(folder.files.get("Kepler/Main.docx")).toBe(edited);
    const versions = folder.json("versions.json").items as { number: number; file: string }[];
    expect(versions.map((version) => version.number)).toEqual([3, 2, 1]);
    expect(folder.files.get(versions[0]!.file)).toBe(edited);
    expect(folder.json("versions/2.json").body).toBe("Changed in Kepler");
  });
}
