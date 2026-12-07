/**
 * Offline OCR using Tesseract.js.
 *
 * Worker, LSTM WASM core and compressed language data are shipped under
 * `public/ocr` (copied to `dist/ocr`). No recognition request or page image is
 * sent to a remote service.
 */
import { createWorker, PSM, type Worker } from 'tesseract.js';

export type OcrLanguage = 'eng' | 'chi_sim+eng';

let workerPromise: Promise<Worker> | null = null;
let activeLanguage: OcrLanguage | null = null;
let recognitionQueue: Promise<void> = Promise.resolve();
let progressHandler: ((progress: OcrProgress) => void) | null = null;

const BASE = import.meta.env.BASE_URL;

export interface OcrProgress {
  status: string;
  progress: number;
}

export function recognizeCanvas(
  canvas: HTMLCanvasElement,
  language: OcrLanguage,
  onProgress?: (progress: OcrProgress) => void,
): Promise<{ text: string; confidence: number }> {
  // Tesseract workers recognise one job at a time. Serialise callers so a second
  // document cannot change the language or logger while the first job is active.
  const run = recognitionQueue.then(() => recognizeCanvasSerialized(canvas, language, onProgress));
  recognitionQueue = run.then(() => undefined, () => undefined);
  return run;
}

async function recognizeCanvasSerialized(
  canvas: HTMLCanvasElement,
  language: OcrLanguage,
  onProgress?: (progress: OcrProgress) => void,
): Promise<{ text: string; confidence: number }> {
  progressHandler = onProgress ?? null;
  try {
    if (!workerPromise || activeLanguage !== language) {
      if (workerPromise) {
        const previous = await workerPromise.catch(() => null);
        await previous?.terminate().catch(() => undefined);
        workerPromise = null;
      }
      activeLanguage = language;
      const creating = createWorker(language, 1, {
        workerPath: `${BASE}ocr/worker.min.js`,
        corePath: `${BASE}ocr/core`,
        langPath: `${BASE}ocr`,
        gzip: true,
        cacheMethod: 'none',
        workerBlobURL: false,
        logger: (message) => progressHandler?.({ status: message.status, progress: message.progress }),
      });
      workerPromise = creating;
      // A rejected creation promise must not poison every later attempt.
      void creating.catch(() => {
        if (workerPromise === creating) {
          workerPromise = null;
          activeLanguage = null;
        }
      });
    }
    const worker = await workerPromise;
    await worker.setParameters({
      tessedit_pageseg_mode: PSM.AUTO,
      preserve_interword_spaces: '1',
      user_defined_dpi: '300',
    });
    const result = await worker.recognize(canvas, {}, { text: true, blocks: false });
    return {
      text: result.data.text.replace(/\r\n/g, '\n').trim(),
      confidence: Number.isFinite(result.data.confidence) ? result.data.confidence : 0,
    };
  } finally {
    progressHandler = null;
  }
}

export async function terminateOcr(): Promise<void> {
  await recognitionQueue;
  const worker = await workerPromise?.catch(() => null);
  await worker?.terminate().catch(() => undefined);
  workerPromise = null;
  activeLanguage = null;
  progressHandler = null;
}
