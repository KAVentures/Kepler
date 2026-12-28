import {
  rPackages,
  scriptPackages,
  type ScriptLanguage,
} from "@t3tools/client-runtime/research-room";
import * as Schema from "effect/Schema";
import template from "./lockedRun.html?raw";

// One published file per language. The browser refuses a download that differs from its fingerprint.
const runtimes = {
  Python: {
    url: "https://registry.npmjs.org/pyodide/-/pyodide-314.0.8.tgz",
    integrity:
      "sha512-74Wq1kXOC+CCEzAfxuRAO701nAcCMLjf8NrwvWpu8S41dVMXwXmLQ05dYB+F4e46AdnGo0oq7YHSVUpHsoarLQ==",
  },
  R: {
    url: "https://registry.npmjs.org/webr/-/webr-0.6.1.tgz",
    integrity:
      "sha512-dOyIK2ul4zbtrbylcfSdgS8uC7vygr6f4uUbCVJaqpKaPlSNo2cr+cjjI1RgzrS5GSiwAmrmVSI++M8fTnQupg==",
  },
} as const;
const pythonPackages = "https://cdn.jsdelivr.net/pyodide/v314.0.8/full/";
const rRepository = "https://repo.r-wasm.org/bin/emscripten/contrib/4.6/";
const maxOutput = 200_000;
const maxMade = 50 * 1024 * 1024;

type NamedBytes = { name: string; bytes: Uint8Array<ArrayBuffer> };
export type LockedResult = {
  output: string;
  error: string | null;
  plots: Uint8Array<ArrayBuffer>[];
  made: NamedBytes[];
  versions: [string, string][];
};
export class LockedRunProblem extends Schema.TaggedError<LockedRunProblem>()("LockedRunProblem", {
  kind: Schema.Literals(["download", "start"]),
}) {}

async function download(url: string, signal: AbortSignal, integrity?: string) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, {
        signal,
        credentials: "omit",
        referrerPolicy: "no-referrer",
        ...(integrity && { integrity }),
      });
      if (!response.ok) throw new Error(String(response.status));
      return response;
    } catch {
      signal.throwIfAborted();
      if (attempt === 3) throw new LockedRunProblem({ kind: "download" });
    }
  }
}
const bytesOf = async (response: Response) => new Uint8Array(await response.arrayBuffer());

/** Reads the regular files of a .tgz, without the folders npm puts around them. */
async function unpack(response: Response) {
  const files = new Map<string, Uint8Array<ArrayBuffer>>();
  const all = await bytesOf(
    new Response(response.body!.pipeThrough(new DecompressionStream("gzip"))),
  );
  const field = (at: number, length: number) =>
    new TextDecoder().decode(all.subarray(at, at + length)).replace(/\0[^]*$/u, "");
  for (let at = 0; at + 512 <= all.length && all[at];) {
    const size = Number.parseInt(field(at + 124, 12), 8);
    const folder = field(at + 345, 155);
    const name = ((folder && folder + "/") + field(at, 100)).replace(/^package\/(?:dist\/)?/u, "");
    if (field(at + 156, 1) === "0" && !/\.(?:map|cjs|d\.ts)$/u.test(name))
      files.set(name, all.slice(at + 512, at + 512 + size));
    at += 512 + Math.ceil(size / 512) * 512;
  }
  return files;
}

