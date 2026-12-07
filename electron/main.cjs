'use strict';
/**
 * Electron main process.
 *
 * The renderer is served over a privileged `app://` scheme rather than `file://`:
 * Chromium refuses to construct a Worker from a `file://` script when the page
 * origin is opaque, and the PDF engine runs in a worker.
 *
 * Everything the desktop shell adds beyond the web build — the native menu, native
 * file dialogs, window geometry, the recent list, single-instance behaviour and
 * file associations — is funnelled through the preload bridge so the renderer stays
 * a plain web application that also happens to run in a browser.
 */
const { app, BrowserWindow, Menu, dialog, ipcMain, protocol, shell } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { pathToFileURL } = require('node:url');

const ROOT = path.join(__dirname, '..', 'dist');
const SCHEME = 'app';
const HOST = 'bundle';
const ENTRY = `${SCHEME}://${HOST}/index.html`;

/** Content types for the asset kinds the bundle actually contains. */
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.pdf': 'application/pdf',
  '.arpk': 'application/octet-stream',
  '.wasm': 'application/wasm',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.bcmap': 'application/octet-stream',
  '.icc': 'application/vnd.iccprofile',
  '.bin': 'application/octet-stream',
};

protocol.registerSchemesAsPrivileged([
  {
    scheme: SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true },
  },
]);

// ------------------------------------------------------------------- settings

const DEFAULT_SETTINGS = {
  window: { width: 1280, height: 880, x: null, y: null, maximized: false },
  recents: [],
  language: 'zh-CN',
  viewMode: 'continuous',
  theme: 'dark',
  showStatusBar: true,
  pageGap: 'normal',
  defaultViewMode: 'continuous',
  defaultZoomMode: 'fit-width',
  lastOpenDir: null,
};

/** Keys the renderer is allowed to persist through the settings bridge. */
const PERSISTED_KEYS = [
  'language',
  'viewMode',
  'theme',
  'showStatusBar',
  'showSidebar',
  'pageGap',
  'defaultViewMode',
  'defaultZoomMode',
  'styles',
  'hiddenCommands',
];
const MAX_RECENTS = 12;

let settings = { ...DEFAULT_SETTINGS };
let settingsPath = '';
let settingsWriteTimer = null;

/**
 * Carries preferences over from the previous product name.
 *
 * Renaming the application moves Electron's userData directory, which would
 * silently drop the recent list and every preference. This runs once, before the
 * settings are first read.
 */
async function migrateLegacySettings() {
  const target = path.join(app.getPath('userData'), 'settings.json');
  try {
    await fs.access(target);
    return; // Already have settings under the new name.
  } catch {
    // No settings yet: this may be the first launch after the rename.
  }
  const legacy = path.join(path.dirname(app.getPath('userData')), 'pdfreader', 'settings.json');
  try {
    await fs.copyFile(legacy, target);
  } catch {
    // Nothing to carry over; a fresh install starts with defaults.
  }
}

async function loadSettings() {
  settingsPath = path.join(app.getPath('userData'), 'settings.json');
  try {
    const parsed = JSON.parse(await fs.readFile(settingsPath, 'utf8'));
    settings = {
      ...DEFAULT_SETTINGS,
      ...parsed,
      window: { ...DEFAULT_SETTINGS.window, ...(parsed.window ?? {}) },
      recents: Array.isArray(parsed.recents) ? parsed.recents.slice(0, MAX_RECENTS) : [],
    };
  } catch {
    // A missing or unreadable settings file is not an error: defaults apply.
    settings = { ...DEFAULT_SETTINGS };
  }
}

function scheduleSettingsWrite() {
  if (settingsWriteTimer) clearTimeout(settingsWriteTimer);
  settingsWriteTimer = setTimeout(() => {
    settingsWriteTimer = null;
    fs.writeFile(settingsPath, JSON.stringify(settings, null, 2), 'utf8').catch(() => undefined);
  }, 250);
}

// ---------------------------------------------------------------- file access

