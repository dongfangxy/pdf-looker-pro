/**
 * Per-document optional-content visibility.
 *
 * pdf.js group ids are object references and are stable for a given file, but a
 * structural rewrite can renumber them. The layer name is stored as a fallback so a
 * preference still applies after such a rewrite when names remain unique.
 */
export interface LayerVisibilityPreference {
  id: string;
  name: string;
  visible: boolean;
}

const STORAGE_KEY = 'pdfreader.layers.v1';
const MAX_DOCUMENTS = 50;

type Store = Record<string, LayerVisibilityPreference[]>;

function readStore(): Store {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Store = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (!Array.isArray(value)) continue;
      out[key] = value.filter((entry): entry is LayerVisibilityPreference => {
        if (!entry || typeof entry !== 'object') return false;
        const item = entry as Partial<LayerVisibilityPreference>;
        return typeof item.id === 'string' && typeof item.name === 'string' && typeof item.visible === 'boolean';
      });
    }
    return out;
  } catch {
    return {};
  }
}

function writeStore(store: Store): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Visibility persistence is best-effort; private mode/quota must not affect reading.
  }
}

export function loadLayerVisibility(key: string): LayerVisibilityPreference[] {
  if (!key) return [];
  return readStore()[key] ?? [];
}

export function saveLayerVisibility(key: string, layers: readonly LayerVisibilityPreference[]): void {
  if (!key) return;
  const store = readStore();
  delete store[key];
  store[key] = layers.map((layer) => ({ id: layer.id, name: layer.name, visible: layer.visible }));
  const keys = Object.keys(store);
  for (const stale of keys.slice(0, Math.max(0, keys.length - MAX_DOCUMENTS))) delete store[stale];
  writeStore(store);
}
