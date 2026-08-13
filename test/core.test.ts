import assert from 'node:assert/strict';
import test from 'node:test';
import {
  parseX509Object,
  toPem,
  X509GadgetsCore
} from '../src/core.ts';
import { parseDerEditorInput } from '../src/dereditor-adapter.ts';
import type { X509TreeNode } from '../src/model.ts';
import {
  CA_CERTIFICATE_PEM,
  REVOKED_CERTIFICATE_PEM,
  TEST_CRL_PEM
} from './fixtures.ts';

test('parses a certificate as a first-class document', () => {
  const document = parseX509Object(REVOKED_CERTIFICATE_PEM, { sourceName: 'leaf.pem' });
  assert.equal(document.kind, 'certificate');
  assert.match(document.subject, /revoked\.example\.test/);
  assert.match(document.issuer, /X509 Gadgets Test CA/);
  assert.equal(document.serialNumber, '1000');
  assert.equal(document.version, 3);
  assert.ok(document.extensions.some((extension) => extension.oid === '2.5.29.31'));
  assert.ok(document.tree.bytes);
});

test('parses a CRL and its revoked entries', () => {
  const document = parseX509Object(TEST_CRL_PEM, { sourceName: 'test.crl.pem' });
  assert.equal(document.kind, 'crl');
  assert.match(document.issuer, /X509 Gadgets Test CA/);
  assert.equal(document.version, 2);
  assert.equal(document.revokedCertificates.length, 1);
  assert.equal(document.revokedCertificates[0]?.serialNumber, '1000');
  assert.ok(document.extensions.some((extension) => extension.oid === '2.5.29.20'));
  assert.match(document.pem, /BEGIN X509 CRL/);
});

test('round-trips DER bytes through the shared input layer', () => {
  const certificate = parseX509Object(CA_CERTIFICATE_PEM);
  const fromDer = parseX509Object(certificate.bytes, { kind: 'certificate' });
  assert.ok(certificate.kind === 'certificate');
  assert.ok(fromDer.kind === 'certificate');
  assert.equal(fromDer.subject, certificate.subject);
  assert.equal(toPem(fromDer.bytes, 'certificate'), fromDer.pem);
});

test('rejects non-X.509 ASN.1 and malformed input', () => {
  assert.throws(() => parseX509Object('3003020101'), /Certificate|CertificateList|distinguish/);
  assert.throws(() => parseX509Object('not a certificate'), /input|character|parse|PEM|HEX/i);
});

test('exposes independent package and imported DerEditor versions', () => {
  assert.equal(X509GadgetsCore.version, '0.1.0');
  assert.match(X509GadgetsCore.derEditorVersion, /^0\.1\./);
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
