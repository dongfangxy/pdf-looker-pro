import type { I18n } from '../i18n/index.js';

export interface OcrPageResult {
  page: number;
  text: string;
  confidence: number;
}

export interface OcrSetupValues {
  language: 'eng' | 'chi_sim+eng';
  range: string;
}

export function showOcrSetupDialog(
  i18n: I18n,
  options: { pageCount: number; currentPage: number },
): Promise<OcrSetupValues | null> {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    const box = document.createElement('div');
    box.className = 'modal modal-narrow';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    const title = document.createElement('div');
    title.className = 'modal-title';
    title.textContent = i18n.t('ocrTitle');
    const body = document.createElement('div');
    body.className = 'modal-body';
    const languageLabel = document.createElement('label');
    languageLabel.className = 'print-label';
    languageLabel.textContent = i18n.t('ocrLanguage');
    const language = document.createElement('select');
    language.className = 'modal-input print-select ocr-language';
    for (const [value, key] of [['eng', 'ocrLanguageEng'], ['chi_sim+eng', 'ocrLanguageChinese']] as const) {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = i18n.t(key);
      language.appendChild(option);
    }
    languageLabel.appendChild(language);
    const rangeLabel = document.createElement('label');
    rangeLabel.className = 'print-label';
    rangeLabel.textContent = i18n.t('ocrRange');
    const range = document.createElement('input');
    range.className = 'modal-input print-range-input ocr-range';
    range.value = String(options.currentPage);
    rangeLabel.appendChild(range);
    const hint = document.createElement('p');
    hint.className = 'modal-line ocr-note';
    hint.textContent = `${i18n.t('printRangeHint')} (1-${options.pageCount})`;
    const note = document.createElement('p');
    note.className = 'modal-line ocr-note';
    note.textContent = i18n.t('ocrNote');
    body.append(languageLabel, rangeLabel, hint, note);
    const footer = document.createElement('div');
    footer.className = 'modal-footer';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'btn modal-cancel';
    cancel.textContent = i18n.t('printCancel');
    const start = document.createElement('button');
    start.type = 'button';
    start.className = 'btn primary modal-confirm';
    start.textContent = i18n.t('ocrStart');
    footer.append(cancel, start);
    box.append(title, body, footer);
    overlay.appendChild(box);
    const finish = (value: OcrSetupValues | null): void => {
      document.removeEventListener('keydown', onKey, true);
      overlay.remove();
      resolve(value);
    };
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') { event.preventDefault(); finish(null); }
    };
    start.addEventListener('click', () => finish({ language: language.value as OcrSetupValues['language'], range: range.value }));
    cancel.addEventListener('click', () => finish(null));
    overlay.addEventListener('click', (event) => { if (event.target === overlay) finish(null); });
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(overlay);
    range.focus();
  });
}

export interface OcrDialogController {
  update(options: { results: OcrPageResult[]; progress: string; busy: boolean; error?: string }): void;
  close(): void;
}

export function showOcrDialog(
  i18n: I18n,
  options: {
    results: OcrPageResult[];
    progress: string;
    busy: boolean;
    error?: string;
    onClose?(): void;
    onSave?(): void;
    onCopy?(): void;
  },
): OcrDialogController {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  const box = document.createElement('div');
  box.className = 'modal modal-wide modal-ocr';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  const title = document.createElement('div');
  title.className = 'modal-title';
  title.textContent = i18n.t('ocrTitle');
  const status = document.createElement('div');
  const body = document.createElement('div');
  body.className = 'modal-body ocr-results';
  const renderResults = (results: OcrPageResult[]): void => {
    body.replaceChildren();
    if (results.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'modal-line';
      empty.textContent = i18n.t('ocrEmpty');
      body.appendChild(empty);
    }
    for (const result of results) {
      const section = document.createElement('section');
      section.className = 'ocr-page';
      const heading = document.createElement('h3');
      heading.textContent = `${i18n.t('pageNumber')} ${result.page} · ${Math.round(result.confidence)}%`;
      const pre = document.createElement('pre');
      pre.textContent = result.text || i18n.t('ocrNoText');
      section.append(heading, pre);
      body.appendChild(section);
    }
  };
  renderResults(options.results);
  const footer = document.createElement('div');
  footer.className = 'modal-footer';
  const copy = document.createElement('button');
  copy.type = 'button';
  copy.className = 'btn ocr-copy';
  copy.textContent = i18n.t('ocrCopy');
  copy.disabled = options.busy || options.results.length === 0;
  copy.addEventListener('click', () => options.onCopy?.());
  const save = document.createElement('button');
  save.type = 'button';
  save.className = 'btn ocr-save';
  save.textContent = i18n.t('ocrSave');
  save.disabled = options.busy || options.results.length === 0;
  save.addEventListener('click', () => options.onSave?.());
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'btn primary modal-confirm';
  close.textContent = i18n.t('close');
  close.addEventListener('click', () => finish());
  footer.append(copy, save, close);
  box.append(title, status, body, footer);
  overlay.appendChild(box);
  const finish = (): void => {
    document.removeEventListener('keydown', onKey, true);
    overlay.remove();
    options.onClose?.();
  };
  const onKey = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') {
      event.preventDefault();
      finish();
    }
  };
  overlay.addEventListener('click', (event) => { if (event.target === overlay) finish(); });
  document.addEventListener('keydown', onKey, true);
  document.body.appendChild(overlay);
  close.focus();
  const controller: OcrDialogController = {
    update(next) {
      status.className = `ocr-progress${next.error ? ' ocr-error' : ''}`;
      status.textContent = next.error ? `${next.progress}\n${next.error}` : next.progress;
      renderResults(next.results);
      copy.disabled = next.busy || next.results.length === 0;
      save.disabled = next.busy || next.results.length === 0;
    },
    close: finish,
  };
  controller.update(options);
  return controller;
}

export function ocrPlainText(results: readonly OcrPageResult[]): string {
  return results.map((result) => `--- ${result.page} ---\n${result.text}`).join('\n\n');
}
