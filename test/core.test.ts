import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Integer } from 'asn1js';
import { Certificate, CertificateRevocationList, RevokedCertificate } from 'pkijs';
import {
  parseX509Object,
  toPem,
  toAbstractText,
  X509GadgetsCore
} from '../src/core.ts';
import { parseDerEditorInput } from '../src/dereditor-adapter.ts';
import { requireDocumentInternal } from '../src/internal.ts';
import type { X509TreeNode } from '../src/model.ts';
import {
  CA_CERTIFICATE_PEM,
  CRL_WITHOUT_NEXT_UPDATE_PEM,
  ABSTRACT_SUBJECT_CERTIFICATE_PEM,
  REVOKED_CERTIFICATE_PEM,
  TEST_CRL_PEM
} from './fixtures.ts';

test('parses a certificate as a first-class document', () => {
  const document = parseX509Object(REVOKED_CERTIFICATE_PEM, { sourceName: 'leaf.pem' });
  assert.equal(document.kind, 'certificate');
  assert.match(document.subject.value, /revoked\.example\.test/);
  assert.equal(document.subject.rdns, 'CN');
  assert.equal(document.subject.encodings, 'utf8string');
  assert.match(document.issuer.value, /X509 Gadgets Test CA/);
  assert.equal(document.serialNumber, '1000');
  assert.equal(document.version, 3);
  assert.equal(document.validdays, 365);
  assert.ok(document.extensions.some((extension) => extension.oid === '2.5.29.31'));
  assert.ok(document.tree.bytes);
});

test('shows certificate fields in encoded order with English labels', () => {
  const document = parseX509Object(REVOKED_CERTIFICATE_PEM, { sourceName: 'leaf.pem' });
  assert.equal(document.kind, 'certificate');
  assert.deepEqual(document.tree.children.map((node) => node.label), [
    'Version',
    'Serial Number',
    'Signature Algorithm (TBS)',
    'Issuer',
    'Not Before',
    'Not After',
    'Subject',
    'Subject Public Key Info',
    `Extensions (${document.extensions.length})`,
    'Signature Algorithm',
    'Signature Data'
  ]);
  const extensionSection = document.tree.children[8];
  assert.deepEqual(
    extensionSection?.children.map((node) => node.label),
    document.extensions.map((extension) => extension.name)
  );
  const parsedCertificate = parseDerEditorInput(document.bytes);
  const encodedExtensions = parsedCertificate.nodes[0]?.children[0]?.children
    .find((node) => node.tagClass === 2 && node.tagNumber === 3);
  assert.ok(encodedExtensions);
  assert.deepEqual(
    extensionSection?.bytes,
    document.bytes.slice(encodedExtensions.start, encodedExtensions.end)
  );
});

test('parses a CRL and its revoked entries', () => {
  const document = parseX509Object(TEST_CRL_PEM, { sourceName: 'test.crl.pem' });
  assert.equal(document.kind, 'crl');
  assert.match(document.issuer.value, /X509 Gadgets Test CA/);
  assert.equal(document.issuer.rdns, 'CN');
  assert.equal(document.issuer.encodings, 'utf8string');
  assert.equal(document.version, 2);
  assert.equal(document.validdays, 30);
  assert.equal(document.revokedCertificates.length, 1);
  assert.equal(document.revokedCertificates[0]?.serialNumber, '1000');
  assert.ok(document.extensions.some((extension) => extension.oid === '2.5.29.20'));
  assert.match(document.pem, /BEGIN X509 CRL/);
});

