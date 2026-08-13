import assert from 'node:assert/strict';
import test from 'node:test';
import { Certificate } from 'pkijs';
import { parseX509Object } from '../src/core.ts';
import { requireDocumentInternal } from '../src/internal.ts';
import {
  findCertificateRevocation,
  validateLocalDocuments,
  verifyDocumentSignature,
  X509GadgetsValidation
} from '../src/validation.ts';
import {
  CA_CERTIFICATE_PEM,
  REVOKED_CERTIFICATE_PEM,
  TEST_CRL_PEM
} from './fixtures.ts';

test('verifies locally loaded certificate and CRL relationships without retrieval', async () => {
  const ca = parseX509Object(CA_CERTIFICATE_PEM, { sourceName: 'ca.pem' });
  const leaf = parseX509Object(REVOKED_CERTIFICATE_PEM, { sourceName: 'leaf.pem' });
  const crl = parseX509Object(TEST_CRL_PEM, { sourceName: 'test.crl.pem' });
  const results = await validateLocalDocuments([ca, leaf, crl], {
    checkDate: new Date('2026-08-20T00:00:00Z')
  });

  assert.ok(results.some((entry) => entry.documentId === leaf.id && entry.check === 'Certificate signature' && entry.status === 'ok'));
  assert.ok(results.some((entry) => entry.documentId === crl.id && entry.check === 'CRL signature' && entry.status === 'ok'));
  assert.ok(results.some((entry) => entry.documentId === leaf.id && entry.check === 'CRL lookup' && entry.status === 'error'));
  assert.ok(results.every((entry) => !/fetch|download|remote/i.test(entry.check)));
});

test('reports missing local issuers as information, not a network plan', async () => {
  const leaf = parseX509Object(REVOKED_CERTIFICATE_PEM, { sourceName: 'leaf.pem' });
  const results = await validateLocalDocuments([leaf], {
    checkDate: new Date('2026-08-20T00:00:00Z')
  });
  assert.ok(results.some((entry) => entry.check === 'Certificate signature' && entry.status === 'info'));
  assert.ok(results.some((entry) => entry.check === 'CRL lookup' && entry.status === 'info'));
});

test('verifies a certificate or CRL signature with an explicitly supplied issuer certificate', async () => {
  const ca = parseX509Object(CA_CERTIFICATE_PEM, { sourceName: 'explicit-ca.pem' });
  const leaf = parseX509Object(REVOKED_CERTIFICATE_PEM, { sourceName: 'leaf.pem' });
  const crl = parseX509Object(TEST_CRL_PEM, { sourceName: 'test.crl.pem' });
  assert.equal(ca.kind, 'certificate');

  const certificateResult = await verifyDocumentSignature(leaf, ca);
  assert.equal(certificateResult.check, 'Certificate signature');
  assert.equal(certificateResult.status, 'ok');
  assert.equal(certificateResult.relatedDocumentId, ca.id);

  const crlResult = await verifyDocumentSignature(crl, ca);
  assert.equal(crlResult.check, 'CRL signature');
  assert.equal(crlResult.status, 'ok');
  assert.equal(crlResult.relatedDocumentId, ca.id);
  assert.equal(X509GadgetsValidation.verifyDocumentSignature, verifyDocumentSignature);
});

test('finds a certificate serial in a CRL with revocation date and entry-extension details', () => {
  const certificate = parseX509Object(REVOKED_CERTIFICATE_PEM, { sourceName: 'revoked.pem' });
  const crl = parseX509Object(TEST_CRL_PEM, { sourceName: 'test.crl.pem' });
  assert.equal(certificate.kind, 'certificate');
  assert.equal(crl.kind, 'crl');

  const found = findCertificateRevocation(crl, certificate);
  assert.equal(found.status, 'error');
  assert.equal(found.documentId, crl.id);
  assert.equal(found.relatedDocumentId, certificate.id);
  assert.match(found.summary, /Serial 1000.*revoked at 2026-08-12T22:40:43\.000Z/);
  assert.deepEqual(found.details?.slice(0, 7).map((detail) => detail.label), [
    'Serial Number',
    'Revoked',
    'Revocation Date',
    'CRL Entry Extension 1 OID',
    'CRL Entry Extension 1 Name',
    'CRL Entry Extension 1 Critical',
    'CRL Entry Extension 1 Value'
  ]);
  assert.equal(found.details?.find((detail) => detail.label.endsWith('OID'))?.value, '2.5.29.21');
  assert.equal(found.details?.find((detail) => detail.label.endsWith('Name'))?.value, 'cRLReason');
  assert.equal(X509GadgetsValidation.findCertificateRevocation, findCertificateRevocation);
});

test('reports a certificate serial that is absent from a CRL', () => {
  const certificate = parseX509Object(CA_CERTIFICATE_PEM, { sourceName: 'not-revoked.pem' });
  const crl = parseX509Object(TEST_CRL_PEM, { sourceName: 'test.crl.pem' });
  assert.equal(certificate.kind, 'certificate');
  assert.equal(crl.kind, 'crl');
  const notFound = findCertificateRevocation(crl, certificate);
  assert.equal(notFound.status, 'ok');
  assert.match(notFound.summary, /is not present/);
  assert.deepEqual(notFound.details?.map((detail) => detail.label), ['Serial Number', 'Revoked']);
});

test('reports a matching serial as revoked and annotates differing certificate and CRL issuers', () => {
  const original = parseX509Object(REVOKED_CERTIFICATE_PEM);
  const certificateObject = requireDocumentInternal(original).semantic;
  assert.ok(certificateObject instanceof Certificate);
  certificateObject.issuer = certificateObject.subject;
  const certificate = parseX509Object(
    new Uint8Array(certificateObject.toSchema(true).toBER(false)),
    { kind: 'certificate', sourceName: 'different-issuer.pem' }
  );
  const crl = parseX509Object(TEST_CRL_PEM, { sourceName: 'test.crl.pem' });
  assert.equal(certificate.kind, 'certificate');
  assert.equal(crl.kind, 'crl');

  const result = findCertificateRevocation(crl, certificate);
  assert.equal(result.status, 'error');
  assert.match(result.summary, /certificate issuer does not match CRL issuer/);
  assert.equal(
    result.details?.find((detail) => detail.label === 'Revoked')?.value,
    'Yes (Certificate issuer does not match CRL issuer)'
  );
  assert.equal(
    result.details?.find((detail) => detail.label === 'Revocation Date')?.value,
    '2026-08-12T22:40:43.000Z'
  );
  assert.equal(result.details?.find((detail) => detail.label.endsWith('OID'))?.value, '2.5.29.21');
});
