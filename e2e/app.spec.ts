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

test('does not expose CRL entries under Revoked Certificates and validates only locally loaded objects', async ({ page }) => {
  await openApp(page);
  await loadFixture(page, 'test.crl.pem', TEST_CRL_PEM);

  await expect(page.locator('#x509Tree').getByRole('button', { name: /1000/ })).toHaveCount(0);
  const revokedCertificates = page.locator('#x509Tree').getByRole('button', { name: /Revoked Certificates.*1/ });
  await expect(revokedCertificates).toBeVisible();
  await expect(revokedCertificates.locator('xpath=following-sibling::ul')).toHaveCount(0);

  await page.getByRole('button', { name: 'Validate locally' }).click();
  await expect(page.locator('#x509Validation')).toContainText('CRL signature');
  await expect(page.locator('#x509Validation')).toContainText('No locally loaded CRL issuer certificate');
  await expect(page.locator('#x509Status')).toContainText('Completed');
});

test('shows CRL structure and revoked-certificate details in the requested panes', async ({ page }) => {
  await openApp(page);
  await loadFixture(page, 'test.crl.pem', TEST_CRL_PEM);

  const topLevelRows = page.locator('#x509Tree > ul > li > ul > li > .x509-tree-row');
  await expect(topLevelRows.locator('> span')).toHaveText([
    'Version',
    'Signature Algorithm (TBS)',
    'Issuer',
    'This Update',
    'Next Update',
    'Revoked Certificates',
    'Extensions (2)',
    'Signature Algorithm',
    'Signature Data'
  ]);
  await expect(topLevelRows.nth(5).locator('small')).toHaveText('1');

  await topLevelRows.nth(5).click();
  await expect(page.locator('#x509Detail')).toContainText('CRL Entry 1');
  await expect(page.locator('#x509Detail')).toContainText('Serial Number: 1000');
  await expect(page.locator('#x509Detail')).toContainText('Revocation Date: 2026-08-12');
  await expect(page.locator('#x509Detail')).toContainText('Extension 1 OID: 2.5.29.21');
  await expect(page.locator('#x509DerViewer')).toContainText('Revoked Certificates · read-only');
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

test('shows certificate structure fields in the requested order', async ({ page }) => {
  await openApp(page);
  await loadFixture(page, 'leaf.pem', REVOKED_CERTIFICATE_PEM);

  const labels = await page.locator('#x509Tree > ul > li > ul > li > .x509-tree-row > span').allTextContents();
  expect(labels).toEqual([
    'Version',
    'Serial Number',
    'Signature Algorithm (TBS)',
    'Issuer',
    'Not Before',
    'Not After',
    'Subject',
    'Subject Public Key Info',
    'Extensions (5)',
    'Signature Algorithm',
    'Signature Data'
  ]);
  await page.locator('#x509Tree > ul > li > ul > li > .x509-tree-row').nth(8).click();
  await expect(page.locator('#x509DerViewer')).toContainText('Extensions (5) · read-only');
});

test('copies the selected document to the clipboard as PEM, HEX, and abstract text', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], {
    origin: 'http://127.0.0.1:4173'
  });
  await openApp(page);
  await expect(page.locator('#x509ToolsMenuButton')).toBeDisabled();
  await loadFixture(page, 'leaf.pem', REVOKED_CERTIFICATE_PEM);
  await expect(page.locator('#x509ToolsMenuButton')).toBeEnabled();

  await copyFromToolsMenu(page, 'Clipboard as PEM');
  expect(await readClipboard(page)).toBe(REVOKED_CERTIFICATE_PEM.replace(/\r?\n?$/, '\n'));
  await expect(page.locator('#x509OperationLog')).toContainText('Copied leaf.pem to clipboard as PEM');

  await copyFromToolsMenu(page, 'Clipboard as HEX');
  const expectedHex = Buffer.from(
    REVOKED_CERTIFICATE_PEM.replace(/-----[^-]+-----/g, '').replace(/\s/g, ''),
    'base64'
  ).toString('hex');
  expect(await readClipboard(page)).toBe(expectedHex);
  await expect(page.locator('#x509OperationLog')).toContainText('Copied leaf.pem to clipboard as HEX');

  await copyFromToolsMenu(page, 'Clipboard as Abstract Text');
  const abstraction = JSON.parse(await readClipboard(page)) as Record<string, unknown>;
  expect(abstraction.serialnumber).toBe('serialnumber');
  expect(abstraction.issuer).toBe('issuer');
  expect(abstraction.validdays).toBe(365);
  await expect(page.locator('#x509OperationLog')).toContainText('Copied leaf.pem to clipboard as Abstract Text');
});

