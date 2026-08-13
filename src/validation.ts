import { Certificate, CertificateRevocationList, type Extension } from 'pkijs';
import { requireDocumentInternal } from './internal';
import type { X509CertificateDocument, X509CrlDocument, X509Detail, X509Document } from './model';

export type LocalValidationStatus = 'ok' | 'error' | 'warning' | 'info' | 'unsupported';

export type LocalValidationResult = {
  id: string;
  documentId: string;
  relatedDocumentId?: string;
  check: string;
  status: LocalValidationStatus;
  summary: string;
  details?: X509Detail[];
};

export type ValidateLocalDocumentsOptions = {
  checkDate?: Date;
};

export type X509GadgetsValidationApi = {
  validateLocalDocuments: typeof validateLocalDocuments;
  verifyDocumentSignature: typeof verifyDocumentSignature;
  findCertificateRevocation: typeof findCertificateRevocation;
};

export const X509GadgetsValidation: X509GadgetsValidationApi = {
  validateLocalDocuments,
  verifyDocumentSignature,
  findCertificateRevocation
};

export function findCertificateRevocation(
  crl: X509CrlDocument,
  certificate: X509CertificateDocument
): LocalValidationResult {
  const issuerMatches = certificateIssuerMatchesCrl(certificate, crl);
  const entry = crl.revokedCertificates.find((candidate) => candidate.serialNumber === certificate.serialNumber);
  const details: X509Detail[] = [
    { label: 'Serial Number', value: certificate.serialNumber },
    {
      label: 'Revoked',
      value: entry
        ? issuerMatches
          ? 'Yes'
          : 'Yes (Certificate issuer does not match CRL issuer)'
        : issuerMatches
          ? 'No'
          : 'No (Certificate issuer does not match CRL issuer)'
    }
  ];
  if (entry) {
    details.push({ label: 'Revocation Date', value: entry.revocationDate.toISOString() });
    for (const [index, extension] of entry.extensions.entries()) {
      const prefix = `CRL Entry Extension ${index + 1}`;
      details.push(
        { label: `${prefix} OID`, value: extension.oid },
        { label: `${prefix} Name`, value: extension.name },
        { label: `${prefix} Critical`, value: extension.critical ? 'Yes' : 'No' },
        { label: `${prefix} Value`, value: extension.value }
      );
    }
  }
  return result(
    crl.id,
    'CRL serial lookup',
    entry ? 'error' : 'ok',
    entry
      ? `Serial ${certificate.serialNumber} is present in ${crl.sourceName}; revoked at ${entry.revocationDate.toISOString()}${issuerMatches ? '.' : '; certificate issuer does not match CRL issuer.'}`
      : !issuerMatches
        ? `Serial ${certificate.serialNumber} is not present in ${crl.sourceName}; certificate issuer does not match CRL issuer.`
      : `Serial ${certificate.serialNumber} is not present in ${crl.sourceName}.`,
    certificate.id,
    details
  );
}

function certificateIssuerMatchesCrl(
  certificate: X509CertificateDocument,
  crl: X509CrlDocument
): boolean {
  const certificateObject = requireDocumentInternal(certificate).semantic;
  const crlObject = requireDocumentInternal(crl).semantic;
  return certificateObject instanceof Certificate
    && crlObject instanceof CertificateRevocationList
    && certificateObject.issuer.isEqual(crlObject.issuer);
}

