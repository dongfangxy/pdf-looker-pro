/**
 * Interactive AcroForm widgets.
 *
 * Geometry comes from the project's lightweight PDF parser; values and appearance
 * generation stay with pdf.js. The controls use the same annotation ids as pdf.js so
 * `annotationStorage` and `PDFDocumentProxy.saveDocument()` can persist them.
 *
 * XFA-only documents, signatures and unsupported field types are shown as disabled
 * controls rather than silently treated as ordinary text fields.
 */
import type { PdfDocument, PdfPage } from '../viewer/pdf-document.js';
import type { AnnotRect } from '../annotations/model.js';
import { toScreen } from '../annotations/model.js';
import type { PageGeometry } from '../annotations/layer.js';

export type FormFieldKind = 'text' | 'checkbox' | 'radio' | 'select' | 'unsupported';

export interface FormField {
  id: string;
  name: string;
  page: number;
  kind: FormFieldKind;
  rect: AnnotRect;
  value: string | boolean | string[];
  defaultValue: string | boolean | string[];
  options: Array<{ value: string; label: string }>;
  readOnly: boolean;
  required: boolean;
  multiline: boolean;
  password: boolean;
  maxLength: number | null;
  exportValue: string;
  signature: boolean;
}

interface RawAnnotation {
  id?: string;
  fieldName?: string;
  fieldType?: string;
  fieldValue?: unknown;
  defaultValue?: unknown;
  alternativeText?: string;
  rect?: number[];
  readOnly?: boolean;
  required?: boolean;
  multiline?: boolean;
  password?: boolean;
  maxLen?: number;
  fieldFlags?: number;
  options?: Array<{ exportValue?: string; displayValue?: string }>;
  buttonValue?: string;
  fieldIds?: string[];
  subtype?: string;
}

export interface FormChange {
  field: FormField;
  value: FormField['value'];
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : value == null ? '' : String(value);
}

function normaliseValue(value: unknown, multiple: boolean): string | boolean | string[] {
  if (multiple && Array.isArray(value)) return value.map(asString);
  if (typeof value === 'boolean') return value;
  return asString(value);
}

function fieldKind(raw: RawAnnotation): FormFieldKind {
  if (raw.fieldType === 'Tx') return 'text';
  if (raw.fieldType === 'Btn') {
    // PDF field flags: Radio=1<<15, Pushbutton=1<<16.
    if (((raw.fieldFlags ?? 0) & 0x10000) !== 0) return 'unsupported';
    if (isRadio(raw)) return 'radio';
    return 'checkbox';
  }
  if (raw.fieldType === 'Ch') return 'select';
  return 'unsupported';
}

function isRadio(raw: RawAnnotation): boolean {
  return raw.fieldType === 'Btn' && ((raw.fieldFlags ?? 0) & 0x8000) !== 0;
}

function isPushButton(raw: RawAnnotation): boolean {
  return raw.fieldType === 'Btn' && ((raw.fieldFlags ?? 0) & 0x10000) !== 0;
}

function isListBox(raw: RawAnnotation): boolean {
  return raw.fieldType === 'Ch' && ((raw.fieldFlags ?? 0) & 0x20000) !== 0;
}

function toRect(rect: number[] | undefined): AnnotRect | null {
  if (!Array.isArray(rect) || rect.length < 4 || rect.some((n) => !Number.isFinite(n))) return null;
  const [x1, y1, x2, y2] = rect;
  return {
    x: Math.min(x1!, x2!),
    // pdf.js rectangles are already in unrotated top-left display coordinates? No:
    // they remain PDF user space. The caller replaces this with parser geometry.
    y: Math.min(y1!, y2!),
    w: Math.abs(x2! - x1!),
    h: Math.abs(y2! - y1!),
  };
}

export class FormLayer {
  private readonly roots = new Map<number, HTMLDivElement>();
  private fields = new Map<string, FormField>();
  private pages = new Map<number, number[]>();
  private dirty = new Set<string>();
  private visible = true;
  private enabled = true;
  private doc: PdfDocument | null = null;

  constructor(
    _scroll: HTMLElement,
    private readonly geometryFor: (page: number) => PageGeometry | null,
    private readonly onDirty: () => void,
  ) {}

  clear(): void {
    for (const root of this.roots.values()) root.remove();
    this.roots.clear();
    this.fields.clear();
    this.pages.clear();
    this.dirty.clear();
    this.doc = null;
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    this.refreshAll();
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.refreshAll();
  }

  get allFields(): FormField[] {
    return [...this.fields.values()];
  }

