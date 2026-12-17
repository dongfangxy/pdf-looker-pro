// Page edits are standard, persistent annotations: cover=Square, text=FreeText,
// image=Stamp. They must remain manageable after save/reopen and never duplicate.
//   node tools/e2e-page-edits.mjs [baseUrl]
import { chromium } from 'playwright';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const BASE = process.argv[2] ?? 'http://127.0.0.1:4173';
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
let passed = 0;
let failed = 0;
function check(name, ok, detail = '') {
  if (ok) { passed++; console.log(`  ✓ ${name}${detail ? `  ${detail}` : ''}`); }
  else { failed++; console.log(`  ✗ ${name}${detail ? `  ${detail}` : ''}`); }
}

const browser = await chromium.launch({ executablePath: EDGE, headless: true });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
const errors = [];
page.on('pageerror', error => errors.push(String(error)));
page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });

// PDF bytes cross between the page and Node as base64. A document carrying the embedded
// Chinese font is about 4 MB, i.e. four million numbers: as a JSON array that took tens of
// seconds and most of a gigabyte of heap per call, which is enough to time out the suite on
// a busy machine. Base64 moves the same bytes in a few milliseconds.
const toBase64 = (bytes) => Buffer.from(bytes).toString('base64');
const fromBase64 = (b64) => Uint8Array.from(Buffer.from(b64, 'base64'));

async function openFixture() {
  await page.goto(`${BASE}/?file=./fixtures/test.pdf&debug=p5`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__sessionState().pageCount === 24, { timeout: 30000 });
  await page.waitForTimeout(800);
}
async function pdfBytes() {
  const b64 = await page.evaluate(async () => {
    const bytes = await window.__writePdf();
    let text = '';
    for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(text);
  });
  return fromBase64(b64);
}
async function summary(bytes) {
  return page.evaluate(async b64 => {
    const result = await window.__pdfSummary(Uint8Array.from(atob(b64), c => c.charCodeAt(0)));
    return { pageCount: result.pageCount, text: result.pages[0]?.text ?? '' };
  }, toBase64(bytes));
}
async function savePdf() {
  const downloadPromise = page.waitForEvent('download', { timeout: 30000 });
  await page.click('#btn-save-pdf');
  const download = await downloadPromise;
  const bytes = readFileSync(await download.path());
  await page.waitForTimeout(1800);
  return bytes;
}
async function reopen(bytes) {
  return page.evaluate(async b64 => {
    const file = new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], 'page-edits.pdf', { type: 'application/pdf' });
    const transfer = new DataTransfer(); transfer.items.add(file);
    const input = document.querySelector('#file-input');
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise(resolve => setTimeout(resolve, 2400));
    return {
      pageCount: window.__sessionState().pageCount,
      annotations: window.__store().all.map(item => ({
        kind: item.kind, pageEdit: item.pageEdit ?? null, note: item.note ?? '',
        rect: item.rect ?? null, hasImage: !!item.image,
      })),
    };
  }, toBase64(bytes));
}