export async function verifyDocumentSignature(
  document: X509Document,
  issuerCertificate: X509CertificateDocument
): Promise<LocalValidationResult> {
  const documentObject = requireDocumentInternal(document).semantic;
  const issuerObject = requireDocumentInternal(issuerCertificate).semantic;
  if (!(issuerObject instanceof Certificate)) {
    return result(
      document.id,
      document.kind === 'certificate' ? 'Certificate signature' : 'CRL signature',
      'unsupported',
      'Issuer certificate implementation is unavailable.',
      issuerCertificate.id
    );
  }
  if (document.kind === 'certificate') {
    if (!(documentObject instanceof Certificate)) {
      return result(document.id, 'Certificate signature', 'unsupported', 'Certificate implementation is unavailable.', issuerCertificate.id);
    }
    try {
      const verified = await documentObject.verify(issuerObject);
      return signatureResult(document, issuerCertificate, verified);
    } catch (error) {
      return result(document.id, 'Certificate signature', 'unsupported', errorMessage(error), issuerCertificate.id);
    }
  }
  if (!(documentObject instanceof CertificateRevocationList)) {
    return result(document.id, 'CRL signature', 'unsupported', 'CRL implementation is unavailable.', issuerCertificate.id);
  }
  try {
    const verified = await documentObject.verify({ issuerCertificate: issuerObject });
    return signatureResult(document, issuerCertificate, verified);
  } catch (error) {
    return result(document.id, 'CRL signature', 'unsupported', errorMessage(error), issuerCertificate.id);
  }
}

export async function validateLocalDocuments(
  documents: readonly X509Document[],
  options: ValidateLocalDocumentsOptions = {}
): Promise<LocalValidationResult[]> {
  const checkDate = options.checkDate ?? new Date();
  const certificates = documents.filter((document): document is X509CertificateDocument => document.kind === 'certificate');
  const crls = documents.filter((document): document is X509CrlDocument => document.kind === 'crl');
  const results: LocalValidationResult[] = [];

  for (const certificate of certificates) {
    results.push(validateCertificateDates(certificate, checkDate));
    results.push(await validateCertificateSignature(certificate, certificates));
  }

  for (const crl of crls) {
    results.push(...validateCrlDates(crl, checkDate));
    results.push(await validateCrlSignature(crl, certificates));
  }

  for (const certificate of certificates) {
    const matchingCrls = crls.filter((crl) => crl.issuer.value === certificate.issuer.value);
    if (matchingCrls.length === 0) {
      results.push(result(certificate.id, 'CRL lookup', 'info', 'No locally loaded CRL matches this certificate issuer.'));
      continue;
    }
    for (const crl of matchingCrls) {
      const semanticCertificate = requireDocumentInternal(certificate).semantic;
      const semanticCrl = requireDocumentInternal(crl).semantic;
      if (!(semanticCertificate instanceof Certificate) || !(semanticCrl instanceof CertificateRevocationList)) continue;
      const revoked = semanticCrl.isCertificateRevoked(semanticCertificate);
      results.push(result(
        certificate.id,
        'CRL lookup',
        revoked ? 'error' : 'ok',
        revoked
          ? `Serial ${certificate.serialNumber} is present in ${crl.sourceName}.`
          : `Serial ${certificate.serialNumber} is not present in ${crl.sourceName}.`,
        crl.id
      ));
    }
  }

  return results;
}

function validateCertificateDates(document: X509CertificateDocument, checkDate: Date): LocalValidationResult {
  if (checkDate < document.notBefore) {
    return result(document.id, 'Certificate validity', 'warning', `Not valid before ${document.notBefore.toISOString()}.`);
  }
  if (checkDate > document.notAfter) {
    return result(document.id, 'Certificate validity', 'error', `Expired at ${document.notAfter.toISOString()}.`);
  }
  return result(document.id, 'Certificate validity', 'ok', `Valid at ${checkDate.toISOString()}.`);
}

async function validateCertificateSignature(
  document: X509CertificateDocument,
  certificates: readonly X509CertificateDocument[]
): Promise<LocalValidationResult> {
  const issuer = findIssuerCertificate(document, certificates);
  if (!issuer) return result(document.id, 'Certificate signature', 'info', 'No locally loaded issuer certificate is available.');
  return verifyDocumentSignature(document, issuer);
}

function validateCrlDates(document: X509CrlDocument, checkDate: Date): LocalValidationResult[] {
  const results = [
    checkDate < document.thisUpdate
      ? result(document.id, 'CRL activation', 'warning', `CRL is not current before ${document.thisUpdate.toISOString()}.`)
      : result(document.id, 'CRL activation', 'ok', `CRL was issued at ${document.thisUpdate.toISOString()}.`)
  ];
  results.push(document.nextUpdate
    ? checkDate > document.nextUpdate
      ? result(document.id, 'CRL freshness', 'error', `CRL expired at ${document.nextUpdate.toISOString()}.`)
      : result(document.id, 'CRL freshness', 'ok', `CRL is current until ${document.nextUpdate.toISOString()}.`)
    : result(document.id, 'CRL freshness', 'warning', 'CRL has no nextUpdate value.'));
  return results;
}

