/**
 * Detached PDF/CMS signature verification.
 *
 * Trust policy: this module verifies the cryptographic signature over the
 * supplied ByteRange. It does not build a trusted root chain or check revocation.
 * A self-signed certificate can therefore be cryptographically valid without
 * being trusted by the user.
 */
import * as asn1js from 'asn1js';
import * as pkijs from 'pkijs';

export interface SignatureMetadata {
  id: string;
  fieldName?: string | null;
  signerName?: string | null;
  reason?: string | null;
  location?: string | null;
  contactInfo?: string | null;
  signingTime?: string | null;
  filter?: string | null;
  subFilter?: string | null;
  byteRange: number[];
  coversWholeDocument?: boolean;
  modificationsAfterSignature?: number | undefined;
  revisionIndex?: number | undefined;
}

export interface CertificateInfo {
  subject: string;
  issuer: string;
  serial: string;
  notBefore: string;
  notAfter: string;
}

export interface SignatureVerification {
  valid: boolean;
  /** False when format, algorithm or certificate availability prevents a conclusive cryptographic verdict. */
  supported: boolean;
  message: string;
  wholeDocument: boolean;
  certificates: CertificateInfo[];
  signerName: string;
  commonName?: string;
}

export async function verifySignature(
  meta: SignatureMetadata,
  signedParts: readonly Uint8Array[],
  pkcs7: Uint8Array,
  fileLength: number,
): Promise<SignatureVerification> {
  const wholeDocument = meta.byteRange.length === 4
    && meta.byteRange[2]! + meta.byteRange[3]! === fileLength
    && meta.coversWholeDocument !== false;
  const certificates: CertificateInfo[] = [];
  const subFilter = meta.subFilter?.toLowerCase() ?? '';
  if (subFilter && subFilter !== 'adbe.pkcs7.detached') {
    return {
      valid: false,
      supported: false,
      message: `Unsupported SubFilter: ${meta.subFilter}`,
      wholeDocument,
      certificates,
      signerName: meta.signerName ?? '',
    };
  }
  try {
    const cms = pkijs.ContentInfo.fromBER(toArrayBuffer(pkcs7));
    if (cms.contentType !== pkijs.ContentInfo.SIGNED_DATA) throw new Error('CMS content is not SignedData');
    const signedData = new pkijs.SignedData({ schema: cms.content });
    if (signedData.signerInfos.length !== 1 || signedData.encapContentInfo.eContent) {
      return {
        valid: false,
        supported: false,
        message: signedData.signerInfos.length !== 1
          ? 'Exactly one SignerInfo is supported for a PDF signature field'
          : 'Embedded CMS content is not a detached PDF signature',
        wholeDocument,
        certificates,
        signerName: meta.signerName ?? '',
      };
    }
    for (const item of signedData.certificates ?? []) {
      if (!(item instanceof pkijs.Certificate)) continue;
      certificates.push({
        subject: formatName(item.subject),
        issuer: formatName(item.issuer),
        serial: formatSerial(item.serialNumber),
        notBefore: item.notBefore.value.toISOString(),
        notAfter: item.notAfter.value.toISOString(),
      });
    }
    const data = concat(signedParts);
    const result = await signedData.verify({
      signer: 0,
      data: toArrayBuffer(data),
      checkChain: false,
      extendedMode: true,
    });
    const signerCertificate = result.signerCertificate;
    const commonName = signerCertificate ? commonNameOf(signerCertificate.subject) : '';
    return {
      valid: result.signatureVerified === true,
      supported: true,
      message: result.message || (result.signatureVerified ? 'valid' : 'invalid'),
      wholeDocument,
      certificates,
      signerName: meta.signerName || commonName,
      commonName,
    };
  } catch (error) {
    const message = String((error as Error)?.message ?? error);
    const maybeVerificationError = error as { signatureVerified?: unknown } | null;
    const digestMismatch = message.includes("Message digest doesn't match");
    return {
      valid: false,
      // A digest mismatch or a returned false signature value is conclusive.
      // Missing certificates, unknown algorithms and malformed/unsupported CMS
      // structures are not proof of document tampering.
      supported: digestMismatch || maybeVerificationError?.signatureVerified === false,
      message,
      wholeDocument,
      certificates,
      signerName: meta.signerName ?? '',
      commonName: certificates[0] ? commonNameFromDn(certificates[0].subject) : '',
    };
  }
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

function concat(parts: readonly Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) { out.set(part, offset); offset += part.length; }
  return out;
}

function formatName(name: pkijs.RelativeDistinguishedNames): string {
  const values: string[] = [];
  for (const block of name.typesAndValues) {
    const value = block.value;
    if (value instanceof asn1js.Utf8String || value instanceof asn1js.PrintableString || value instanceof asn1js.BmpString) {
      values.push(`${block.type}=${value.getValue()}`);
    }
  }
  return values.join(', ');
}

function commonNameOf(name: pkijs.RelativeDistinguishedNames): string {
  for (const block of name.typesAndValues) {
    if (block.type !== '2.5.4.3') continue;
    const value = block.value;
    if (value instanceof asn1js.Utf8String || value instanceof asn1js.PrintableString || value instanceof asn1js.BmpString) {
      return value.getValue();
    }
  }
  return '';
}

function commonNameFromDn(dn: string): string {
  return dn.split(',').map((part) => part.trim()).find((part) => part.startsWith('2.5.4.3='))?.split('=').slice(1).join('=') ?? '';
}

function formatSerial(serial: asn1js.Integer): string {
  return serial.toBigInt().toString(16).toUpperCase();
}