/**
 * Paths the user has already chosen through a dialog, the recent list or folder
 * search. Only exact files and their annotation sidecars are granted; no containing
 * directory or sibling file becomes accessible.
 */
const grantedPaths = new Set();

// Bounds on a folder search, so a mistaken path cannot walk a whole disk.
const MAX_SEARCH_FILES = 200;
const MAX_SEARCH_DEPTH = 4;

function grantPath(target) {
  const resolved = path.resolve(target);
  grantedPaths.add(resolved);
  // The annotation sidecar lives beside its document, so choosing one grants both.
  grantedPaths.add(`${resolved}.arpk`);
  return resolved;
}

/**
 * Restores only the paths explicitly persisted in the recent list.
 *
 * Recents normally contain `{ path, name, at }`; accepting a bare string as well keeps
 * older/manually edited settings useful without granting a containing directory.
 * Empty and NUL-containing entries are ignored. No existence check is made, so a
 * temporarily missing recent entry is not silently dropped from the list.
 */
function restoreRecentGrants() {
  if (!Array.isArray(settings.recents)) return;
  for (const entry of settings.recents.slice(0, MAX_RECENTS)) {
    const candidate = typeof entry === 'string' ? entry : entry?.path;
    if (typeof candidate !== 'string' || candidate.trim() === '' || candidate.includes('\0')) {
      continue;
    }
    try {
      grantPath(candidate);
    } catch {
      // A path Node cannot resolve is not a usable recent entry.
    }
  }
}

/** Converts the structured-clone byte representations accepted by the bridge. */
function bytesToBuffer(value) {
  if (value instanceof Uint8Array) {
    return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
  }
  if (value instanceof ArrayBuffer) return Buffer.from(value);
  // Buffer is a Uint8Array subclass and follows the same byte-offset rules.
  if (ArrayBuffer.isView(value)) return null;
  // JSON-style byte arrays (including Buffer's `{ type, data }` representation) are
  // also serialisable, but truncation such as 256 -> 0 must never be accepted.
  const values = Array.isArray(value)
    ? value
    : value && typeof value === 'object' && value.type === 'Buffer' && Array.isArray(value.data)
      ? value.data
      : null;
  if (!values) return null;
  for (const byte of values) {
    if (!Number.isInteger(byte) || byte < 0 || byte > 255) return null;
  }
  return Buffer.from(values);
}

/**
 * Replaces a file without opening the destination for truncation.
 *
 * The temporary file stays in the destination directory so renames are local and
 * atomic where supported. If replacing an existing target fails (some Windows
 * filesystems do), retain the old file under a unique backup name and only then
 * rename the new bytes into place. A failed replacement puts the backup back.
 */
async function atomicWriteFile(target, bytes) {
  const directory = path.dirname(target);
  const suffix = `${process.pid}.${randomUUID()}`;
  const temporary = path.join(directory, `.${path.basename(target)}.${suffix}.tmp`);
  const backup = path.join(directory, `.${path.basename(target)}.${suffix}.bak`);
  let handle = null;
  let committed = false;
  let backupCreated = false;
  let backupRestored = false;

  try {
    // Never turn an existing directory into a file via the backup route.
    try {
      const info = await fs.lstat(target);
      if (info.isDirectory()) throw new Error('target is a directory');
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
    }

    handle = await fs.open(temporary, 'wx');
    await handle.writeFile(bytes);
    await handle.sync();
    await handle.close();
    handle = null;

    try {
      await fs.rename(temporary, target);
      committed = true;
      return;
    } catch (renameError) {
      // Preserve the old inode by renaming rather than copying over it. If there
      // was no old file, the original rename failure is still the right error.
      let targetInfo = null;
      try {
        targetInfo = await fs.lstat(target);
      } catch {
        // The target disappeared; report the original replacement failure.
      }
      if (!targetInfo) throw renameError;
      if (targetInfo.isDirectory()) throw renameError;
      await fs.rename(target, backup);
      backupCreated = true;
      try {
        await fs.rename(temporary, target);
        committed = true;
      } catch (replaceError) {
        try {
          await fs.rename(backup, target);
          backupRestored = true;
        } catch {
          try {
            await fs.copyFile(backup, target);
            backupRestored = true;
          } catch {
            // Keep the backup; report its location with the original error below.
          }
        }
        if (!backupRestored) {
          replaceError.message += `; previous file retained at ${backup}`;
        }
        throw replaceError;
      }
    }
  } finally {
    if (handle) await handle.close().catch(() => undefined);
    await fs.rm(temporary, { force: true }).catch(() => undefined);
    if (backupCreated && (committed || backupRestored)) {
      await fs.rm(backup, { force: true }).catch(() => undefined);
    }
    // If backupCreated is true but neither committed nor backupRestored, the
    // old file still exists only at .bak and must not be deleted.
  }
}