test('shows CRL fields in the requested order and exposes revoked-entry ASN.1 and details', () => {
  const document = parseX509Object(TEST_CRL_PEM, { sourceName: 'test.crl.pem' });
  assert.equal(document.kind, 'crl');
  assert.deepEqual(document.tree.children.map((node) => node.label), [
    'Version',
    'Signature Algorithm (TBS)',
    'Issuer',
    'This Update',
    'Next Update',
    'Revoked Certificates',
    `Extensions (${document.extensions.length})`,
    'Signature Algorithm',
    'Signature Data'
  ]);
  const revokedSection = document.tree.children[5];
  assert.equal(revokedSection?.value, '1');
  assert.deepEqual(revokedSection?.children, []);
  assert.match(revokedSection?.details?.[0]?.value ?? '', /Serial Number: 1000/);
  assert.match(revokedSection?.details?.[0]?.value ?? '', /Revocation Date: 2026-08-12/);
  assert.match(revokedSection?.details?.[0]?.value ?? '', /Extension 1 OID: 2\.5\.29\.21/);
  const encodedRevokedCertificates = parseDerEditorInput(document.bytes).nodes[0]?.children[0]?.children[5];
  assert.ok(encodedRevokedCertificates);
  assert.deepEqual(
    revokedSection?.bytes,
    document.bytes.slice(encodedRevokedCertificates.start, encodedRevokedCertificates.end)
  );
  const extensionSection = document.tree.children[6];
  assert.deepEqual(
    extensionSection?.children.map((node) => node.label),
    document.extensions.map((extension) => extension.name)
  );
});

test('omits absent nextUpdate and still shows an empty revoked-certificates section', () => {
  const withoutNextUpdate = parseX509Object(CRL_WITHOUT_NEXT_UPDATE_PEM);
  assert.equal(withoutNextUpdate.kind, 'crl');
  assert.ok(!withoutNextUpdate.tree.children.some((node) => node.label === 'Next Update'));

  const original = parseX509Object(TEST_CRL_PEM);
  const crl = requireDocumentInternal(original).semantic;
  assert.ok(crl instanceof CertificateRevocationList);
  crl.revokedCertificates = [];
  const empty = parseX509Object(new Uint8Array(crl.toSchema(true).toBER(false)), { kind: 'crl' });
  assert.equal(empty.kind, 'crl');
  const revokedSection = empty.tree.children.find((node) => node.label === 'Revoked Certificates');
  assert.ok(revokedSection);
  assert.equal(revokedSection.value, '0');
  assert.deepEqual(revokedSection.children, []);
  assert.deepEqual(revokedSection.details, []);
  assert.doesNotThrow(() => parseDerEditorInput(revokedSection.bytes as Uint8Array));
});

test('round-trips DER bytes through the shared input layer', () => {
  const certificate = parseX509Object(CA_CERTIFICATE_PEM);
  const fromDer = parseX509Object(certificate.bytes, { kind: 'certificate' });
  assert.ok(certificate.kind === 'certificate');
  assert.ok(fromDer.kind === 'certificate');
  assert.deepEqual(fromDer.subject, certificate.subject);
  assert.equal(toPem(fromDer.bytes, 'certificate'), fromDer.pem);
});

test('exposes RDN grouping and ASN.1 string encodings as abstraction values', () => {
  const document = parseX509Object(ABSTRACT_SUBJECT_CERTIFICATE_PEM);
  assert.equal(document.kind, 'certificate');
  assert.equal(document.subject.rdns, 'C,O,OU+OU,CN');
  assert.equal(document.subject.encodings, 'printablestring,utf8string,ia5string+ia5string,utf8string');
});

test('uses zero valid days when a CRL has no nextUpdate', () => {
  const document = parseX509Object(CRL_WITHOUT_NEXT_UPDATE_PEM);
  assert.equal(document.kind, 'crl');
  assert.equal(document.nextUpdate, undefined);
  assert.equal(document.validdays, 0);
});

test('rounds valid days down to a whole number', () => {
  const original = parseX509Object(REVOKED_CERTIFICATE_PEM);
  const certificate = requireDocumentInternal(original).semantic;
  assert.ok(certificate instanceof Certificate);
  certificate.notAfter.value = new Date(certificate.notBefore.value.getTime() + (365.75 * 86_400_000));
  const document = parseX509Object(new Uint8Array(certificate.toSchema(true).toBER(false)), { kind: 'certificate' });
  assert.equal(document.validdays, 365);
});