type Lock = {
  packages: Record<
    string,
    { file_name: string; sha256: string; depends: string[]; imports: string[] }
  >;
};
async function addPythonPackages(
  runtime: Map<string, Uint8Array<ArrayBuffer>>,
  script: string,
  signal: AbortSignal,
) {
  const { packages } = JSON.parse(
    new TextDecoder().decode(runtime.get("pyodide-lock.json")),
  ) as Lock;
  const imports = new Set(scriptPackages("Python", script));
  const wanted = Object.keys(packages).filter((name) =>
    packages[name]!.imports.some((item) => imports.has(item)),
  );
  const needed = new Set<string>();
  const add = (name: string) => {
    if (needed.has(name) || !packages[name]) return;
    needed.add(name);
    packages[name].depends.forEach(add);
  };
  wanted.forEach(add);
  await Promise.all(
    [...needed].map(async (name) => {
      const { file_name, sha256 } = packages[name]!;
      const digest = btoa(
        String.fromCharCode(...sha256.match(/../gu)!.map((pair) => Number.parseInt(pair, 16))),
      );
      runtime.set(
        file_name,
        await bytesOf(await download(pythonPackages + file_name, signal, "sha256-" + digest)),
      );
    }),
  );
  return wanted;
}
async function rAddOns(script: string, signal: AbortSignal): Promise<NamedBytes[]> {
  const wanted = scriptPackages("R", script);
  if (!wanted.length) return [];
  const index = await (await download(rRepository + "PACKAGES", signal)).text();
  return Promise.all(
    rPackages(index, wanted).packages.map(async ({ name, version }) => {
      const file = name + "_" + version + ".tgz";
      return { name: file, bytes: await bytesOf(await download(rRepository + file, signal)) };
    }),
  );
}

const isBytes = (value: unknown): value is Uint8Array<ArrayBuffer> => value instanceof Uint8Array;
/** The script shares its space with the code that reports back, so nothing it says is trusted. */
function readResult(data: Record<string, unknown>): LockedResult {
  const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
  let room = maxMade;
  const fits = (bytes: Uint8Array) => (room -= bytes.length) >= 0;
  return {
    output: String(data.output ?? "").slice(0, maxOutput),
    error: data.error == null ? null : String(data.error).slice(-5_000),
    plots: list(data.plots).slice(0, 20).filter(isBytes).filter(fits),
    made: list(data.made)
      .slice(0, 50)
      .flatMap((item) => {
        const { name, bytes } = (item ?? {}) as Record<string, unknown>;
        return typeof name === "string" && isBytes(bytes) && fits(bytes)
          ? [{ name: name.replaceAll(/[^\w. -]/gu, "_").slice(0, 100), bytes }]
          : [];
      }),
    versions: list(data.versions)
      .slice(0, 200)
      .flatMap((item) =>
        Array.isArray(item)
          ? [[String(item[0]).slice(0, 100), String(item[1]).slice(0, 50)] as [string, string]]
          : [],
      ),
  };
}

/**
 * Runs a script in a page that sees only the files handed to it. The frame has its own empty
 * origin and a policy without network access, so everything it needs is downloaded out here first.
 */
export async function lockedRun(
  language: ScriptLanguage,
  main: string,
  files: readonly NamedBytes[],
  signal: AbortSignal,
  running: () => void,
): Promise<LockedResult> {
  const script = new TextDecoder().decode(files.find((file) => file.name === main)!.bytes);
  const scripts = files
    .filter((file) => /\.(?:py|r)$/iu.test(file.name))
    .map((file) => new TextDecoder().decode(file.bytes))
    .join("\n");
  const { url, integrity } = runtimes[language];
  const [runtime, addOns] = await Promise.all([
    download(url, signal, integrity).then(unpack),
    language === "R" ? rAddOns(scripts, signal) : [],
  ]);
  const packages = language === "Python" ? await addPythonPackages(runtime, scripts, signal) : [];
  const frame = document.createElement("iframe");
  frame.sandbox.add("allow-scripts");
  frame.hidden = true;
  frame.srcdoc = template;
  const { promise, resolve, reject } = Promise.withResolvers<LockedResult>();
  const stop = () => reject(signal.reason);
  const listen = ({ source, data }: MessageEvent) => {
    if (source !== frame.contentWindow || typeof data !== "object" || !data) return;
    if (data.type === "ready")
      frame.contentWindow!.postMessage(
        { language, main, script, files, packages, addOns, runtime: [...runtime] },
        "*",
      );
    else if (data.type === "running") running();
    else if (data.type === "done") resolve(readResult(data));
    else if (data.type === "failed") reject(new LockedRunProblem({ kind: "start" }));
  };
  window.addEventListener("message", listen);
  signal.addEventListener("abort", stop);
  try {
    signal.throwIfAborted();
    document.body.append(frame);
    return await promise;
  } finally {
    window.removeEventListener("message", listen);
    signal.removeEventListener("abort", stop);
    // Ends the script too, even one that never finishes.
    frame.remove();
  }
}