test('verifies a certificate signature with an issuer certificate selected from a file dialog', async ({ page }) => {
  await openApp(page);
  await loadFixture(page, 'leaf.pem', REVOKED_CERTIFICATE_PEM);

  const fileChooserPromise = page.waitForEvent('filechooser');
  await openVerifyIssuerMenu(page);
  await page.getByRole('menuitem', { name: 'File', exact: true }).click();
  const fileChooser = await fileChooserPromise;
  await fileChooser.setFiles({
    name: 'issuer-ca.pem',
    mimeType: 'application/x-pem-file',
    buffer: Buffer.from(CA_CERTIFICATE_PEM)
  });

  await expect(page.locator('#x509Validation')).toContainText('Certificate signature');
  await expect(page.locator('#x509Validation')).toContainText('OK');
  await expect(page.locator('#x509Validation')).toContainText('Signature verified with issuer-ca.pem');
  await expect(page.locator('#x509OperationLog')).toContainText('Certificate signature check: Signature verified with issuer-ca.pem');
  await expect(page.locator('#x509OperationLog .x509-log-entry').last()).toContainText('verify');
  await expect(page.locator('#x509Tree')).toContainText('revoked.example.test');
});

test('does not verify when issuer certificate file selection is cancelled', async ({ page }) => {
  await openApp(page);
  await loadFixture(page, 'leaf.pem', REVOKED_CERTIFICATE_PEM);

  const fileChooserPromise = page.waitForEvent('filechooser');
  await openVerifyIssuerMenu(page);
  await page.getByRole('menuitem', { name: 'File', exact: true }).click();
  await fileChooserPromise;

  await expect(page.locator('#x509Validation')).not.toContainText('Certificate signature');
  await expect(page.locator('#x509OperationLog')).not.toContainText('Certificate signature check');
});

test('verifies a CRL signature with PEM or HEX issuer certificates from the clipboard', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], {
    origin: 'http://127.0.0.1:4173'
  });
  await openApp(page);
  await loadFixture(page, 'test.crl.pem', TEST_CRL_PEM);

  for (const issuerText of [CA_CERTIFICATE_PEM, pemToHex(CA_CERTIFICATE_PEM)]) {
    await writeClipboard(page, issuerText);
    await openVerifyIssuerMenu(page);
    await page.getByRole('menuitem', { name: 'Clipboard', exact: true }).click();
    await expect(page.locator('#x509Validation')).toContainText('CRL signature');
    await expect(page.locator('#x509Validation')).toContainText('OK');
    await expect(page.locator('#x509Validation')).toContainText('Signature verified with clipboard-issuer.txt');
  }
  await expect(page.locator('#x509OperationLog')).toContainText('CRL signature check: Signature verified with clipboard-issuer.txt');
  await expect(page.locator('#x509Tree').getByRole('button', { name: /Revoked Certificates.*1/ })).toBeVisible();
});