// --------------------------------------------------------------------- window

let mainWindow = null;
let pendingOpenPath = null;
let closeConfirmed = false;

function resolveAsset(requestUrl) {
  let url;
  try {
    url = new URL(requestUrl);
  } catch {
    return null;
  }
  if (url.protocol !== `${SCHEME}:` || url.host !== HOST) return null;
  const relative = decodeURIComponent(url.pathname).replace(/^\/+/, '');
  const full = path.normalize(path.join(ROOT, relative || 'index.html'));
  if (full !== ROOT && !full.startsWith(ROOT + path.sep)) return null;
  return full;
}

/** Only the bundled index entry (including `/`, query and hash) may navigate. */
function isBundleDocumentUrl(target) {
  try {
    const url = new URL(target);
    const entry = new URL(ENTRY);
    const isEntryPath = url.pathname === entry.pathname || url.pathname === '/';
    return url.protocol === entry.protocol && url.host === entry.host && isEntryPath;
  } catch {
    return false;
  }
}

function openExternalHttp(target) {
  try {
    const url = new URL(target);
    if (url.protocol === 'http:' || url.protocol === 'https:') {
      void shell.openExternal(url.href).catch(() => undefined);
    }
  } catch {
    // Malformed URLs are denied, never forwarded to the OS.
  }
}

/** Restores saved geometry only when it still lands on a connected display. */
function restoredBounds() {
  const saved = settings.window;
  const width = Number.isInteger(saved.width) ? saved.width : 1280;
  const height = Number.isInteger(saved.height) ? saved.height : 880;
  if (!Number.isInteger(saved.x) || !Number.isInteger(saved.y)) return { width, height };
  const displays = require('electron').screen.getAllDisplays();
  const visible = displays.some((display) => {
    const area = display.workArea;
    return saved.x < area.x + area.width - 80 && saved.x + width > area.x + 80 && saved.y < area.y + area.height - 40 && saved.y + height > area.y;
  });
  return visible ? { x: saved.x, y: saved.y, width, height } : { width, height };
}

function captureBounds(win) {
  if (!win || win.isDestroyed()) return;
  const maximized = win.isMaximized();
  // Only record the restored geometry, so un-maximising returns to a usable size.
  if (!maximized && !win.isMinimized()) {
    const bounds = win.getBounds();
    settings.window = { ...settings.window, ...bounds, maximized: false };
  } else {
    settings.window = { ...settings.window, maximized };
  }
  scheduleSettingsWrite();
}