  get isDirty(): boolean {
    return this.dirty.size > 0;
  }

  markSaved(): void {
    this.dirty.clear();
  }

  /** Reads all widget annotations through pdf.js and merges exact parser geometry. */
  async load(doc: PdfDocument, geometry: ReadonlyMap<string, AnnotRect>, pageForId: ReadonlyMap<string, number>): Promise<FormField[]> {
    this.clear();
    this.doc = doc;
    for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber++) {
      let page: PdfPage;
      try {
        page = await doc.getPage(pageNumber);
      } catch {
        continue;
      }
      let annotations: RawAnnotation[] = [];
      try {
        annotations = (await page.getAnnotations({ intent: 'display' })) as RawAnnotation[];
      } catch {
        continue;
      }
      const pageFields: number[] = [];
      for (const raw of annotations) {
        if (raw.subtype !== 'Widget' || !raw.id || !raw.fieldName) continue;
        const kind = isRadio(raw) ? 'radio' : fieldKind(raw);
        if (isPushButton(raw)) continue;
        const objectId = raw.id.match(/^(\d+)R$/)?.[1];
        const parsedRect = objectId ? geometry.get(objectId) : undefined;
        const fallback = toRect(raw.rect);
        const rect = parsedRect ?? fallback;
        if (!rect || rect.w < 2 || rect.h < 2) continue;
        const multiple = isListBox(raw);
        const value = normaliseValue(raw.fieldValue, multiple);
        const defaultValue = normaliseValue(raw.defaultValue, multiple);
        const field: FormField = {
          id: raw.id,
          name: raw.fieldName,
          page: objectId ? pageForId.get(objectId) ?? pageNumber : pageNumber,
          kind: raw.fieldType === 'Sig' ? 'unsupported' : kind,
          rect,
          value,
          defaultValue,
          options: (raw.options ?? []).map((option) => ({
            value: asString(option.exportValue ?? option.displayValue),
            label: asString(option.displayValue ?? option.exportValue),
          })),
          readOnly: raw.readOnly === true || raw.fieldType === 'Sig',
          required: raw.required === true,
          multiline: raw.multiline === true,
          password: raw.password === true,
          maxLength: typeof raw.maxLen === 'number' && raw.maxLen > 0 ? raw.maxLen : null,
          exportValue: asString(raw.buttonValue),
          signature: raw.fieldType === 'Sig',
        };
        this.fields.set(field.id, field);
        pageFields.push(pageNumber);
      }
      if (pageFields.length > 0) this.pages.set(pageNumber, pageFields);
    }
    this.refreshAll();
    return this.allFields;
  }

  /** Stores a value in pdf.js and updates the local field/data model. */
  setValue(id: string, value: FormField['value'], markDirty = true): void {
    const field = this.fields.get(id);
    if (!field || field.readOnly || !this.doc) return;
    field.value = value;
    this.doc.annotationStorage.setValue(id, { value });
    if (markDirty) this.dirty.add(id);
    else this.dirty.delete(id);
    this.onDirty();
  }

  reset(): void {
    for (const field of this.fields.values()) {
      if (!field.readOnly) this.setValue(field.id, field.defaultValue);
    }
    this.refreshAll();
  }

  /** JSON-safe field data keyed by field name, with duplicate widgets grouped. */
  exportData(): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const field of this.fields.values()) {
      if (field.kind === 'unsupported' && field.signature) continue;
      const current = out[field.name];
      if (current === undefined) out[field.name] = field.value;
      else if (Array.isArray(current)) current.push(field.value);
      else out[field.name] = [current, field.value];
    }
    return out;
  }

  importData(data: unknown): { applied: number; skipped: string[] } {
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('表单数据必须是 JSON 对象');
    const record = data as Record<string, unknown>;
    const skipped: string[] = [];
    let applied = 0;
    for (const field of this.fields.values()) {
      if (!(field.name in record) || field.readOnly) continue;
      let value = record[field.name];
      if (Array.isArray(value) && value.length > 0 && Array.isArray(field.defaultValue) === false) {
        value = value[0];
      }
      if (field.kind === 'checkbox' || field.kind === 'radio') {
        const text = asString(value).toLowerCase();
        value = value === true || text === 'true' || text === '1' || text === 'yes' || text === field.exportValue;
      } else if (field.kind === 'select' && Array.isArray(field.defaultValue) && !Array.isArray(value)) {
        value = [asString(value)];
      } else if (field.kind !== 'select') {
        value = asString(value);
      }
      this.setValue(field.id, value as FormField['value']);
      applied++;
    }
    for (const key of Object.keys(record)) {
      if (![...this.fields.values()].some((field) => field.name === key)) skipped.push(key);
    }
    this.refreshAll();
    return { applied, skipped };
  }

  refreshAll(): void {
    for (const page of this.pages.keys()) this.renderPage(page);
  }

  private rootFor(page: number, element: HTMLElement): HTMLDivElement {
    const existing = this.roots.get(page);
    if (existing?.parentElement === element) return existing;
    existing?.remove();
    const root = document.createElement('div');
    root.className = 'form-layer';
    root.dataset['formPage'] = String(page);
    element.appendChild(root);
    this.roots.set(page, root);
    return root;
  }

  private renderPage(pageNumber: number): void {
    const geometry = this.geometryFor(pageNumber);
    if (!geometry) return;
    const root = this.rootFor(pageNumber, geometry.element);
    root.replaceChildren();
    root.style.display = this.visible ? '' : 'none';
    const pageWidth = geometry.element.clientWidth || geometry.pageWidth * geometry.scale;
    root.style.width = `${pageWidth}px`;
    for (const field of this.fields.values()) {
      if (field.page !== pageNumber) continue;
      const s = toScreen(field.rect, geometry.rotation, geometry.pageWidth, geometry.pageHeight, geometry.scale);
      const control = this.createControl(field);
      control.style.left = `${s.left}px`;
      control.style.top = `${s.top}px`;
      control.style.width = `${Math.max(12, s.width)}px`;
      control.style.height = `${Math.max(12, s.height)}px`;
      root.appendChild(control);
    }
  }

  private createControl(field: FormField): HTMLElement {
    const wrapper = document.createElement('div');
    wrapper.className = 'form-widget';
    wrapper.dataset['fieldId'] = field.id;
    wrapper.dataset['fieldName'] = field.name;
    wrapper.title = field.signature ? `${field.name}（签名字段，暂不支持填写）` : field.name;
    const disabled = field.readOnly || !this.enabled || field.kind === 'unsupported';
    if (field.kind === 'text') {
      const input = document.createElement(field.multiline ? 'textarea' : 'input');
      input.className = 'form-input';
      input.value = asString(field.value);
      let textInput: HTMLInputElement | null = null;
      if (input instanceof HTMLInputElement) {
        textInput = input;
        textInput.type = field.password ? 'password' : 'text';
        if (field.maxLength) textInput.maxLength = field.maxLength;
      } else if (field.maxLength) {
        input.maxLength = field.maxLength;
      }
      input.disabled = disabled;
      if (textInput) textInput.readOnly = field.readOnly;
      else input.readOnly = field.readOnly;
      input.setAttribute('aria-label', field.name);
      input.addEventListener('input', () => this.setValue(field.id, input.value));
      input.addEventListener('pointerdown', (event) => event.stopPropagation());
      wrapper.appendChild(input);
    } else if (field.kind === 'checkbox' || field.kind === 'radio') {
      const label = document.createElement('label');
      label.className = 'form-choice';
      const input = document.createElement('input');
      input.type = field.kind === 'radio' ? 'radio' : 'checkbox';
      input.name = field.name;
      input.checked = field.value === true || asString(field.value) === field.exportValue;
      input.disabled = disabled;
      input.setAttribute('aria-label', field.name);
      input.addEventListener('change', () => this.setValue(field.id, input.checked));
      input.addEventListener('pointerdown', (event) => event.stopPropagation());
      label.appendChild(input);
      wrapper.appendChild(label);
    } else if (field.kind === 'select') {
      const select = document.createElement('select');
      select.className = 'form-input';
      select.multiple = Array.isArray(field.defaultValue);
      select.disabled = disabled;
      select.setAttribute('aria-label', field.name);
      for (const option of field.options) {
        const node = document.createElement('option');
        node.value = option.value;
        node.textContent = option.label;
        select.appendChild(node);
      }
      const selected = Array.isArray(field.value) ? field.value.map(asString) : [asString(field.value)];
      for (const option of Array.from(select.options)) option.selected = selected.includes(option.value);
      select.addEventListener('change', () => {
        const value = select.multiple
          ? Array.from(select.selectedOptions).map((option) => option.value)
          : select.value;
        this.setValue(field.id, value);
      });
      select.addEventListener('pointerdown', (event) => event.stopPropagation());
      wrapper.appendChild(select);
    } else {
      const note = document.createElement('div');
      note.className = 'form-unsupported';
      note.textContent = field.signature ? '签名' : '不支持';
      wrapper.appendChild(note);
    }
    return wrapper;
  }
}
