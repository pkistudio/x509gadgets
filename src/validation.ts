import { Certificate, CertificateRevocationList, type Extension } from 'pkijs';
import { requireDocumentInternal } from './internal';
import type { X509CertificateDocument, X509CrlDocument, X509Document } from './model';

export type LocalValidationStatus = 'ok' | 'error' | 'warning' | 'info' | 'unsupported';

export type LocalValidationResult = {
  id: string;
  documentId: string;
  relatedDocumentId?: string;
  check: string;
  status: LocalValidationStatus;
  summary: string;
};

export type ValidateLocalDocumentsOptions = {
  checkDate?: Date;
};

export type X509GadgetsValidationApi = {
  validateLocalDocuments: typeof validateLocalDocuments;
};

export const X509GadgetsValidation: X509GadgetsValidationApi = {
  validateLocalDocuments
};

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
  const certificateObject = requireDocumentInternal(document).semantic;
  const issuerObject = requireDocumentInternal(issuer).semantic;
  if (!(certificateObject instanceof Certificate) || !(issuerObject instanceof Certificate)) {
    return result(document.id, 'Certificate signature', 'unsupported', 'Certificate implementation is unavailable.');
  }
  try {
    const verified = await certificateObject.verify(issuerObject);
    return result(
      document.id,
      'Certificate signature',
      verified ? 'ok' : 'error',
      verified ? `Signature verified with ${issuer.sourceName}.` : `Signature did not verify with ${issuer.sourceName}.`,
      issuer.id
    );
  } catch (error) {
    return result(document.id, 'Certificate signature', 'unsupported', errorMessage(error), issuer.id);
  }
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
  const crlObject = requireDocumentInternal(document).semantic;
  const issuerObject = requireDocumentInternal(issuer).semantic;
  if (!(crlObject instanceof CertificateRevocationList) || !(issuerObject instanceof Certificate)) {
    return result(document.id, 'CRL signature', 'unsupported', 'CRL implementation is unavailable.');
  }
  try {
    const verified = await crlObject.verify({ issuerCertificate: issuerObject });
    return result(
      document.id,
      'CRL signature',
      verified ? 'ok' : 'error',
      verified ? `Signature verified with ${issuer.sourceName}.` : `Signature did not verify with ${issuer.sourceName}.`,
      issuer.id
    );
  } catch (error) {
    return result(document.id, 'CRL signature', 'unsupported', errorMessage(error), issuer.id);
  }
}

function result(
  documentId: string,
  check: string,
  status: LocalValidationStatus,
  summary: string,
  relatedDocumentId?: string
): LocalValidationResult {
  return {
    id: `validation-${globalThis.crypto?.randomUUID?.() ?? Math.random().toString(16).slice(2)}`,
    documentId,
    relatedDocumentId,
    check,
    status,
    summary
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
