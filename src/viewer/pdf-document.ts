/**
 * Document loading and lifecycle.
 *
 * pdf.js is Apache-2.0. The worker is referenced through Vite's `?url` import so
 * the URL stays correct in both dev and production builds.
 *
 * Supplementary assets live under `public/` and are served at the app base URL:
 *
 *   cmaps/          169 files, 1.1 MB  — CJK character maps (the analogue of the
 *                                       `CMAPs` resource the REA analysis found
 *                                       inside the target's own container)
 *   standard_fonts/  16 files, 762 KB  — non-embedded base fonts (the analogue of
 *                                       its bundled Symbol / ZapfDingBats / MM fonts)
 *   wasm/            13 files, 1.4 MB  — WASM codecs (JPEG 2000, JBIG2) matching
 *                                       the JPXDecode / JBIG2Decode filters
 *   iccs/             2 files,  15 KB  — ICC profiles for colour management
 *
 * Without these, CJK text and some scanned-image PDFs render incorrectly.
 */
import * as pdfjsLib from 'pdfjs-dist';
import { PasswordResponses } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

export type PdfDocument = pdfjsLib.PDFDocumentProxy;
export type PdfPage = pdfjsLib.PDFPageProxy;

export interface OpenedDocument {
  doc: PdfDocument;
  pageCount: number;
  title: string;
  /** pdf.js 6 removed PDFDocumentProxy.destroy(); the loading task owns cleanup. */
  destroy(): Promise<void>;
}

const BASE = import.meta.env.BASE_URL;

/** Supplementary asset locations, shared by every open path. */
const ASSET_PARAMS = {
  cMapUrl: `${BASE}cmaps/`,
  cMapPacked: true,
  standardFontDataUrl: `${BASE}standard_fonts/`,
  wasmUrl: `${BASE}wasm/`,
  iccUrl: `${BASE}iccs/`,
};

async function finish(loadingTask: pdfjsLib.PDFDocumentLoadingTask, fallbackName: string): Promise<OpenedDocument> {
  const doc = loadingTask.promise ? await loadingTask.promise : null;
  if (!doc) throw new Error('PDF loading task produced no document');
  let title = fallbackName;
  try {
    const meta = await doc.getMetadata();
    const info = meta.info as { Title?: unknown } | undefined;
    if (info && typeof info.Title === 'string' && info.Title.trim().length > 0) {
      title = info.Title.trim();
    }
  } catch {
    // Metadata is optional; a missing or malformed block is not a failure.
  }
  return { doc, pageCount: doc.numPages, title, destroy: () => loadingTask.destroy() };
}

export type PasswordPrompt = (incorrect: boolean) => Promise<string | null>;

async function openWithPassword(
  source: { data: Uint8Array } | { url: string },
  name: string,
  prompt?: PasswordPrompt,
): Promise<OpenedDocument> {
  const task = pdfjsLib.getDocument({ ...ASSET_PARAMS, ...source });
  if (prompt) {
    task.onPassword = (updatePassword: (password: string) => void, reason: number) => {
      void prompt(reason === PasswordResponses.INCORRECT_PASSWORD).then((password) => {
        if (password === null) {
          // There is no cancellation callback; destroying the task rejects loading.
          void task.destroy();
          return;
        }
        updatePassword(password);
      });
    };
  }
  try {
    return await finish(task, name);
  } catch (error) {
    await task.destroy().catch(() => undefined);
    throw error;
  }
}

export async function openFromArrayBuffer(
  data: ArrayBuffer,
  name = 'document.pdf',
  prompt?: PasswordPrompt,
): Promise<OpenedDocument> {
  return openWithPassword({ data: new Uint8Array(data) }, name, prompt);
}

export async function openFromUrl(url: string, name?: string, prompt?: PasswordPrompt): Promise<OpenedDocument> {
  return openWithPassword({ url }, name ?? url.split('/').pop() ?? 'document.pdf', prompt);
}
