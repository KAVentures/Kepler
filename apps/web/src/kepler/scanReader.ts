import { bytesOf, download, inLockedFrame, LockedRunProblem } from "./lockedFrame";
import template from "./scanReader.html?raw";

// Published files that never change. The browser refuses one that differs from its fingerprint.
const software = {
  url: "https://cdn.jsdelivr.net/npm/tesseract.js-core@6.1.2/tesseract-core-simd-lstm.wasm.js",
  integrity: "sha256-nXxD+yBtyfSEdSKLRr81+Ij6nmJZ2i5n1adcdwSfLcc=",
};
export const scanLanguages = {
  en: ["English", "eng", "RbTLNGckrBd08cNvQvGCuIe82yjr5j5v/5CsQfP8/5E="],
  de: ["Deutsch", "deu", "MGxCgNDL7Ub7/3J0hr1DuScwGBuugPVpQaCR82O98os="],
  es: ["Español", "spa", "QL5S+XtdTrdGAHPcH5TNVGsnFQMzwL+FTtfnEy22vOs="],
  fr: ["Français", "fra", "1hETlnKzdSxwl+Zx5KHZIJ39N/KusIHvZIf7ozUeklU="],
  ja: ["日本語", "jpn", "K2Pr+/FITeSgjOU7Ke+YocF2WKk8vTistmXX0xbQvog="],
  ko: ["한국어", "kor", "eMISdqsUybtzTYO+EFXZ/lRppOfpd8Ua04W+VzfmESY="],
  pl: ["Polski", "pol", "og/exP+Z2PjoTHCNo+QqTpNcJoYwVaDtiK71xmpZuRs="],
  "pt-BR": ["Português", "por", "2s68E4bdqvg4n4EJQjbMoNaQiXzeaT1Iy9qogchuK0w="],
  ru: ["Русский", "rus", "9R9e3JkiSf+bcKInsi8kLfpHsrG7x64Op0kIZAwQH2o="],
  sv: ["Svenska", "swe", "tg2f6n5XDRHW/fJsjQ7x1jtJIiMTdzzmZ3ftCPog3Fo="],
  zh: ["中文（简体）", "chi_sim", "uKI/EMfeUAiR60WKitycxYq38kLwi30Un16a6krV23w="],
} as const;
export type ScanLanguage = keyof typeof scanLanguages;
export const isScanLanguage = (code: string): code is ScanLanguage =>
  Object.hasOwn(scanLanguages, code);
export type ScannedPage = { text: string; sure: number };

const maxPageText = 200_000;

/** Reads words from pictures of pages on this computer. `read` is called for each finished page. */
export async function readScans(
  language: ScanLanguage,
  pages: readonly number[],
  picture: (page: number) => Promise<Uint8Array<ArrayBuffer>>,
  signal: AbortSignal,
  read: (page: number, result: ScannedPage) => void,
): Promise<void> {
  const [, code, fingerprint] = scanLanguages[language];
  const [engine, words] = await Promise.all([
    download(software.url, signal, software.integrity).then(bytesOf),
    download(
      `https://cdn.jsdelivr.net/npm/@tesseract.js-data/${code}@1.0.0/4.0.0_best_int/${code}.traineddata.gz`,
      signal,
      "sha256-" + fingerprint,
    ).then((response) =>
      bytesOf(new Response(response.body!.pipeThrough(new DecompressionStream("gzip")))),
    ),
  ]);
  const waiting = [...pages];
  const asked = new Set<number>();
  let left = pages.length;
  // Each reader holds a full copy of the software in memory.
  const readers = Math.max(
    1,
    Math.min(4, Math.floor((navigator.hardwareConcurrency || 2) / 2), pages.length),
  );
  await inLockedFrame<void>(template, signal, (data, { post, resolve, reject }) => {
    const next = async (reader: number) => {
      const page = waiting.shift();
      if (page === undefined) return;
      asked.add(page);
      const image = await picture(page);
      post({ reader, page, image }, [image.buffer]);
    };
    if (data.type === "ready") post({ software: engine, words, readers });
    else if (data.type === "failed") reject(new LockedRunProblem({ kind: "start" }));
    else if (data.type === "idle" || data.type === "page") {
      if (data.type === "page" && typeof data.page === "number" && asked.delete(data.page)) {
        const sure = Number(data.sure);
        read(data.page, {
          text: String(data.text ?? "")
            .trim()
            .slice(0, maxPageText),
          sure: Number.isFinite(sure) ? Math.max(0, Math.min(100, Math.round(sure))) : 0,
        });
        if (!--left) return resolve();
      }
      next(Number(data.reader)).catch(reject);
    }
  });
}
