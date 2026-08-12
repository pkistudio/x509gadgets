import assert from 'node:assert/strict';
import test from 'node:test';
import { parseX509Object } from '../src/core.ts';
import { validateLocalDocuments } from '../src/validation.ts';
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