test('exports a deterministic certificate abstraction without certificate values', () => {
  const document = parseX509Object(ABSTRACT_SUBJECT_CERTIFICATE_PEM);
  const text = toAbstractText(document);
  const abstraction = JSON.parse(text) as Record<string, unknown>;
  assert.deepEqual(Object.keys(abstraction), [
    'signatureAlgorithm',
    'tbsSignatureAlgorithm',
    'version',
    'serialnumber',
    'issuer',
    'validdays',
    'subject',
    'subjectPublicKeyInfo',
    'extensions'
  ]);
  assert.deepEqual(abstraction.signatureAlgorithm, {
    oid: '1.2.840.113549.1.1.11',
    parameters: '0500'
  });
  assert.deepEqual(abstraction.tbsSignatureAlgorithm, abstraction.signatureAlgorithm);
  assert.equal(abstraction.version, 3);
  assert.equal(abstraction.serialnumber, 'serialnumber');
  assert.equal(abstraction.issuer, 'issuer');
  assert.equal(abstraction.validdays, 365);
  assert.deepEqual(abstraction.subject, {
    rdns: 'C,O,OU+OU,CN',
    encodings: 'printablestring,utf8string,ia5string+ia5string,utf8string'
  });
  assert.deepEqual(abstraction.subjectPublicKeyInfo, {
    oid: '1.2.840.113549.1.1.1',
    parameters: '0500'
  });
  assert.deepEqual(abstraction.extensions, [
    { oid: '2.5.29.14', critical: false },
    { oid: '2.5.29.15', critical: true },
    { oid: '2.5.29.19', critical: true },
    { oid: '2.5.29.31', critical: false },
    { oid: '2.5.29.35', critical: false }
  ]);
  assert.doesNotMatch(text, /policy\.example|Policy Org|Unit A|example\.invalid/);
});

test('exports a deterministic CRL abstraction with sorted revoked-certificate objects', () => {
  const original = parseX509Object(TEST_CRL_PEM);
  const crl = requireDocumentInternal(original).semantic;
  assert.ok(crl instanceof CertificateRevocationList);
  const originalEntry = crl.revokedCertificates?.[0];
  assert.ok(originalEntry);
  const addedEntry = new RevokedCertificate({ schema: originalEntry.toSchema() });
  addedEntry.userCertificate = new Integer({ value: 15 });
  addedEntry.crlEntryExtensions = undefined;
  crl.revokedCertificates = [...(crl.revokedCertificates ?? []), addedEntry];
  const document = parseX509Object(new Uint8Array(crl.toSchema(true).toBER(false)), { kind: 'crl' });
  const abstraction = JSON.parse(toAbstractText(document)) as Record<string, unknown>;
  assert.deepEqual(Object.keys(abstraction), [
    'signatureAlgorithm',
    'tbsSignatureAlgorithm',
    'version',
    'issuer',
    'validdays',
    'extensions',
    'revokecertificates'
  ]);
  assert.deepEqual(abstraction.extensions, [
    { oid: '2.5.29.20', critical: false },
    { oid: '2.5.29.35', critical: false }
  ]);
  assert.deepEqual(abstraction.revokecertificates, [
    { serialnumber: '0F' },
    { serialnumber: '1000', extensions: ['2.5.29.21'] }
  ]);
});

test('rejects non-X.509 ASN.1 and malformed input', () => {
  assert.throws(() => parseX509Object('3003020101'), /Certificate|CertificateList|distinguish/);
  assert.throws(() => parseX509Object('not a certificate'), /input|character|parse|PEM|HEX/i);
});

test('exposes independent package and imported DerEditor versions', () => {
  const packageJson = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string };
  assert.equal(X509GadgetsCore.version, packageJson.version);
  assert.match(X509GadgetsCore.derEditorVersion, /^0\.1\./);
  assert.equal(X509GadgetsCore.toAbstractText, toAbstractText);
  assert.equal('toPolicyText' in X509GadgetsCore, false);
});

test('provides valid ASN.1 bytes for every certificate and CRL tree item', () => {
  for (const document of [
    parseX509Object(REVOKED_CERTIFICATE_PEM),
    parseX509Object(TEST_CRL_PEM)
  ]) {
    for (const node of flattenTree(document.tree)) {
      assert.ok(node.bytes?.byteLength, `${document.kind} node ${node.label} has no ASN.1 bytes`);
      assert.doesNotThrow(() => parseDerEditorInput(node.bytes as Uint8Array));
    }
  }
});

function flattenTree(node: X509TreeNode): X509TreeNode[] {
  return [node, ...node.children.flatMap(flattenTree)];
}
