import type { Certificate, CertificateRevocationList } from 'pkijs';
import type { DerEditorParsedDocument } from '@pkistudio/dereditor/core';
import type { X509Document } from './model';

export type X509DocumentInternal = {
  der: DerEditorParsedDocument;
  semantic: Certificate | CertificateRevocationList;
};

const internals = new WeakMap<X509Document, X509DocumentInternal>();

export function registerDocumentInternal(document: X509Document, internal: X509DocumentInternal): void {
  internals.set(document, internal);
}

export function requireDocumentInternal(document: X509Document): X509DocumentInternal {
  const internal = internals.get(document);
  if (!internal) throw new Error('The document was not created by X.509 Gadgets.');
  return internal;
}