test('finds a certificate serial in a CRL from a file and shows revocation details', async ({ page }) => {
  await openApp(page);
  await loadFixture(page, 'leaf.pem', REVOKED_CERTIFICATE_PEM);
  await page.locator('#x509ToolsMenuButton').click();
  await expect(page.locator('#x509FindSerialMenuButton')).toBeHidden();
  await loadFixture(page, 'test.crl.pem', TEST_CRL_PEM);

  const fileChooserPromise = page.waitForEvent('filechooser');
  await openFindSerialMenu(page);
  await page.getByRole('menuitem', { name: 'File', exact: true }).click();
  const fileChooser = await fileChooserPromise;
  await fileChooser.setFiles({
    name: 'revoked-cert.pem',
    mimeType: 'application/x-pem-file',
    buffer: Buffer.from(REVOKED_CERTIFICATE_PEM)
  });

  const localValidation = page.locator('#x509Validation');
  await expect(localValidation).toContainText('CRL serial lookup');
  await expect(localValidation).toContainText('ERROR');
  await expect(localValidation).toContainText('Serial Number');
  await expect(localValidation).toContainText('1000');
  await expect(localValidation).toContainText('Revocation Date');
  await expect(localValidation).toContainText('2026-08-12T22:40:43.000Z');
  await expect(localValidation).toContainText('CRL Entry Extension 1 OID');
  await expect(localValidation).toContainText('2.5.29.21');
  await expect(localValidation).toContainText('cRLReason');
  await expect(page.locator('#x509OperationLog')).toContainText('CRL serial lookup: Serial 1000 is present');
  await expect(page.locator('#x509OperationLog .x509-log-entry').last()).toContainText('lookup');
  await expect(page.locator('#x509Tree').getByRole('button', { name: /Revoked Certificates.*1/ })).toBeVisible();
});

test('does not perform a CRL serial lookup when certificate file selection is cancelled', async ({ page }) => {
  await openApp(page);
  await loadFixture(page, 'test.crl.pem', TEST_CRL_PEM);

  const fileChooserPromise = page.waitForEvent('filechooser');
  await openFindSerialMenu(page);
  await page.getByRole('menuitem', { name: 'File', exact: true }).click();
  await fileChooserPromise;

  await expect(page.locator('#x509Validation')).not.toContainText('CRL serial lookup');
  await expect(page.locator('#x509OperationLog')).not.toContainText('CRL serial lookup');
});

test('finds present and absent certificate serials from PEM or HEX clipboard text', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], {
    origin: 'http://127.0.0.1:4173'
  });
  await openApp(page);
  await loadFixture(page, 'test.crl.pem', TEST_CRL_PEM);

  await writeClipboard(page, REVOKED_CERTIFICATE_PEM);
  await openFindSerialMenu(page);
  await page.getByRole('menuitem', { name: 'Clipboard', exact: true }).click();
  await expect(page.locator('#x509Validation')).toContainText('Serial 1000 is present');
  await expect(page.locator('#x509Validation')).toContainText('ERROR');

  await writeClipboard(page, pemToHex(CA_CERTIFICATE_PEM));
  await openFindSerialMenu(page);
  await page.getByRole('menuitem', { name: 'Clipboard', exact: true }).click();
  await expect(page.locator('#x509Validation')).toContainText('is not present');
  await expect(page.locator('#x509Validation')).toContainText('OK');
  await expect(page.locator('#x509OperationLog')).toContainText('CRL serial lookup');
  await expect(page.locator('#x509Tree').getByRole('button', { name: /Revoked Certificates.*1/ })).toBeVisible();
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

