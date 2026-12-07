// Reproduces the local OCR assets under public/ocr.
// Downloads only the permissively licensed tessdata_fast models on demand.
//   node tools/prepare-ocr-assets.mjs
import { createGzip } from 'node:zlib';
import { createWriteStream, existsSync } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { mkdir, copyFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = resolve('public/ocr');
const core = resolve('node_modules/tesseract.js-core');
await mkdir(resolve(root, 'core'), { recursive: true });
await copyFile(resolve('node_modules/tesseract.js/dist/worker.min.js'), resolve(root, 'worker.min.js'));
for (const name of [
  'tesseract-core-lstm.wasm.js', 'tesseract-core-lstm.wasm',
  'tesseract-core-simd-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm',
  'tesseract-core-relaxedsimd-lstm.wasm.js', 'tesseract-core-relaxedsimd-lstm.wasm',
]) await copyFile(resolve(core, name), resolve(root, 'core', name));
await copyFile(resolve('node_modules/tesseract.js/LICENSE.md'), resolve(root, 'TESSERACT-JS-LICENSE.txt'));
await copyFile(resolve(core, 'LICENSE'), resolve(root, 'TESSERACT-CORE-LICENSE.txt'));

const tessdataLicense = resolve(root, 'TESSDATA-LICENSE.txt');
if (!existsSync(tessdataLicense)) {
  const response = await fetch('https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/main/LICENSE');
  if (!response.ok) throw new Error(`${response.status} while downloading tessdata LICENSE`);
  await writeFile(tessdataLicense, Buffer.from(await response.arrayBuffer()));
}

for (const language of ['eng', 'chi_sim']) {
  const target = resolve(root, `${language}.traineddata.gz`);
  if (existsSync(target)) {
    console.log('exists', target);
    continue;
  }
  const url = `https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/main/${language}.traineddata`;
  console.log('download', url);
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`${response.status} ${url}`);
  await pipeline(Readable.fromWeb(response.body), createGzip({ level: 9 }), createWriteStream(target));
  console.log('wrote', target);
}