async function validateCrlSignature(
  document: X509CrlDocument,
  certificates: readonly X509CertificateDocument[]
): Promise<LocalValidationResult> {
  const issuer = findIssuerCertificate(document, certificates);
  if (!issuer) return result(document.id, 'CRL signature', 'info', 'No locally loaded CRL issuer certificate is available.');
  return verifyDocumentSignature(document, issuer);
}

function signatureResult(
  document: X509CertificateDocument | X509CrlDocument,
  issuer: X509CertificateDocument,
  verified: boolean
): LocalValidationResult {
  return result(
    document.id,
    document.kind === 'certificate' ? 'Certificate signature' : 'CRL signature',
    verified ? 'ok' : 'error',
    verified ? `Signature verified with ${issuer.sourceName}.` : `Signature did not verify with ${issuer.sourceName}.`,
    issuer.id
  );
}

function result(
  documentId: string,
  check: string,
  status: LocalValidationStatus,
  summary: string,
  relatedDocumentId?: string,
  details?: X509Detail[]
): LocalValidationResult {
  return {
    id: `validation-${globalThis.crypto?.randomUUID?.() ?? Math.random().toString(16).slice(2)}`,
    documentId,
    relatedDocumentId,
    check,
    status,
    summary,
    details
  };
}

function findIssuerCertificate(
  document: X509CertificateDocument | X509CrlDocument,
  certificates: readonly X509CertificateDocument[]
): X509CertificateDocument | undefined {
  const semantic = requireDocumentInternal(document).semantic;
  const issuerName = semantic instanceof Certificate ? semantic.issuer : semantic.issuer;
  const authorityKeyIdentifier = getAuthorityKeyIdentifier(
    semantic instanceof Certificate
      ? semantic.extensions ?? []
      : semantic.crlExtensions?.extensions ?? []
  );
  const nameMatches = certificates.filter((candidate) => {
    const candidateSemantic = requireDocumentInternal(candidate).semantic;
    return candidateSemantic instanceof Certificate && candidateSemantic.subject.isEqual(issuerName);
  });
  if (!authorityKeyIdentifier) return nameMatches[0];
  return nameMatches.find((candidate) => {
    const candidateSemantic = requireDocumentInternal(candidate).semantic;
    return candidateSemantic instanceof Certificate
      && bytesEqual(authorityKeyIdentifier, getSubjectKeyIdentifier(candidateSemantic.extensions ?? []));
  }) ?? nameMatches[0];
}

function getAuthorityKeyIdentifier(extensions: Extension[]): Uint8Array | undefined {
  const parsedValue = extensions.find((extension) => extension.extnID === '2.5.29.35')?.parsedValue as {
    keyIdentifier?: { valueBlock?: { valueHexView?: ArrayBufferView } };
  } | undefined;
  return viewBytes(parsedValue?.keyIdentifier?.valueBlock?.valueHexView);
}

function getSubjectKeyIdentifier(extensions: Extension[]): Uint8Array | undefined {
  const parsedValue = extensions.find((extension) => extension.extnID === '2.5.29.14')?.parsedValue as {
    valueBlock?: { valueHexView?: ArrayBufferView };
  } | undefined;
  return viewBytes(parsedValue?.valueBlock?.valueHexView);
}

function viewBytes(view: ArrayBufferView | undefined): Uint8Array | undefined {
  return view ? new Uint8Array(view.buffer, view.byteOffset, view.byteLength) : undefined;
}

function bytesEqual(left: Uint8Array | undefined, right: Uint8Array | undefined): boolean {
  if (!left || !right || left.byteLength !== right.byteLength) return false;
  return left.every((value, index) => value === right[index]);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export type { X509Document } from './model';
