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

test('replaces the current document on load without external requests', async ({ page }) => {
  const externalRequests: string[] = [];
  page.on('request', (request) => {
    if (!request.url().startsWith('http://127.0.0.1:4173/')) externalRequests.push(request.url());
  });

  await openApp(page);
  await loadFixture(page, 'ca.pem', CA_CERTIFICATE_PEM);
  await expect(page.locator('#x509Tree')).toContainText('X509 Gadgets Test CA');
  await loadFixture(page, 'test.crl.pem', TEST_CRL_PEM);

  await expect(page.locator('#x509Status')).toContainText('Closed ca.pem and loaded test.crl.pem as a CRL');
  await expect(page.locator('#x509OperationLog')).toContainText('Closed ca.pem and loaded test.crl.pem as a CRL');
  await expect(page.locator('#x509Tree')).not.toContainText('ca.pem');
  await expect(page.locator('#x509ObjectList')).toHaveCount(0);
  await expect(page.getByText('Documents', { exact: true })).toHaveCount(0);
  await expect(page.locator('#x509CrlSearch')).toBeVisible();
  await expect(page.locator('#x509DerViewer')).toContainText('SEQUENCE');
  await expect(page.locator('#x509DerViewer').getByRole('button', { name: 'Save' })).toBeDisabled();

  await page.waitForTimeout(100);
  expect(externalRequests).toEqual([]);
});

test('filters CRL entries and validates only locally loaded objects', async ({ page }) => {
  await openApp(page);
  await loadFixture(page, 'test.crl.pem', TEST_CRL_PEM);

  const search = page.locator('#x509CrlSearch');
  await search.fill('1000');
  await expect(page.locator('#x509Tree').getByRole('button', { name: /1000/ })).toBeVisible();
  await search.fill('FFFF');
  await expect(page.locator('#x509Tree').getByRole('button', { name: /1000/ })).toHaveCount(0);

  await page.getByRole('button', { name: 'Validate locally' }).click();
  await expect(page.locator('#x509Validation')).toContainText('CRL signature');
  await expect(page.locator('#x509Validation')).toContainText('No locally loaded CRL issuer certificate');
  await expect(page.locator('#x509Status')).toContainText('Completed');
});

test('exports the selected certificate as local PEM', async ({ page }) => {
  await openApp(page);
  await loadFixture(page, 'leaf.pem', REVOKED_CERTIFICATE_PEM);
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

test('renders ASN.1 for every semantic tree item', async ({ page }) => {
  await openApp(page);
  await loadFixture(page, 'leaf.pem', REVOKED_CERTIFICATE_PEM);

  const treeItems = page.locator('#x509Tree .x509-tree-row');
  await expect(treeItems.first()).toBeVisible();
  const count = await treeItems.count();
  expect(count).toBeGreaterThan(8);
  for (let index = 0; index < count; index += 1) {
    await treeItems.nth(index).click();
    await expect(page.locator('#x509DerViewer .tree')).toBeVisible();
    await expect(page.locator('#x509DerViewer')).toContainText('read-only');
  }
});

test('opens a DerEditor Send to subtree in an editable standalone viewer window', async ({ page }) => {
  await openApp(page);
  await loadFixture(page, 'leaf.pem', REVOKED_CERTIFICATE_PEM);

  await page.locator('#x509DerViewer .icon[data-node-icon]').first().click();
  await page.locator('#x509DerViewer [data-node-action="send-to"]').click();
  const popupPromise = page.waitForEvent('popup');
  await page.locator('#x509DerViewer [data-node-action="send-new-window"]').click();
  const popup = await popupPromise;
  await popup.waitForLoadState('domcontentloaded');
  await expect(popup.locator('.x509-shell')).toHaveClass(/dereditor-transfer/);
  await expect(popup.locator('link[rel~="icon"]')).toHaveAttribute('href', /dereditor.*\.ico|\.ico(?:\?|$)/);
  expect(await popup.locator('link[rel~="icon"]').getAttribute('href')).not.toContain('pkistudio.ico');
  await expect(popup.locator('#x509DerViewer .tree')).toBeVisible();
  await expect(popup.locator('#x509DerViewer')).toContainText('Displayed Subtree');
  await expect(popup.locator('#x509DerViewer [data-action="toggle-save-menu"]')).toBeEnabled();
  await popup.locator('#x509DerViewer .icon[data-node-icon]').first().click();
  await expect(popup.locator('#x509DerViewer [data-node-action="edit"]')).toBeEnabled();
  await popup.close();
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
  await expect(page.locator('link[rel~="icon"]')).toHaveAttribute('href', /pkistudio\.ico(?:\?|$)/);
  await expect(page.locator('.x509-workspace')).toBeVisible();
  await expect(page.locator('#x509LoadMenuButton')).toHaveAttribute('aria-expanded', 'false');
  await page.locator('#x509About').click();
  await expect(page.locator('#x509AboutDialog')).toContainText('Local certificate and CRL investigation tools');
  await page.locator('#x509CloseAbout').click();
}

async function loadFixture(page: Page, name: string, pem: string): Promise<void> {
  await page.locator('#x509FileInput').setInputFiles({
    name,
    mimeType: 'application/x-pem-file',
    buffer: Buffer.from(pem)
  });
}
