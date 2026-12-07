/** Local reading bookmarks keyed by the document fingerprint (never the file path). */

export interface ReadingBookmark {
  id: string;
  page: number;
  title: string;
  createdAt: number;
}

const STORAGE_KEY = 'pdfreader.reading-bookmarks.v1';
const MAX_DOCUMENTS = 100;
const MAX_PER_DOCUMENT = 200;

type Store = Record<string, ReadingBookmark[]>;

function readStore(): Store {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Store = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (!Array.isArray(value)) continue;
      out[key] = value.filter(isBookmark).slice(0, MAX_PER_DOCUMENT);
    }
    return out;
  } catch {
    return {};
  }
}

function isBookmark(value: unknown): value is ReadingBookmark {
  if (!value || typeof value !== 'object') return false;
  const item = value as Partial<ReadingBookmark>;
  return typeof item.id === 'string' && typeof item.title === 'string' &&
    typeof item.page === 'number' && Number.isInteger(item.page) && item.page > 0 &&
    typeof item.createdAt === 'number';
}

function writeStore(store: Store): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Best-effort persistence; private mode/quota must not break reading.
  }
}

export function listBookmarks(documentKey: string): ReadingBookmark[] {
  return (readStore()[documentKey] ?? []).sort((a, b) => a.page - b.page || a.createdAt - b.createdAt);
}

export function addBookmark(documentKey: string, page: number, title: string): ReadingBookmark[] {
  const store = readStore();
  const list = store[documentKey] ?? [];
  if (!list.some((bookmark) => bookmark.page === page)) {
    list.push({
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      page,
      title: title.trim() || `Page ${page}`,
      createdAt: Date.now(),
    });
  }
  store[documentKey] = list.slice(-MAX_PER_DOCUMENT);
  const keys = Object.keys(store);
  for (const stale of keys.slice(0, Math.max(0, keys.length - MAX_DOCUMENTS))) delete store[stale];
  writeStore(store);
  return listBookmarks(documentKey);
}

export function removeBookmark(documentKey: string, id: string): ReadingBookmark[] {
  const store = readStore();
  store[documentKey] = (store[documentKey] ?? []).filter((bookmark) => bookmark.id !== id);
  writeStore(store);
  return listBookmarks(documentKey);
}