try {
  await openFixture();
  const before = await pdfBytes();
  const originalSummary = await summary(before);
  check('原始首页包含可覆盖文本', originalSummary.text.includes('Page 1'), originalSummary.text.slice(0, 80));

  const image = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 40; canvas.height = 20;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#11aa44'; ctx.fillRect(0, 0, 40, 20);
    return Array.from(Uint8Array.from(atob(canvas.toDataURL('image/jpeg', 0.9).split(',')[1]), c => c.charCodeAt(0)));
  });

  await page.evaluate(data => {
    window.__addPageEdit({ page: 1, kind: 'cover', rect: { x: 35, y: 35, w: 260, h: 105 } });
    window.__addPageEdit({ page: 1, kind: 'text', rect: { x: 50, y: 160, w: 330, h: 50 }, text: 'PAGE EDIT 中文 2026' });
    window.__addPageEdit({ page: 1, kind: 'image', rect: { x: 50, y: 230, w: 120, h: 60 }, image: { bytes: data, width: 40, height: 20 } });
  }, image);
  await page.waitForTimeout(300);
  const unified = await page.evaluate(() => window.__store().all.map(item => item.pageEdit).sort());
  check('三类修饰进入统一批注模型', JSON.stringify(unified) === JSON.stringify(['cover', 'image', 'text']), JSON.stringify(unified));
  check('修饰使文档标记未保存', (await page.locator('#doc-title').textContent()).includes('*'));

  const geometry = () => page.evaluate(() => {
    const item = window.__store().all.find(a => a.pageEdit === 'cover');
    const g = window.__viewer.pageGeometry(1);
    const node = document.querySelector('.annot.selected .annot-part')
      ?? [...document.querySelectorAll('.annot-rect .annot-part')].find(el => el.getBoundingClientRect().width > 100);
    return { count: window.__store().count, width: node?.getBoundingClientRect().width ?? 0,
      expectedWidth: item.rect.w * g.scale };
  });
  await page.click('#btn-zoom-in');
  await page.waitForTimeout(400);
  const zoomed = await geometry();
  check('缩放后使用批注层定位', zoomed.count === 3 && Math.abs(zoomed.width - zoomed.expectedWidth) <= 3, JSON.stringify(zoomed));
  await page.click('#btn-more');
  await page.locator('.more-run[data-command="1030"]').click();
  await page.waitForTimeout(400);
  const rotated = await geometry();
  check('旋转后批注换轴且不重复', rotated.count === 3 && rotated.width > 0, JSON.stringify(rotated));
  for (let i = 0; i < 3; i++) {
    await page.click('#btn-more');
    await page.locator('.more-run[data-command="1030"]').click();
    await page.waitForTimeout(180);
  }
  await page.click('#btn-fit-width');
  await page.waitForTimeout(400);

  // Select the cover through its real selection bar and delete/undo it.
  const coverId = await page.evaluate(() => window.__store().all.find(a => a.pageEdit === 'cover').id);
  await page.evaluate(id => window.__selectAnnotation(id), coverId);
  await page.waitForSelector('.annot-selbar-btn[data-action="delete"]', { timeout: 5000 });
  await page.locator('.annot-selbar-btn[data-action="delete"]').click();
  await page.waitForTimeout(300);
  check('✕/删除可移除修饰', await page.evaluate(() => window.__store().all.filter(a => a.pageEdit).length) === 2);
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(400);
  check('撤销恢复修饰', await page.evaluate(() => window.__store().all.filter(a => a.pageEdit).length) === 3);

  const edited = await pdfBytes();
  const latin = Buffer.from(edited).toString('latin1');
  const imported = await page.evaluate(async b64 => (await window.__importFromPdf(Uint8Array.from(atob(b64), c => c.charCodeAt(0))))
    .filter(a => a.pageEdit).map(a => ({ kind: a.kind, pageEdit: a.pageEdit, note: a.note, hasImage: !!a.image })), toBase64(edited));
  check('PDF 读回三类标准批注及子类型', imported.length === 3
    && imported.some(a => a.kind === 'rect' && a.pageEdit === 'cover')
    && imported.some(a => a.kind === 'textbox' && a.pageEdit === 'text' && a.note.includes('中文'))
    && imported.some(a => a.kind === 'image-stamp' && a.pageEdit === 'image' && a.hasImage), JSON.stringify(imported));
  check('页面修饰不再追加 PLPE 内容层', !latin.includes('/PLPE'));

  const saved = await savePdf();
  mkdirSync('.cache', { recursive: true });
  writeFileSync('.cache/page-edits-annotations.pdf', saved);
  const savedLatin = saved.toString('latin1');
  const utf16Hex = 'feff' + [...'PAGE EDIT 中文 2026'].map(ch => ch.charCodeAt(0).toString(16).padStart(4, '0')).join('');
  check('白色遮盖写不透明白色填充', /\/Subtype \/Square/.test(savedLatin) && /\/IC \[1 1 1\]/.test(savedLatin) && /\/CA 1/.test(savedLatin));
  check('中文页面文字写入真实 Unicode 文本', /\/Subtype \/FreeText/.test(savedLatin)
    && savedLatin.includes(`<${utf16Hex}>`));
  check('中文 FreeText 使用嵌入 Type0 字体', /\/Subtype \/Type0/.test(savedLatin)
    && /\/Subtype \/CIDFontType2/.test(savedLatin)
    && /\/FontFile2/.test(savedLatin)
    && /\/Identity-H/.test(savedLatin));
  check('字体带 ToUnicode 映射', /\/ToUnicode/.test(savedLatin) && /beginbfchar/.test(savedLatin));
  check('真实保存生成更大的 PDF', saved.length > before.length, `${before.length} -> ${saved.length}`);
  check('保存后批注仍在统一模型', await page.evaluate(() => window.__store().all.filter(a => a.pageEdit).length) === 3);
  const reopened = await reopen(saved);
  check('保存重开后三类修饰仍可管理', reopened.pageCount === 24
    && reopened.annotations.filter(a => a.pageEdit).length === 3, JSON.stringify(reopened.annotations));
  check('重开后的中文文字与图片保留', reopened.annotations.some(a => a.pageEdit === 'text' && a.note.includes('中文'))
    && reopened.annotations.some(a => a.pageEdit === 'image' && a.hasImage));
  const textRender = await page.evaluate(async b64 => {
    const opened = await window.__openPdfForTest(Uint8Array.from(atob(b64), c => c.charCodeAt(0)));
    const pdfPage = await opened.doc.getPage(1);
    const viewport = pdfPage.getViewport({ scale: 1.5 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width); canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d', { alpha: false });
    await pdfPage.render({ canvas, viewport }).promise;
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let dark = 0;
    for (let y = Math.round(165 * 1.5); y < Math.round(205 * 1.5); y++) {
      for (let x = Math.round(55 * 1.5); x < Math.round(370 * 1.5); x++) {
        const i = (y * canvas.width + x) * 4;
        if (pixels[i] < 120 && pixels[i + 1] < 120 && pixels[i + 2] < 120) dark++;
      }
    }
    const textContent = await pdfPage.getTextContent();
    const text = textContent.items.map(item => 'str' in item ? item.str : '').join('');
    await opened.destroy();
    return { dark, text };
  }, toBase64(saved));
  check('嵌入中文外观实际渲染出字形', textRender.dark > 80, `深色像素 ${textRender.dark}`);
  check('正文文本层不混入批注外观（真实文字存于批注 Contents）', !textRender.text.includes('PAGE EDIT 中文 2026'));
  const cmapText = savedLatin.slice(savedLatin.indexOf('beginbfchar'), savedLatin.indexOf('endbfchar'));
  check('ToUnicode 包含中文“中文”字形映射', cmapText.includes('<0726> <4E2D>')
    && cmapText.includes('<1E80> <6587>'), cmapText.slice(0, 240));
  const textId = reopened.annotations.length ? await page.evaluate(() => window.__store().all.find(a => a.pageEdit === 'text')?.id) : null;
  if (textId) {
    await page.click('#tool-pointer');
    await page.waitForTimeout(200);
    await page.evaluate(() => {
      const pages = document.querySelector('#pages');
      const first = pages?.querySelector('.page');
      const scroll = document.querySelector('#scroll-container');
      if (first && scroll) scroll.scrollTop = first.offsetTop + 120;
    });
    await page.waitForTimeout(500);
    await page.evaluate(id => window.__selectAnnotation(id), textId);
    await page.waitForTimeout(200);
    const part = page.locator(`.annot[data-annot-id="${textId}"] .annot-part`).first();
    const box = await part.boundingBox();
    if (box) {
      const x = box.x + Math.min(30, box.width / 2);
      const y = box.y + Math.min(20, box.height / 2);
      const target = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.className, { x, y });
      console.log('dblclick target', target, box, await page.evaluate(() => ({ tool: document.querySelector('#scroll-container')?.dataset.tool, count: window.__store().count })));
      await page.mouse.dblclick(x, y);
      await page.waitForTimeout(300);
      if (!(await page.locator('.annot-editor').count())) {
        await page.evaluate(id => window.__selectAnnotation(id), textId);
        const selectedBox = await page.locator('.annot-selbar[data-annot-id]').first().boundingBox();
        console.log('selection bar', selectedBox);
      }
      await page.waitForSelector('.annot-editor', { timeout: 5000 });
      await page.fill('.annot-editor', '改后文字 EDIT 456');
      await page.keyboard.press('Control+Enter');
      await page.waitForTimeout(350);
    }
  }
  check('重开后可直接改字', await page.evaluate(() => window.__store().all.find(a => a.pageEdit === 'text')?.note === '改后文字 EDIT 456'));

  const second = await savePdf();
  const secondReopen = await reopen(second);
  check('连续保存不复制批注', secondReopen.annotations.length === 3, `${secondReopen.annotations.length} 条`);
  const secondLatin = second.toString('latin1');
  check('连续保存不重复嵌入中文字体', (secondLatin.match(/\/FontFile2/g) ?? []).length === 1,
    String((secondLatin.match(/\/FontFile2/g) ?? []).length));

  await page.click('#btn-more');
  await page.locator('.more-run[data-command="1240"]').click();
  await page.fill('.modal-pageops .print-range-input', '2');
  await page.click('.modal-pageops .modal-confirm');
  await page.waitForFunction(() => window.__sessionState().pageCount === 23, { timeout: 20000 });
  await page.waitForTimeout(700);
  const rewritten = await pdfBytes();
  const rewriteVisual = await page.evaluate(async b64 => {
    const opened = await window.__openPdfForTest(Uint8Array.from(atob(b64), c => c.charCodeAt(0)));
    const pdfPage = await opened.doc.getPage(1);
    const viewport = pdfPage.getViewport({ scale: 1.5 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width); canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d', { alpha: false });
    await pdfPage.render({ canvas, viewport }).promise;
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let dark = 0;
    for (let y = Math.round(165 * 1.5); y < Math.round(205 * 1.5); y++) {
      for (let x = Math.round(55 * 1.5); x < Math.round(370 * 1.5); x++) {
        const i = (y * canvas.width + x) * 4;
        if (pixels[i] < 120 && pixels[i + 1] < 120 && pixels[i + 2] < 120) dark++;
      }
    }
    await opened.destroy();
    return dark;
  }, toBase64(rewritten));
  check('整文重写后中文字体与外观仍有效', rewriteVisual > 80, `深色像素 ${rewriteVisual}`);
  const afterRewriteSave = await savePdf();
  check('整文重写后再次保存仍复用字体', (afterRewriteSave.toString('latin1').match(/\/FontFile2/g) ?? []).length === 1);

  // Delete one object, save, reopen: it must not be resurrected by stale references.
  await page.evaluate(() => {
    const item = window.__store().all.find(a => a.pageEdit === 'image');
    if (item) window.__store().remove(item.id);
  });
  const afterDelete = await savePdf();
  const deletedReopen = await reopen(afterDelete);
  check('删除并保存重开后对象消失', deletedReopen.annotations.length === 2
    && !deletedReopen.annotations.some(a => a.pageEdit === 'image'), JSON.stringify(deletedReopen.annotations.map(a => a.pageEdit)));

  // Real pointer paths for cover and text.
  await page.click('#btn-more');
  await page.locator('.more-run[data-command="1316"]').click();
  const drag = await page.evaluate(() => {
    const r = window.__viewer.pageGeometry(1).element.getBoundingClientRect();
    return { x1: r.left + r.width * .18, y1: r.top + r.height * .55, x2: r.left + r.width * .42, y2: r.top + r.height * .64 };
  });
  await page.mouse.move(drag.x1, drag.y1); await page.mouse.down();
  await page.mouse.move(drag.x2, drag.y2, { steps: 8 }); await page.mouse.up();
  await page.waitForTimeout(350);
  check('真实拖拽创建遮盖批注', await page.evaluate(() => {
    const item = window.__store().all.at(-1);
    return item?.pageEdit === 'cover' && item.rect.w > 10 && item.rect.h > 5;
  }));

  await page.click('#btn-more');
  await page.locator('.more-run[data-command="1317"]').click();
  const textDrag = await page.evaluate(() => {
    const r = window.__viewer.pageGeometry(1).element.getBoundingClientRect();
    return { x1: r.left + r.width * .15, y1: r.top + r.height * .72, x2: r.left + r.width * .55, y2: r.top + r.height * .79 };
  });
  await page.mouse.move(textDrag.x1, textDrag.y1); await page.mouse.down();
  await page.mouse.move(textDrag.x2, textDrag.y2, { steps: 8 }); await page.mouse.up();
  await page.waitForSelector('.annot-editor', { timeout: 5000 });
  await page.fill('.annot-editor', '真实输入文字 ABC 123');
  await page.keyboard.press('Control+Enter');
  await page.waitForTimeout(400);
  check('真实输入生成可编辑文本批注', await page.evaluate(() => {
    const item = window.__store().all.at(-1);
    return item?.pageEdit === 'text' && item.note === '真实输入文字 ABC 123';
  }));

  await page.click('#btn-more');
  const chooserPromise = page.waitForEvent('filechooser', { timeout: 5000 });
  await page.locator('.more-run[data-command="1318"]').click();
  const chooser = await chooserPromise;
  await chooser.setFiles({ name: 'page-edit.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(image) });
  await page.waitForTimeout(350);
  const imageDrag = await page.evaluate(() => {
    const r = window.__viewer.pageGeometry(1).element.getBoundingClientRect();
    return { x1: r.left + r.width * .58, y1: r.top + r.height * .55, x2: r.left + r.width * .82, y2: r.top + r.height * .63 };
  });
  await page.mouse.move(imageDrag.x1, imageDrag.y1); await page.mouse.down();
  await page.mouse.move(imageDrag.x2, imageDrag.y2, { steps: 8 }); await page.mouse.up();
  await page.waitForTimeout(350);
  check('真实选择图片并拖拽创建图片批注', await page.evaluate(() => {
    const item = window.__store().all.at(-1);
    return item?.pageEdit === 'image' && item.image?.bytes?.length > 0;
  }));

  check('无未捕获页面/控制台错误', errors.length === 0, errors.slice(0, 4).join(' | '));
} catch (error) {
  failed++;
  console.error(error);
} finally {
  await browser.close();
}
console.log(`\n=== 结果: ${passed} 通过 / ${failed} 失败 ===`);
process.exit(failed === 0 ? 0 : 1);