function createWindow() {
  const win = new BrowserWindow({
    ...restoredBounds(),
    minWidth: 720,
    minHeight: 480,
    backgroundColor: '#3a3a3c',
    title: 'PDF Reader',
    show: false,
    autoHideMenuBar: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
      webviewTag: false,
    },
  });

  if (settings.window.maximized) win.maximize();
  win.once('ready-to-show', () => win.show());

  win.on('resize', () => captureBounds(win));
  win.on('move', () => captureBounds(win));
  win.on('maximize', () => captureBounds(win));
  win.on('unmaximize', () => captureBounds(win));

  // Ask the renderer first: unsaved annotations may need a prompt.
  win.on('close', (event) => {
    captureBounds(win);
    if (closeConfirmed) return;
    event.preventDefault();
    win.webContents.send('desktop:close-requested', {});
  });

  // The reader is a single-document application. Allow reloads/navigation for
  // that document only; remote, file and other app:// destinations are denied.
  win.webContents.on('will-navigate', (event, url) => {
    if (!isBundleDocumentUrl(url)) event.preventDefault();
  });
  win.webContents.on('will-attach-webview', (event) => event.preventDefault());

  win.webContents.setWindowOpenHandler(({ url }) => {
    openExternalHttp(url);
    return { action: 'deny' };
  });

  return win;
}

/** Ids of commands the renderer marked as "applies to the focused window". */
function buildMenu(descriptor) {
  const menus = Array.isArray(descriptor?.menus) ? descriptor.menus : [];

  const toItem = (entry) => {
    if (!entry || typeof entry !== 'object') return null;
    if (entry.type === 'separator') return { type: 'separator' };
    const item = { label: String(entry.label ?? '') };
    if (entry.accelerator) item.accelerator = String(entry.accelerator);
    if (typeof entry.enabled === 'boolean') item.enabled = entry.enabled;
    if (typeof entry.checked === 'boolean') item.checked = entry.checked;
    if (Array.isArray(entry.items)) {
      item.submenu = entry.items.map(toItem).filter(Boolean);
      return item.submenu.length > 0 ? item : null;
    }
    if (entry.type === 'role') {
      item.role = entry.role;
      return item;
    }
    const id = Number(entry.id);
    if (!Number.isFinite(id)) return null;
    // `data` carries per-item payloads such as a recent file path.
    const data = typeof entry.data === 'string' ? entry.data : undefined;
    item.click = () => mainWindow?.webContents.send('desktop:menu-command', { id, data });
    return item;
  };

  const template = menus.map((menu) => ({
    label: String(menu.label ?? ''),
    submenu: (Array.isArray(menu.items) ? menu.items : []).map(toItem).filter(Boolean),
  }));

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
  return true;
}

/** Extracts a PDF path from a command line, ignoring switches. */
function pdfFromArgv(argv) {
  for (const arg of argv.slice(1)) {
    if (typeof arg !== 'string' || arg.startsWith('-')) continue;
    if (/\.pdf$/i.test(arg)) return path.resolve(arg);
  }
  return null;
}

async function deliverOpenPath(target) {
  const resolved = grantPath(target);
  if (!mainWindow || mainWindow.webContents.isLoading()) {
    pendingOpenPath = resolved;
    return;
  }
  mainWindow.webContents.send('desktop:open-file', { path: resolved, name: path.basename(resolved) });
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.focus();
}

// ------------------------------------------------------------------ IPC wiring

