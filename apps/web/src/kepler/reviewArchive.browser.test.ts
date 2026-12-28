import { expect, it } from "vite-plus/test";
import JSZip from "jszip";
import { archiveChecksum, checkReviewArchive } from "@t3tools/client-runtime/research-room";
import { emptyDraft, makeArchive } from "./manuscriptWorkflow";

const draft = {
  ...emptyDraft,
  title: "Réplication",
  body: "Δ = 3 [S8].",
  sources: [{ id: "saved", ref: 8, title: "Trial", text: "A change of 3." }],
  filename: "outcomes.csv",
  artifact: "arm,outcome\r\nA,2\r\nB,4\r\nB,",
};

async function load() {
  return JSZip.loadAsync(await (await makeArchive(draft, [])).arrayBuffer());
}

async function rewrite(zip: JSZip, name: string, data: string) {
  const sums = await zip.file("SHA256SUMS")!.async("string");
  const checksum = await archiveChecksum(new TextEncoder().encode(data));
  zip.file(name, data);
  zip.file(
    "SHA256SUMS",
    sums
      .split("\n")
      .map((line) => (line.endsWith("  " + name) ? checksum + "  " + name : line))
      .join("\n"),
  );
}
async function inspect(zip: JSZip) {
  return checkReviewArchive(await zip.generateAsync({ type: "blob", compression: "DEFLATE" }));
}

it("checks actual exported bytes and repeats the recorded CSV calculation", async () => {
  const archive = await makeArchive(draft, []);
  const result = await checkReviewArchive(archive);
  expect(result).toMatchObject({
    ok: true,
    files: 10,
    reviews: [],
    analysis: {
      rows: 3,
      columns: [{ name: "outcome", n: 2, missing: 1, mean: 3, min: 2, max: 4 }],
    },
  });
  expect(result).toMatchObject({
    fingerprint: await archiveChecksum(new Uint8Array(await archive.arrayBuffer())),
  });
});

it("reports absent data separately from an unsupported analysis and never evaluates script text", async () => {
  expect(await checkReviewArchive(await makeArchive(emptyDraft, []))).toMatchObject({
    ok: true,
    analysis: "absent",
  });
  for (const [filename, artifact] of [
    ["study.py", "raise Exception('not executable')"],
    ["study.R", "stop('not executable')"],
  ] as const) {
    const archive = await makeArchive({ ...draft, filename, artifact }, []);
    expect(await checkReviewArchive(archive)).toMatchObject({ ok: true, analysis: null });
  }
});

it("rejects altered, missing, unlisted and ambiguously listed files", async () => {
  const zip = await load();
  zip.file("manuscript.md", "not the original");
  zip.remove("analysis/input.txt");
  expect(await inspect(zip)).toEqual({
    ok: false,
    problem: "checksum",
    files: ["manuscript.md", "analysis/input.txt"],
  });
  zip.file("extra.txt", "unlisted");
  expect(await inspect(zip)).toEqual({ ok: false, problem: "manifest" });
  zip.remove("extra.txt");
  const sums = await zip.file("SHA256SUMS")!.async("string");
  zip.file("SHA256SUMS", sums + sums);
  expect(await inspect(zip)).toEqual({ ok: false, problem: "manifest" });
  zip.remove("SHA256SUMS");
  expect(await inspect(zip)).toEqual({ ok: false, problem: "manifest" });
});

it("rejects inconsistent results even after someone rebuilds the checksums", async () => {
  const zip = await load();
  await rewrite(zip, "analysis/summary.json", "null\n");
  expect(await inspect(zip)).toEqual({ ok: false, problem: "summary" });
  await rewrite(zip, "analysis/input.txt", "x\n100");
  expect(await inspect(zip)).toEqual({ ok: false, problem: "contents" });
  const edited = await load();
  await rewrite(edited, "manuscript.md", "A different manuscript.");
  expect(await inspect(edited)).toEqual({ ok: false, problem: "contents" });
});

it("does not interpret other ZIPs or damaged files as successful checks", async () => {
  expect(await checkReviewArchive(new Blob(["not a zip"]))).toMatchObject({ ok: false });
  expect(await inspect(new JSZip().file("example.txt", "x"))).toMatchObject({ ok: false });
});
