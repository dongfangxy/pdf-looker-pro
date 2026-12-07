// Isolated checks for recent-file grants, byte validation and atomic writes.
// Launch: node tools/test-desktop-ipc.mjs
import { _electron as electron } from 'playwright';
import fsp from 'node:fs/promises';
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(here, '..');
const mainPath = path.join(projectRoot, 'electron', 'main.cjs');
const workspace = await mkdtemp(path.join(tmpdir(), 'plp-desktop-ipc-'));
const userData = path.join(workspace, 'user-data');
const documents = path.join(workspace, 'documents');
await mkdir(userData, { recursive: true });
await mkdir(documents, { recursive: true });

let passed = 0;
let failed = 0;
function check(name, ok, detail = '') {
  if (ok) {
    passed++;
    console.log(`  ok ${name}${detail ? `  ${detail}` : ''}`);
  } else {
    failed++;
    console.log(`  FAIL ${name}${detail}`);
  }
}

async function loadInternals() {
  const electronStub = {
    app: { requestSingleInstanceLock: () => false, quit() {} },
    protocol: { registerSchemesAsPrivileged() {} },
  };
  const sandbox = vm.createContext({
    require(id) {
      return id === 'electron' ? electronStub : require(id);
    },
    __dirname: path.dirname(mainPath),
    process,
    Buffer,
    URL,
    setTimeout,
    clearTimeout,
    console,
  });
  const source = await readFile(mainPath, 'utf8');
  vm.runInContext(
    `${source}\n;globalThis.__test = { atomicWriteFile, isBundleDocumentUrl };`,
    sandbox,
    { filename: mainPath },
  );
  return sandbox.__test;
}

