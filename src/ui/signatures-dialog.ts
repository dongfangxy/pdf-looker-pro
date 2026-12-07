import type { I18n } from '../i18n/index.js';
import type { SignatureMetadata, SignatureVerification } from '../signatures/verify.js';

export interface SignatureRow {
  meta: SignatureMetadata;
  verification?: SignatureVerification;
  error?: string;
}

export interface SignaturesDialogController {
  update(verifying: boolean): void;
  close(): void;
}

export function showSignaturesDialog(
  i18n: I18n,
  options: { rows: SignatureRow[]; verifying: boolean; onVerify(): void },
): SignaturesDialogController {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  const box = document.createElement('div');
  box.className = 'modal modal-wide modal-signatures';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  const title = document.createElement('div');
  title.className = 'modal-title';
  title.textContent = i18n.t('signatureTitle');
  const body = document.createElement('div');
  body.className = 'modal-body signature-list';

  const renderRows = (): void => {
    body.replaceChildren();
    if (options.rows.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'modal-line';
      empty.textContent = i18n.t('signatureNone');
      body.appendChild(empty);
    }
    for (const row of options.rows) {
      const section = document.createElement('section');
      section.className = `signature-row${row.verification ? (row.verification.valid ? ' valid' : (row.verification.supported ? ' invalid' : ' unsupported')) : ''}`;
      const heading = document.createElement('h3');
      heading.textContent = row.meta.fieldName || row.verification?.signerName || i18n.t('signatureTitle');
      section.appendChild(heading);
      const add = (label: string, value: string | number | undefined): void => {
        if (value === undefined || value === '') return;
        const line = document.createElement('div');
        line.className = 'signature-detail';
        const key = document.createElement('span');
        key.className = 'signature-label';
        key.textContent = label;
        const val = document.createElement('span');
        val.textContent = String(value);
        line.append(key, val);
        section.appendChild(line);
      };
      add(i18n.t('signatureSigner'), row.verification?.signerName || row.meta.signerName || undefined);
      add(i18n.t('signatureReason'), row.meta.reason ?? undefined);
      add(i18n.t('signatureTime'), row.meta.signingTime ?? undefined);
      add(i18n.t('signatureSubFilter'), row.meta.subFilter ?? row.meta.filter ?? undefined);
      add(i18n.t('signatureByteRange'), `[${row.meta.byteRange.join(' ')}]`);
      add(i18n.t('signatureGeneration'), row.meta.revisionIndex);
      if (row.verification) {
        const verdict = document.createElement('div');
        verdict.className = `signature-verdict ${row.verification.valid ? 'valid' : (row.verification.supported ? 'invalid' : 'unsupported')}`;
        verdict.textContent = row.verification.valid
          ? i18n.t('signatureValid')
          : row.verification.supported
            ? `${i18n.t('signatureInvalid')}: ${row.verification.message}`
            : `${i18n.t('signatureUnsupported')}: ${row.meta.subFilter ?? row.verification.message}`;
        section.appendChild(verdict);
        const coverage = document.createElement('div');
        coverage.className = 'signature-coverage';
        coverage.textContent = row.verification.wholeDocument ? i18n.t('signatureWhole') : i18n.t('signatureModified');
        section.appendChild(coverage);
        for (const cert of row.verification.certificates) {
          const certBox = document.createElement('div');
          certBox.className = 'signature-cert';
          addCert(certBox, i18n.t('signatureSigner'), cert.subject);
          addCert(certBox, i18n.t('signatureIssuer'), cert.issuer);
          addCert(certBox, i18n.t('signatureSerial'), cert.serial);
          addCert(certBox, i18n.t('signatureValidity'), `${cert.notBefore} → ${cert.notAfter}`);
          section.appendChild(certBox);
        }
      } else if (row.error) {
        const error = document.createElement('div');
        error.className = 'signature-verdict invalid';
        error.textContent = row.error;
        section.appendChild(error);
      }
      body.appendChild(section);
    }
    const note = document.createElement('p');
    note.className = 'signature-trust-note';
    note.textContent = i18n.t('signatureTrustNote');
    body.appendChild(note);
  };

  const footer = document.createElement('div');
  footer.className = 'modal-footer';
  const verify = document.createElement('button');
  verify.type = 'button';
  verify.className = 'btn signature-verify';
  verify.addEventListener('click', () => options.onVerify());
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'btn primary modal-confirm';
  close.textContent = i18n.t('close');
  footer.append(verify, close);
  box.append(title, body, footer);
  overlay.appendChild(box);
  const finish = (): void => {
    document.removeEventListener('keydown', onKey, true);
    overlay.remove();
  };
  const onKey = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') { event.preventDefault(); finish(); }
  };
  close.addEventListener('click', finish);
  overlay.addEventListener('click', (event) => { if (event.target === overlay) finish(); });
  document.addEventListener('keydown', onKey, true);
  document.body.appendChild(overlay);
  close.focus();
  const controller: SignaturesDialogController = {
    update(verifying) {
      renderRows();
      verify.textContent = verifying ? i18n.t('signatureVerifying') : i18n.t('signatureVerify');
      verify.disabled = verifying || options.rows.length === 0;
    },
    close: finish,
  };
  controller.update(options.verifying);
  return controller;
}

function addCert(parent: HTMLElement, label: string, value: string): void {
  if (!value) return;
  const line = document.createElement('div');
  line.className = 'signature-detail';
  const key = document.createElement('span');
  key.className = 'signature-label';
  key.textContent = label;
  const val = document.createElement('span');
  val.textContent = value;
  line.append(key, val);
  parent.appendChild(line);
}