test('scrolls the CRL ASN.1 viewer within the lower inspector pane', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openApp(page);
  await loadFixture(page, 'test.crl.pem', TEST_CRL_PEM);

  const viewer = page.locator('#x509DerViewer .viewer');
  await expect(viewer).toBeVisible();
  const dimensions = await viewer.evaluate((element) => ({
    clientHeight: element.clientHeight,
    scrollHeight: element.scrollHeight
  }));
  expect(dimensions.scrollHeight).toBeGreaterThan(dimensions.clientHeight);
  await viewer.evaluate((element) => element.scrollTo({ top: element.scrollHeight }));
  await expect.poll(() => viewer.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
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

test('resizes the browser, inspector, validation, and operation-log panes', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openApp(page);
  await loadFixture(page, 'leaf.pem', REVOKED_CERTIFICATE_PEM);

  const browser = page.locator('.x509-browser');
  const detail = page.locator('.x509-detail');
  const validation = page.locator('.x509-validation-panel');
  const operationLog = page.locator('.x509-log-panel');
  const browserWidth = await elementSize(browser, 'width');
  await dragSplitter(page, '#x509BrowserSplitter', 80, 0);
  expect(await elementSize(browser, 'width')).toBeGreaterThan(browserWidth + 60);

  const detailHeight = await elementSize(detail, 'height');
  await dragSplitter(page, '#x509InspectorSplitter', 0, 30);
  expect(await elementSize(detail, 'height')).toBeGreaterThan(detailHeight + 20);

  const validationHeight = await elementSize(validation, 'height');
  await dragSplitter(page, '#x509WorkspaceSplitter', 0, -40);
  expect(await elementSize(validation, 'height')).toBeGreaterThan(validationHeight + 30);

  const logHeight = await elementSize(operationLog, 'height');
  await dragSplitter(page, '#x509ValidationSplitter', 0, -30);
  expect(await elementSize(operationLog, 'height')).toBeGreaterThan(logHeight + 20);

  const resizedBrowserWidth = await elementSize(browser, 'width');
  await page.locator('#x509BrowserSplitter').focus();
  await page.keyboard.press('ArrowLeft');
  expect(await elementSize(browser, 'width')).toBeLessThan(resizedBrowserWidth);
  await expect(page.locator('#x509BrowserSplitter')).toHaveAttribute('aria-valuenow', /\d+/);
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
  const splitters = page.locator('.x509-pane-splitter');
  await expect(splitters).toHaveCount(4);
  for (let index = 0; index < await splitters.count(); index += 1) {
    await expect(splitters.nth(index)).toBeHidden();
  }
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

async function copyFromToolsMenu(page: Page, itemName: string): Promise<void> {
  await page.locator('#x509ToolsMenuButton').click();
  await page.locator('#x509SendToMenuButton').click();
  await page.getByRole('menuitem', { name: itemName, exact: true }).click();
}

async function openVerifyIssuerMenu(page: Page): Promise<void> {
  await page.locator('#x509ToolsMenuButton').click();
  await page.locator('#x509VerifyIssuerMenuButton').click();
}

async function openFindSerialMenu(page: Page): Promise<void> {
  const toolsButton = page.locator('#x509ToolsMenuButton');
  if (await toolsButton.getAttribute('aria-expanded') !== 'true') await toolsButton.click();
  await page.locator('#x509FindSerialMenuButton').click();
}

async function readClipboard(page: Page): Promise<string> {
  return page.evaluate(() => navigator.clipboard.readText());
}

async function writeClipboard(page: Page, text: string): Promise<void> {
  await page.evaluate((value) => navigator.clipboard.writeText(value), text);
}

function pemToHex(pem: string): string {
  return Buffer.from(pem.replace(/-----[^-]+-----/g, '').replace(/\s/g, ''), 'base64').toString('hex');
}

async function dragSplitter(page: Page, selector: string, deltaX: number, deltaY: number): Promise<void> {
  const box = await page.locator(selector).boundingBox();
  expect(box).not.toBeNull();
  const x = (box?.x ?? 0) + ((box?.width ?? 0) / 2);
  const y = (box?.y ?? 0) + ((box?.height ?? 0) / 2);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + deltaX, y + deltaY, { steps: 5 });
  await page.mouse.up();
}

async function elementSize(locator: ReturnType<Page['locator']>, dimension: 'width' | 'height'): Promise<number> {
  const box = await locator.boundingBox();
  expect(box).not.toBeNull();
  return box?.[dimension] ?? 0;
}
