import { expect, test, type Page } from '@playwright/test';
import {
  CA_CERTIFICATE_PEM,
  REVOKED_CERTIFICATE_PEM,
  TEST_CRL_PEM
} from '../test/fixtures';

const pageErrors = new WeakMap<Page, string[]>();

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  pageErrors.set(page, errors);
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
});

test.afterEach(async ({ page }) => {
  expect(pageErrors.get(page)).toEqual([]);
});

test('loads certificates and a CRL without external document requests', async ({ page }) => {
  const externalRequests: string[] = [];
  page.on('request', (request) => {
    if (!request.url().startsWith('http://127.0.0.1:4173/')) externalRequests.push(request.url());
  });

  await openApp(page);
  await loadFixtureSet(page);

  const objects = page.locator('.x509-object');
  await expect(objects).toHaveCount(3);
  await expect(objects.filter({ hasText: 'CERT' })).toHaveCount(2);
  await expect(objects.filter({ hasText: 'CRL' })).toHaveCount(1);
  await expect(page.locator('#x509Status')).toContainText('Loaded test.crl.pem as a CRL');
  await expect(page.locator('#x509OperationLog')).toContainText('Loaded test.crl.pem as a CRL');
  await expect(page.locator('#x509CrlSearch')).toBeVisible();
  await expect(page.locator('#x509DerViewer')).toContainText('SEQUENCE');
  await expect(page.locator('#x509DerViewer').getByRole('button', { name: 'Save' })).toBeDisabled();

  await page.waitForTimeout(100);
  expect(externalRequests).toEqual([]);
});

test('filters CRL entries and validates only locally loaded objects', async ({ page }) => {
  await openApp(page);
  await loadFixtureSet(page);

  const search = page.locator('#x509CrlSearch');
  await search.fill('1000');
  await expect(page.locator('#x509Tree').getByRole('button', { name: /1000/ })).toBeVisible();
  await search.fill('FFFF');
  await expect(page.locator('#x509Tree').getByRole('button', { name: /1000/ })).toHaveCount(0);

  await page.getByRole('button', { name: 'Validate locally' }).click();
  await expect(page.locator('#x509Validation')).toContainText('CRL signature');
  await expect(page.locator('#x509Validation')).toContainText('Signature verified with ca.pem');
  await expect(page.locator('#x509Validation')).toContainText('Serial 1000 is present in test.crl.pem');
  await expect(page.locator('#x509Status')).toContainText('Completed');
});

test('exports the selected certificate as local PEM', async ({ page }) => {
  await openApp(page);
  await loadFixtureSet(page);
  await page.locator('.x509-object').filter({ hasText: 'leaf.pem' }).click();
  await page.locator('#x509SaveMenuButton').click();
  await expect(page.getByRole('menuitem', { name: 'as PEM' })).toBeVisible();

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('menuitem', { name: 'as PEM' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('leaf.pem');
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  expect(Buffer.concat(chunks).toString('utf8')).toContain('-----BEGIN CERTIFICATE-----');
  await expect(page.locator('#x509OperationLog')).toContainText('Saved leaf.pem locally as PEM');
});

test('keeps document menus and investigation panels reachable on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openApp(page);

  await page.locator('#x509LoadMenuButton').click();
  await expect(page.getByRole('menuitem', { name: 'from files' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'from clipboard' })).toBeVisible();
  await expect(page.locator('.x509-browser')).toBeVisible();
  await expect(page.locator('.x509-inspector')).toBeVisible();
  await expect(page.locator('.x509-validation-panel')).toBeVisible();
  await expect(page.locator('.x509-log-panel')).toBeVisible();
});

async function openApp(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.locator('.x509-toolbar strong')).toHaveText('X.509 Gadgets');
  await expect(page.locator('#x509Status')).toContainText('No remote certificate or CRL retrieval');
  await expect(page.locator('.x509-workspace')).toBeVisible();
  await expect(page.locator('#x509LoadMenuButton')).toHaveAttribute('aria-expanded', 'false');
  await page.locator('#x509About').click();
  await expect(page.locator('#x509AboutDialog')).toContainText('Local certificate and CRL investigation tools');
  await page.locator('#x509CloseAbout').click();
}

async function loadFixtureSet(page: Page): Promise<void> {
  await page.locator('#x509FileInput').setInputFiles([
    { name: 'ca.pem', mimeType: 'application/x-pem-file', buffer: Buffer.from(CA_CERTIFICATE_PEM) },
    { name: 'leaf.pem', mimeType: 'application/x-pem-file', buffer: Buffer.from(REVOKED_CERTIFICATE_PEM) },
    { name: 'test.crl.pem', mimeType: 'application/x-pem-file', buffer: Buffer.from(TEST_CRL_PEM) }
  ]);
}