function registerIpc() {
  ipcMain.handle('desktop:set-menu', (_event, descriptor) => buildMenu(descriptor));

  ipcMain.handle('desktop:set-title', (_event, payload) => {
    if (!mainWindow) return false;
    const title = typeof payload?.title === 'string' && payload.title.length > 0 ? payload.title : 'PDF Reader';
    mainWindow.setTitle(payload?.edited === true ? `${title} *` : title);
    mainWindow.setDocumentEdited?.(payload?.edited === true);
    return true;
  });

  ipcMain.handle('desktop:open-dialog', async (_event, options) => {
    const filters = Array.isArray(options?.filters)
      ? options.filters.filter((filter) => filter && typeof filter.name === 'string' && Array.isArray(filter.extensions))
      : [
          { name: 'PDF', extensions: ['pdf'] },
          { name: 'All files', extensions: ['*'] },
        ];
    const result = await dialog.showOpenDialog(mainWindow, {
      title: typeof options?.title === 'string' && options.title ? options.title : 'Open PDF',
      defaultPath: settings.lastOpenDir ?? undefined,
      properties: ['openFile'],
      filters: filters.length > 0 ? filters : [{ name: 'All files', extensions: ['*'] }],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    const filePath = grantPath(result.filePaths[0]);
    settings.lastOpenDir = path.dirname(filePath);
    scheduleSettingsWrite();
    try {
      const bytes = await fs.readFile(filePath);
      return { path: filePath, name: path.basename(filePath), bytes: new Uint8Array(bytes) };
    } catch (err) {
      return { path: filePath, name: path.basename(filePath), error: String(err) };
    }
  });

  ipcMain.handle('desktop:save-dialog', async (_event, options) => {
    const result = await dialog.showSaveDialog(mainWindow, {
      title: typeof options?.title === 'string' ? options.title : 'Save',
      defaultPath: typeof options?.defaultPath === 'string' ? options.defaultPath : undefined,
      filters: Array.isArray(options?.filters) ? options.filters : [{ name: 'All files', extensions: ['*'] }],
    });
    if (result.canceled || !result.filePath) return null;
    return grantPath(result.filePath);
  });

  ipcMain.handle('desktop:confirm-unsaved', async (_event, payload) => {
    const options = {
      type: 'warning',
      buttons: ['保存', '不保存', '取消'],
      defaultId: 2,
      cancelId: 2,
      noLink: true,
      title: typeof payload?.title === 'string' && payload.title ? payload.title : '未保存的更改',
      message:
        typeof payload?.message === 'string' && payload.message
          ? payload.message
          : '当前文件有尚未保存的修改，是否保存？',
    };
    try {
      const result =
        mainWindow && !mainWindow.isDestroyed()
          ? await dialog.showMessageBox(mainWindow, options)
          : await dialog.showMessageBox(options);
      if (result.response === 0) return 'save';
      if (result.response === 1) return 'discard';
      return 'cancel';
    } catch {
      // A failed/native-closed prompt must not discard work or close the window.
      return 'cancel';
    }
  });

  ipcMain.handle('desktop:write-file', async (_event, payload) => {
    if (typeof payload?.path !== 'string' || payload.path.trim() === '' || payload.path.includes('\0')) {
      return { ok: false, error: 'path must be a non-empty string' };
    }

    let target;
    try {
      target = path.resolve(payload.path);
    } catch (err) {
      return { ok: false, error: String(err?.message ?? err) };
    }
    if (!grantedPaths.has(target)) return { ok: false, error: 'path was not chosen by the user' };

    let bytes;
    try {
      bytes = bytesToBuffer(payload.bytes);
    } catch (err) {
      return { ok: false, error: String(err?.message ?? err) };
    }
    if (!bytes) {
      return {
        ok: false,
        error: 'bytes must be a Uint8Array, ArrayBuffer, or an array of integers from 0 to 255',
      };
    }

    try {
      await atomicWriteFile(target, bytes);
      return { ok: true, path: target };
    } catch (err) {
      return { ok: false, error: String(err?.message ?? err) };
    }
  });

  ipcMain.handle('desktop:read-file', async (_event, payload) => {
    const target = path.resolve(String(payload?.path ?? ''));
    if (!grantedPaths.has(target)) return null;
    try {
      const bytes = await fs.readFile(target);
      return { path: target, name: path.basename(target), bytes: new Uint8Array(bytes) };
    } catch {
      return null;
    }
  });

  /**
   * Lists the PDFs under a folder and grants read access to them.
   *
   * The grant is the point: `read-file` refuses anything the user has not opened, and a
   * folder the user names here is exactly as explicit as one they pick from a dialogue.
   * Depth and count are bounded so a folder pointed at by mistake cannot walk a whole
   * disk.
   */
  ipcMain.handle('desktop:list-pdfs', async (_event, payload) => {
    const root = path.resolve(String(payload?.path ?? ''));
    try {
      const info = await fs.stat(root);
      if (!info.isDirectory()) return { ok: false, error: 'not a directory' };
    } catch {
      return { ok: false, error: 'folder not found' };
    }

    const files = [];
    const walk = async (dir, depth) => {
      if (depth > MAX_SEARCH_DEPTH || files.length >= MAX_SEARCH_FILES) return;
      let entries;
      try {
        entries = await fs.readdir(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        if (files.length >= MAX_SEARCH_FILES) return;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          await walk(full, depth + 1);
          continue;
        }
        if (!entry.isFile() || !/\.pdf$/i.test(entry.name)) continue;
        grantedPaths.add(full);
        files.push(full);
      }
    };
    await walk(root, 0);
    return { ok: true, files, truncated: files.length >= MAX_SEARCH_FILES };
  });

  ipcMain.handle('desktop:settings-read', () => settings);

  /**
   * Pulls a file that was queued before the renderer was listening.
   *
   * The main process learns about a command-line or association file as soon as the
   * page finishes loading, but the renderer only subscribes once its resource pack
   * has loaded. Without a pull path that message would be delivered into the void.
   */
// Printing is a renderer-driven flow: the page builds the printable document and
// the print stylesheet selects it, so the main process only raises the dialogue.
ipcMain.handle('desktop:print', async (event, options) => {
  const contents = event.sender;
  return new Promise((resolve) => {
    try {
      contents.print(
        {
          silent: false,
          printBackground: options && options.printBackground === false ? false : true,
          margins: { marginType: 'none' },
        },
        (success, failureReason) => resolve({ ok: success === true, reason: failureReason }),
      );
    } catch (error) {
      resolve({ ok: false, reason: String(error && error.message ? error.message : error) });
    }
  });
});
  ipcMain.handle('desktop:take-pending-open', () => {
    const target = pendingOpenPath;
    pendingOpenPath = null;
    return target ? { path: target, name: path.basename(target) } : null;
  });

  ipcMain.handle('desktop:settings-patch', (_event, patch) => {
    if (!patch || typeof patch !== 'object') return settings;
    for (const key of PERSISTED_KEYS) {
      if (patch[key] !== undefined) settings[key] = patch[key];
    }
    if (Array.isArray(patch.recents)) settings.recents = patch.recents.slice(0, MAX_RECENTS);
    scheduleSettingsWrite();
    return settings;
  });

  ipcMain.on('desktop:close-confirmed', () => {
    closeConfirmed = true;
    mainWindow?.close();
  });
}

// ----------------------------------------------------------------------- life

// A second launch focuses the existing window and forwards any file argument.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    const target = pdfFromArgv(argv);
    if (target) void deliverOpenPath(target);
    else if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.on('open-file', (event, filePath) => {
    event.preventDefault();
    void deliverOpenPath(filePath);
  });

  app.whenReady().then(async () => {
    app.setAppUserModelId('local.pdfreader');

    protocol.handle(SCHEME, async (request) => {
      const file = resolveAsset(request.url);
      if (!file) return new Response('Not found', { status: 404 });
      try {
        const data = await fs.readFile(file);
        const type = MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream';
        return new Response(data, { status: 200, headers: { 'content-type': type } });
      } catch {
        return new Response('Not found', { status: 404 });
      }
    });

    await migrateLegacySettings();
    await loadSettings();
    restoreRecentGrants();
    registerIpc();

    mainWindow = createWindow();
    mainWindow.webContents.once('did-finish-load', () => {
      const fromArgv = pdfFromArgv(process.argv);
      const target = pendingOpenPath ?? fromArgv;
      pendingOpenPath = null;
      if (target) void deliverOpenPath(target);
    });
    await mainWindow.loadURL(ENTRY);

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        mainWindow = createWindow();
        void mainWindow.loadURL(ENTRY);
      }
    });
  });

  app.on('before-quit', () => {
    if (settingsWriteTimer) {
      clearTimeout(settingsWriteTimer);
      settingsWriteTimer = null;
      try {
        require('node:fs').writeFileSync(settingsPath, JSON.stringify(settings, null, 2), 'utf8');
      } catch {
        // Losing the final write only costs the last few pixels of window geometry.
      }
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