let app;
try {
  const { atomicWriteFile, isBundleDocumentUrl } = await loadInternals();
  check('仅允许 index 文档导航',
    isBundleDocumentUrl('app://bundle/index.html#x') &&
    !isBundleDocumentUrl('app://bundle/other.html') &&
    !isBundleDocumentUrl('https://example.invalid/'));

  const unitTarget = path.join(workspace, 'atomic-unit.bin');
  await writeFile(unitTarget, 'old-bytes');
  const originalRename = fsp.rename;
  let failTempRename = true;
  fsp.rename = async (from, to) => {
    if (failTempRename && from.endsWith('.tmp') && path.resolve(to) === path.resolve(unitTarget)) {
      throw Object.assign(new Error('forced replacement failure'), { code: 'EPERM' });
    }
    return originalRename(from, to);
  };
  let rejected = false;
  try {
    await atomicWriteFile(unitTarget, Buffer.from('new-bytes'));
  } catch {
    rejected = true;
  } finally {
    fsp.rename = originalRename;
    failTempRename = false;
  }
  check('替换失败返回错误', rejected);
  check('替换失败恢复旧文件', (await readFile(unitTarget, 'utf8')) === 'old-bytes');
  const unitEntries = await readdir(workspace);
  check('失败路径清理临时文件', !unitEntries.some((name) => /\.(tmp|bak)$/.test(name)));

  let forcedFailures = 1;
  fsp.rename = async (from, to) => {
    if (forcedFailures > 0 && from.endsWith('.tmp') && path.resolve(to) === path.resolve(unitTarget)) {
      forcedFailures--;
      throw Object.assign(new Error('forced first replacement failure'), { code: 'EPERM' });
    }
    return originalRename(from, to);
  };
  try {
    await atomicWriteFile(unitTarget, Buffer.from('fallback-bytes'));
  } finally {
    fsp.rename = originalRename;
  }
  check('Windows 风格备份回退可完成替换', (await readFile(unitTarget, 'utf8')) === 'fallback-bytes');
  const fallbackEntries = await readdir(workspace);
  check('成功替换后清理备份', !fallbackEntries.some((name) => /\.(tmp|bak)$/.test(name)));

  forcedFailures = 2;
  let rollbackRejected = false;
  fsp.rename = async (from, to) => {
    if (forcedFailures > 0 && from.endsWith('.tmp') && path.resolve(to) === path.resolve(unitTarget)) {
      forcedFailures--;
      throw Object.assign(new Error('forced replacement failure'), { code: 'EPERM' });
    }
    return originalRename(from, to);
  };
  try {
    await atomicWriteFile(unitTarget, Buffer.from('must-not-commit'));
  } catch {
    rollbackRejected = true;
  } finally {
    fsp.rename = originalRename;
  }
  check('二次替换失败返回错误', rollbackRejected);
  check('二次失败回滚原文件', (await readFile(unitTarget, 'utf8')) === 'fallback-bytes');
  const rollbackEntries = await readdir(workspace);
  check('回滚后清理临时与备份', !rollbackEntries.some((name) => /\.(tmp|bak)$/.test(name)));

  const recent = path.join(documents, 'recent.pdf');
  const sidecar = `${recent}.arpk`;
  const legacy = path.join(documents, 'legacy.pdf');
  const thirteenth = path.join(documents, 'thirteenth.pdf');
  const outside = path.join(workspace, 'outside.pdf');
  const writable = path.join(documents, 'writable.pdf');
  for (const [file, text] of [
    [recent, '%PDF-recent'],
    [sidecar, 'sidecar'],
    [legacy, 'legacy'],
    [thirteenth, 'thirteenth'],
    [outside, 'outside'],
    [writable, 'old-writable'],
  ]) await writeFile(file, text);

  const recents = [
    { path: recent, name: 'recent.pdf', at: 1 },
    legacy,
    ...Array.from({ length: 9 }, (_, i) => ({ path: path.join(documents, `missing-${i}.pdf`) })),
    { path: writable, name: 'writable.pdf', at: 2 },
    { path: thirteenth, name: 'thirteenth.pdf', at: 3 },
  ];
  check('测试最近列表恰好超出上限', recents.length === 13);
  await writeFile(path.join(userData, 'settings.json'), JSON.stringify({ recents }));

  // Set userData in a temporary bootstrap before the real main process starts.
  // The explicit Chromium switch is also supplied; no real profile is touched.
  const bootstrap = path.join(workspace, 'bootstrap.cjs');
  await writeFile(
    bootstrap,
    `const { app } = require('electron');\n` +
      `app.setPath('userData', ${JSON.stringify(userData)});\n` +
      `require(${JSON.stringify(mainPath)});\n`,
  );
  const env = { ...process.env, PLP_TEST_USER_DATA: userData };
  delete env.ELECTRON_RUN_AS_NODE;
  app = await electron.launch({
    args: [bootstrap, `--user-data-dir=${userData}`, '--no-first-run'],
    cwd: projectRoot,
    env,
  });
  const actualUserData = await app.evaluate(({ app: electronApp }) => electronApp.getPath('userData'));
  check('使用独立 userData', path.resolve(actualUserData) === path.resolve(userData), actualUserData);

  const win = await app.firstWindow();
  await win.waitForLoadState('domcontentloaded');
  await win.waitForFunction(() => !!window.desktop, { timeout: 15000 });

  const readViaIpc = (filePath) => win.evaluate(async (target) => {
    const result = await window.desktop.readFile(target);
    return result ? { path: result.path, text: new TextDecoder().decode(new Uint8Array(result.bytes)) } : null;
  }, filePath);
  const writeViaIpc = (filePath, bytes) => win.evaluate(
    async ({ target, data }) => window.desktop.writeFile(target, data),
    { target: filePath, data: bytes },
  );

  check('重启后恢复对象型最近文件授权', (await readViaIpc(recent))?.text === '%PDF-recent');
  check('最近文件的 arpk 伴生文件已授权', (await readViaIpc(sidecar))?.text === 'sidecar');
  check('兼容字符串型最近路径', (await readViaIpc(legacy))?.text === 'legacy');
  check('第13条最近记录不授权', (await readViaIpc(thirteenth)) === null);
  check('未列出的路径仍拒绝读取', (await readViaIpc(outside)) === null);

  const emptyPath = await win.evaluate(() => window.desktop.writeFile('', [1]));
  const numericPath = await win.evaluate(() => window.desktop.writeFile(42, [1]));
  const invalidBytes = await writeViaIpc(writable, [1, 256]);
  check('拒绝空/非字符串路径', emptyPath.ok === false && numericPath.ok === false);
  check('拒绝非法字节数组', invalidBytes.ok === false);
  check('非法输入不截断旧文件', (await readFile(writable, 'utf8')) === 'old-writable');

  const deniedWrite = await writeViaIpc(outside, [9]);
  check('未授权路径拒绝写入', deniedWrite.ok === false);
  check('拒绝写入不改变旧文件', (await readFile(outside, 'utf8')) === 'outside');

  const ui8 = await win.evaluate(
    async (target) => window.desktop.writeFile(target, new Uint8Array([0, 1, 2, 255])),
    writable,
  );
  check('接受 Uint8Array', ui8.ok === true);
  check('Uint8Array 内容完整', (await readFile(writable)).equals(Buffer.from([0, 1, 2, 255])));

  const arrayBuffer = await win.evaluate(async (target) => {
    const bytes = new Uint8Array([5, 6, 7]).buffer;
    return window.desktop.writeFile(target, bytes);
  }, writable);
  check('接受 ArrayBuffer', arrayBuffer.ok === true);
  check('ArrayBuffer 内容完整', (await readFile(writable)).equals(Buffer.from([5, 6, 7])));

  const plainArray = await writeViaIpc(writable, [8, 9]);
  check('接受普通字节数组', plainArray.ok === true);
  check('普通数组写入正确', (await readFile(writable)).equals(Buffer.from([8, 9])));
  const documentsEntries = await readdir(documents);
  check('真实 IPC 写入无临时残留', !documentsEntries.some((name) => /\.(tmp|bak)$/.test(name)));

  const beforeNavigation = win.url();
  await win.evaluate(() => setTimeout(() => location.assign('https://example.invalid/'), 0));
  await win.waitForTimeout(700);
  check('主窗口阻止外部 URL 导航', win.url() === beforeNavigation, win.url());
} catch (error) {
  failed++;
  console.error(error);
} finally {
  if (app) {
    try {
      await app.evaluate(({ app: electronApp }) => electronApp.exit(0));
      await app.waitForExit();
    } catch {
      try { await app.close(); } catch { /* process already gone */ }
    }
  }
  await rm(workspace, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}

console.log(`\n结果: ${passed} 通过 / ${failed} 失败`);
if (failed > 0) process.exitCode = 1;
