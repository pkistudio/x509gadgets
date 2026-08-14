import {
  parseX509Object,
  toAbstractText,
  X509GadgetsCore,
  type X509Document,
  type X509TreeNode
} from './core';
import derEditorIconUrl from '@pkistudio/dereditor/dereditor.ico';
import pkistudioIconUrl from '@pkistudio/dereditor/pkistudio.ico';
import { mountDerEditor } from './dereditor-adapter';
import {
  findCertificateRevocation,
  validateLocalDocuments,
  verifyDocumentSignature,
  type LocalValidationResult
} from './validation';
import type { X509CrlDocument } from './model';
import { X509GADGETS_VERSION } from './version';

export type InitX509GadgetsOptions = {
  mount?: string | Element;
  documents?: Array<{
    input: string | Uint8Array | ArrayBuffer | ArrayBufferView;
    sourceName?: string;
  }>;
};

export type X509GadgetsAppInstance = {
  readonly documents: readonly X509Document[];
  readonly selectedDocument: X509Document | null;
  readonly selectedNode: X509TreeNode | null;
  loadObject: (input: string | Uint8Array | ArrayBuffer | ArrayBufferView, sourceName?: string) => X509Document;
  validate: () => Promise<readonly LocalValidationResult[]>;
  close: () => void;
};

export function initX509Gadgets(options: InitX509GadgetsOptions = {}): X509GadgetsAppInstance {
  const mount = resolveMount(options.mount ?? '#app');
  const hasDerEditorTransfer = hasDerEditorTransferPayload();
  setDocumentIcon(hasDerEditorTransfer ? derEditorIconUrl : pkistudioIconUrl);
  mount.innerHTML = appTemplate();
  initPaneResizers(mount);

  const fileInput = query<HTMLInputElement>(mount, '#x509FileInput');
  const issuerFileInput = query<HTMLInputElement>(mount, '#x509IssuerFileInput');
  const revocationCertificateFileInput = query<HTMLInputElement>(mount, '#x509RevocationCertificateFileInput');
  const tree = query<HTMLElement>(mount, '#x509Tree');
  const detail = query<HTMLElement>(mount, '#x509Detail');
  const viewerMount = query<HTMLElement>(mount, '#x509DerViewer');
  const status = query<HTMLElement>(mount, '#x509Status');
  const operationLog = query<HTMLElement>(mount, '#x509OperationLog');
  const validation = query<HTMLElement>(mount, '#x509Validation');
  const crlSearch = query<HTMLInputElement>(mount, '#x509CrlSearch');
  const viewer = mountDerEditor(viewerMount, { editable: hasDerEditorTransfer });
  if (hasDerEditorTransfer) query<HTMLElement>(mount, '.x509-shell').classList.add('dereditor-transfer');

  let documents: X509Document[] = [];
  let selectedDocument: X509Document | null = null;
  let selectedNode: X509TreeNode | null = null;
  let validationResults: LocalValidationResult[] = [];

  const loadMenuButton = query<HTMLButtonElement>(mount, '#x509LoadMenuButton');
  const saveMenuButton = query<HTMLButtonElement>(mount, '#x509SaveMenuButton');
  const toolsMenuButton = query<HTMLButtonElement>(mount, '#x509ToolsMenuButton');
  const sendToMenuButton = query<HTMLButtonElement>(mount, '#x509SendToMenuButton');
  const verifyIssuerMenuButton = query<HTMLButtonElement>(mount, '#x509VerifyIssuerMenuButton');
  const findSerialMenuButton = query<HTMLButtonElement>(mount, '#x509FindSerialMenuButton');
  const loadMenu = query<HTMLElement>(mount, '#x509LoadMenu');
  const saveMenu = query<HTMLElement>(mount, '#x509SaveMenu');
  const toolsMenu = query<HTMLElement>(mount, '#x509ToolsMenu');
  const sendToMenu = query<HTMLElement>(mount, '#x509SendToMenu');
  const verifyIssuerMenu = query<HTMLElement>(mount, '#x509VerifyIssuerMenu');
  const findSerialMenu = query<HTMLElement>(mount, '#x509FindSerialMenu');
  const aboutDialog = query<HTMLDialogElement>(mount, '#x509AboutDialog');

  loadMenuButton.addEventListener('click', () => {
    closeNestedToolMenus();
    toggleMenu(loadMenu, loadMenuButton, [
      [saveMenu, saveMenuButton],
      [toolsMenu, toolsMenuButton]
    ]);
  });
  saveMenuButton.addEventListener('click', () => {
    closeNestedToolMenus();
    toggleMenu(saveMenu, saveMenuButton, [
      [loadMenu, loadMenuButton],
      [toolsMenu, toolsMenuButton]
    ]);
  });
  toolsMenuButton.addEventListener('click', () => {
    closeNestedToolMenus();
    toggleMenu(toolsMenu, toolsMenuButton, [
      [loadMenu, loadMenuButton],
      [saveMenu, saveMenuButton]
    ]);
  });
  sendToMenuButton.addEventListener('click', () => {
    closeVerifyIssuerMenu();
    closeFindSerialMenu();
    const shouldOpen = sendToMenu.hidden;
    sendToMenu.hidden = !shouldOpen;
    sendToMenuButton.setAttribute('aria-expanded', String(shouldOpen));
  });
  verifyIssuerMenuButton.addEventListener('click', () => {
    closeSendToMenu();
    closeFindSerialMenu();
    const shouldOpen = verifyIssuerMenu.hidden;
    verifyIssuerMenu.hidden = !shouldOpen;
    verifyIssuerMenuButton.setAttribute('aria-expanded', String(shouldOpen));
  });
  findSerialMenuButton.addEventListener('click', () => {
    closeSendToMenu();
    closeVerifyIssuerMenu();
    const shouldOpen = findSerialMenu.hidden;
    findSerialMenu.hidden = !shouldOpen;
    findSerialMenuButton.setAttribute('aria-expanded', String(shouldOpen));
  });
  query<HTMLButtonElement>(mount, '#x509LoadFile').addEventListener('click', () => {
    closeMenus();
    fileInput.click();
  });
  query<HTMLButtonElement>(mount, '#x509LoadClipboard').addEventListener('click', () => {
    closeMenus();
    void loadClipboard();
  });
  query<HTMLButtonElement>(mount, '#x509Validate').addEventListener('click', () => void runValidation());
  query<HTMLButtonElement>(mount, '#x509Clear').addEventListener('click', close);
  query<HTMLButtonElement>(mount, '#x509SavePem').addEventListener('click', () => {
    closeMenus();
    saveSelected('pem');
  });
  query<HTMLButtonElement>(mount, '#x509SaveDer').addEventListener('click', () => {
    closeMenus();
    saveSelected('der');
  });
  query<HTMLButtonElement>(mount, '#x509ClipboardPem').addEventListener('click', () => void copySelected('pem'));
  query<HTMLButtonElement>(mount, '#x509ClipboardHex').addEventListener('click', () => void copySelected('hex'));
  query<HTMLButtonElement>(mount, '#x509ClipboardAbstractText').addEventListener('click', () => void copySelected('abstract'));
  query<HTMLButtonElement>(mount, '#x509VerifyIssuerFile').addEventListener('click', () => {
    closeMenus();
    issuerFileInput.value = '';
    issuerFileInput.click();
  });
  query<HTMLButtonElement>(mount, '#x509VerifyIssuerClipboard').addEventListener('click', () => {
    closeMenus();
    void verifyWithIssuerClipboard();
  });
  query<HTMLButtonElement>(mount, '#x509FindSerialFile').addEventListener('click', () => {
    closeMenus();
    revocationCertificateFileInput.value = '';
    revocationCertificateFileInput.click();
  });
  query<HTMLButtonElement>(mount, '#x509FindSerialClipboard').addEventListener('click', () => {
    closeMenus();
    void findSerialFromClipboard();
  });
  query<HTMLButtonElement>(mount, '#x509ClearValidation').addEventListener('click', () => {
    validationResults = [];
    renderValidation();
    setStatus('Local validation results were cleared.');
  });
  query<HTMLButtonElement>(mount, '#x509ClearLog').addEventListener('click', () => {
    operationLog.replaceChildren();
    setStatus('Operation log cleared.');
  });
  query<HTMLButtonElement>(mount, '#x509About').addEventListener('click', () => aboutDialog.showModal());
  query<HTMLButtonElement>(mount, '#x509CloseAbout').addEventListener('click', () => aboutDialog.close());
  fileInput.addEventListener('change', () => void loadFiles(fileInput.files));
  issuerFileInput.addEventListener('change', () => void verifyWithIssuerFile(issuerFileInput.files));
  revocationCertificateFileInput.addEventListener('change', () => void findSerialFromFile(revocationCertificateFileInput.files));
  crlSearch.addEventListener('input', renderTree);
  tree.addEventListener('click', selectTreeNodeFromEvent);
  tree.addEventListener('keydown', activateOnKeyboard);
  mount.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target?.closest('.x509-menu-group')) closeMenus();
  });

  const shell = query<HTMLElement>(mount, '.x509-shell');
  shell.addEventListener('dragover', (event) => {
    event.preventDefault();
    shell.classList.add('dragover');
  });
  shell.addEventListener('dragleave', () => shell.classList.remove('dragover'));
  shell.addEventListener('drop', (event) => {
    event.preventDefault();
    shell.classList.remove('dragover');
    void loadFiles(event.dataTransfer?.files ?? null);
  });

  for (const initial of options.documents ?? []) loadObject(initial.input, initial.sourceName);
  renderAll();

  async function loadFiles(files: FileList | null): Promise<void> {
    const file = files?.[0];
    if (!file) return;
    try {
      loadObject(new Uint8Array(await file.arrayBuffer()), file.name);
    } catch (error) {
      setStatus(`${file.name}: ${errorMessage(error)}`, true);
    }
    fileInput.value = '';
  }

  async function loadClipboard(): Promise<void> {
    try {
      const text = await navigator.clipboard.readText();
      loadObject(text, 'clipboard.txt');
    } catch (error) {
      setStatus(`Clipboard load failed: ${errorMessage(error)}`, true);
    }
  }

  async function verifyWithIssuerFile(files: FileList | null): Promise<void> {
    const file = files?.[0];
    const target = selectedDocument;
    if (!file || !target) return;
    try {
      await verifyWithIssuerInput(target, new Uint8Array(await file.arrayBuffer()), file.name);
    } catch (error) {
      setStatus(`Issuer certificate verification failed: ${errorMessage(error)}`, true, 'verify');
    } finally {
      issuerFileInput.value = '';
    }
  }

  async function verifyWithIssuerClipboard(): Promise<void> {
    const target = selectedDocument;
    if (!target) return;
    try {
      const text = await navigator.clipboard.readText();
      await verifyWithIssuerInput(target, text, 'clipboard-issuer.txt');
    } catch (error) {
      setStatus(`Issuer certificate verification failed: ${errorMessage(error)}`, true, 'verify');
    }
  }

  async function verifyWithIssuerInput(
    target: X509Document,
    input: string | Uint8Array,
    sourceName: string
  ): Promise<void> {
    const issuer = parseX509Object(input, { sourceName, kind: 'certificate' });
    if (issuer.kind !== 'certificate') throw new Error('The selected issuer object is not a certificate.');
    const result = await verifyDocumentSignature(target, issuer);
    validationResults = [result];
    renderValidation();
    setStatus(
      `${target.kind === 'certificate' ? 'Certificate' : 'CRL'} signature check: ${result.summary}`,
      result.status === 'error' || result.status === 'unsupported',
      'verify'
    );
  }

  async function findSerialFromFile(files: FileList | null): Promise<void> {
    const file = files?.[0];
    const target = selectedDocument;
    if (!file || target?.kind !== 'crl') return;
    try {
      findSerialWithCertificateInput(target, new Uint8Array(await file.arrayBuffer()), file.name);
    } catch (error) {
      setStatus(`CRL serial lookup failed: ${errorMessage(error)}`, true, 'lookup');
    } finally {
      revocationCertificateFileInput.value = '';
    }
  }

  async function findSerialFromClipboard(): Promise<void> {
    const target = selectedDocument;
    if (target?.kind !== 'crl') return;
    try {
      const text = await navigator.clipboard.readText();
      findSerialWithCertificateInput(target, text, 'clipboard-certificate.txt');
    } catch (error) {
      setStatus(`CRL serial lookup failed: ${errorMessage(error)}`, true, 'lookup');
    }
  }

  function findSerialWithCertificateInput(
    target: X509CrlDocument,
    input: string | Uint8Array,
    sourceName: string
  ): void {
    const certificate = parseX509Object(input, { sourceName, kind: 'certificate' });
    if (certificate.kind !== 'certificate') throw new Error('The selected object is not a certificate.');
    const lookupResult = findCertificateRevocation(target, certificate);
    validationResults = [lookupResult];
    renderValidation();
    setStatus(`CRL serial lookup: ${lookupResult.summary}`, lookupResult.status === 'error', 'lookup');
  }

  function loadObject(
    input: string | Uint8Array | ArrayBuffer | ArrayBufferView,
    sourceName?: string
  ): X509Document {
    const document = parseX509Object(input, { sourceName });
    const previous = selectedDocument;
    viewer.close();
    documents = [document];
    selectedDocument = document;
    selectedNode = document.tree;
    validationResults = [];
    setStatus(previous
      ? `Closed ${previous.sourceName} and loaded ${document.sourceName} as ${document.kind === 'certificate' ? 'a certificate' : 'a CRL'}.`
      : `Loaded ${document.sourceName} as ${document.kind === 'certificate' ? 'a certificate' : 'a CRL'}.`);
    renderAll();
    return document;
  }

  async function runValidation(): Promise<readonly LocalValidationResult[]> {
    setStatus('Running local validation...');
    validationResults = await validateLocalDocuments(documents);
    renderValidation();
    setStatus(`Completed ${validationResults.length} local checks.`);
    return validationResults;
  }

  function selectTreeNodeFromEvent(event: Event): void {
    const row = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-node-id]') : null;
    if (!row || !selectedDocument) return;
    selectedNode = findNode(selectedDocument.tree, row.dataset.nodeId ?? '');
    renderTree();
    renderDetail();
    renderViewer();
  }

  function activateOnKeyboard(event: KeyboardEvent): void {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    (event.target as HTMLElement).click();
  }

  function renderAll(): void {
    renderTree();
    renderDetail();
    renderViewer();
    renderValidation();
    const hasSelection = Boolean(selectedDocument);
    query<HTMLButtonElement>(mount, '#x509SavePem').disabled = !hasSelection;
    query<HTMLButtonElement>(mount, '#x509SaveDer').disabled = !hasSelection;
    saveMenuButton.disabled = !hasSelection;
    toolsMenuButton.disabled = !hasSelection;
    sendToMenuButton.disabled = !hasSelection;
    verifyIssuerMenuButton.disabled = !hasSelection;
    const hasCrlSelection = selectedDocument?.kind === 'crl';
    findSerialMenuButton.hidden = !hasCrlSelection;
    findSerialMenuButton.disabled = !hasCrlSelection;
    if (!hasCrlSelection) closeFindSerialMenu();
    query<HTMLButtonElement>(mount, '#x509ClipboardPem').disabled = !hasSelection;
    query<HTMLButtonElement>(mount, '#x509ClipboardHex').disabled = !hasSelection;
    query<HTMLButtonElement>(mount, '#x509ClipboardAbstractText').disabled = !hasSelection;
    query<HTMLButtonElement>(mount, '#x509VerifyIssuerFile').disabled = !hasSelection;
    query<HTMLButtonElement>(mount, '#x509VerifyIssuerClipboard').disabled = !hasSelection;
    query<HTMLButtonElement>(mount, '#x509FindSerialFile').disabled = !hasCrlSelection;
    query<HTMLButtonElement>(mount, '#x509FindSerialClipboard').disabled = !hasCrlSelection;
    query<HTMLButtonElement>(mount, '#x509Validate').disabled = documents.length === 0;
    query<HTMLButtonElement>(mount, '#x509Clear').disabled = documents.length === 0;
    crlSearch.hidden = selectedDocument?.kind !== 'crl';
  }

  function renderTree(): void {
    if (!selectedDocument) {
      tree.innerHTML = '<p class="x509-empty">No object selected.</p>';
      return;
    }
    const term = crlSearch.value.trim().toLowerCase();
    tree.innerHTML = `<ul class="x509-tree-root">${renderNode(selectedDocument.tree, term)}</ul>`;
  }

  function renderNode(node: X509TreeNode, term: string): string {
    const isRevokedSection = node.label.startsWith('Revoked Certificates');
    let children = node.children;
    if (isRevokedSection && term) {
      children = children.filter((child) => `${child.label} ${child.value ?? ''}`.toLowerCase().includes(term));
    }
    const visibleChildren = isRevokedSection ? children.slice(0, 250) : children;
    const selected = node.id === selectedNode?.id ? ' selected' : '';
    const childMarkup = visibleChildren.length > 0
      ? `<ul>${visibleChildren.map((child) => renderNode(child, term)).join('')}</ul>`
      : '';
    const truncated = isRevokedSection && children.length > visibleChildren.length
      ? `<p class="x509-tree-note">Showing ${visibleChildren.length} of ${children.length}; enter a serial number to filter.</p>`
      : '';
    return `<li><button class="x509-tree-row${selected}" type="button" data-node-id="${escapeHtml(node.id)}"><span>${escapeHtml(node.label)}</span>${node.value ? `<small>${escapeHtml(node.value)}</small>` : ''}</button>${truncated}${childMarkup}</li>`;
  }

  function renderDetail(): void {
    if (!selectedNode) {
      detail.innerHTML = '<p class="x509-empty">Select an object or field to inspect it.</p>';
      return;
    }
    const details = selectedNode.details ?? [];
    detail.innerHTML = `
      <header><p>${escapeHtml(selectedNode.kind)}</p><h2>${escapeHtml(selectedNode.label)}</h2>${selectedNode.value ? `<span>${escapeHtml(selectedNode.value)}</span>` : ''}</header>
      ${details.length > 0 ? `<dl>${details.map((item) => `<div><dt>${escapeHtml(item.label)}</dt><dd>${renderInertValue(item.value)}</dd></div>`).join('')}</dl>` : '<p class="x509-empty">Select a child field for semantic details.</p>'}`;
  }

  function renderViewer(): void {
    const bytes = selectedNode?.bytes ?? selectedDocument?.bytes;
    if (!bytes) {
      if (!hasDerEditorTransfer) viewer.close();
      return;
    }
    try {
      viewer.loadBytes(bytes, `${selectedNode?.label ?? selectedDocument?.title ?? 'ASN.1 element'} · read-only`);
      viewer.setEditable(false);
    } catch (error) {
      viewer.close();
      setStatus(`ASN.1 viewer: ${errorMessage(error)}`, true);
    }
  }

  function renderValidation(): void {
    if (validationResults.length === 0) {
      validation.innerHTML = '<p class="x509-empty">Load a certificate or CRL, then run checks that can be completed from that local document.</p>';
      return;
    }
    validation.innerHTML = `<table><thead><tr><th>Object</th><th>Check</th><th>Status</th><th>Result</th></tr></thead><tbody>${validationResults.map((entry) => {
      const document = documents.find((candidate) => candidate.id === entry.documentId);
      const details = entry.details?.length
        ? `<dl class="x509-validation-details">${entry.details.map((item) => `<div><dt>${escapeHtml(item.label)}</dt><dd>${renderInertValue(item.value)}</dd></div>`).join('')}</dl>`
        : '';
      return `<tr class="${entry.status}"><td>${escapeHtml(document?.sourceName ?? entry.documentId)}</td><td>${escapeHtml(entry.check)}</td><td>${escapeHtml(entry.status.toUpperCase())}</td><td><p>${escapeHtml(entry.summary)}</p>${details}</td></tr>`;
    }).join('')}</tbody></table>`;
  }

  function saveSelected(format: 'pem' | 'der'): void {
    if (!selectedDocument) return;
    const data: BlobPart = format === 'pem'
      ? selectedDocument.pem
      : Uint8Array.from(selectedDocument.bytes).buffer;
    const type = format === 'pem' ? 'application/x-pem-file' : selectedDocument.kind === 'crl' ? 'application/pkix-crl' : 'application/pkix-cert';
    const extension = format === 'pem' ? 'pem' : selectedDocument.kind === 'crl' ? 'crl' : 'der';
    const baseName = selectedDocument.sourceName.replace(/\.[^.]+$/, '') || selectedDocument.kind;
    const url = URL.createObjectURL(new Blob([data], { type }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${baseName}.${extension}`;
    anchor.click();
    setStatus(`Saved ${selectedDocument.sourceName} locally as ${format.toUpperCase()}.`);
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  async function copySelected(format: 'pem' | 'hex' | 'abstract'): Promise<void> {
    closeMenus();
    if (!selectedDocument) return;
    const label = format === 'abstract' ? 'Abstract Text' : format.toUpperCase();
    const text = format === 'pem'
      ? selectedDocument.pem
      : format === 'hex'
        ? X509GadgetsCore.toHex(selectedDocument.bytes)
        : toAbstractText(selectedDocument);
    try {
      await navigator.clipboard.writeText(text);
      setStatus(`Copied ${selectedDocument.sourceName} to clipboard as ${label}.`);
    } catch (error) {
      setStatus(`Clipboard write failed: ${errorMessage(error)}`, true);
    }
  }

  function close(): void {
    closeMenus();
    documents = [];
    selectedDocument = null;
    selectedNode = null;
    validationResults = [];
    crlSearch.value = '';
    viewer.close();
    setStatus('The local document was closed.');
    renderAll();
  }

  function setStatus(message: string, isError = false, operationName?: string): void {
    status.textContent = message;
    status.classList.toggle('error', isError);
    const entry = document.createElement('div');
    entry.className = `x509-log-entry${isError ? ' error' : ''}`;
    const timestamp = document.createElement('time');
    timestamp.dateTime = new Date().toISOString();
    timestamp.textContent = new Date().toLocaleTimeString();
    const operation = document.createElement('span');
    operation.textContent = operationName ?? (isError ? 'error' : 'local');
    const detail = document.createElement('span');
    detail.textContent = message;
    entry.append(timestamp, operation, detail);
    operationLog.append(entry);
    operationLog.scrollTop = operationLog.scrollHeight;
  }

  function closeMenus(): void {
    loadMenu.hidden = true;
    saveMenu.hidden = true;
    toolsMenu.hidden = true;
    loadMenuButton.setAttribute('aria-expanded', 'false');
    saveMenuButton.setAttribute('aria-expanded', 'false');
    toolsMenuButton.setAttribute('aria-expanded', 'false');
    closeNestedToolMenus();
  }

  function closeSendToMenu(): void {
    sendToMenu.hidden = true;
    sendToMenuButton.setAttribute('aria-expanded', 'false');
  }

  function closeVerifyIssuerMenu(): void {
    verifyIssuerMenu.hidden = true;
    verifyIssuerMenuButton.setAttribute('aria-expanded', 'false');
  }

  function closeFindSerialMenu(): void {
    findSerialMenu.hidden = true;
    findSerialMenuButton.setAttribute('aria-expanded', 'false');
  }

  function closeNestedToolMenus(): void {
    closeSendToMenu();
    closeVerifyIssuerMenu();
    closeFindSerialMenu();
  }

  return {
    get documents() { return documents; },
    get selectedDocument() { return selectedDocument; },
    get selectedNode() { return selectedNode; },
    loadObject,
    validate: runValidation,
    close
  };
}

type PaneResizeConfig = {
  splitter: HTMLElement;
  orientation: 'vertical' | 'horizontal';
  getSize: () => number;
  setSize: (size: number) => void;
  minSize: number;
  maxSize: () => number;
  pointerFactor?: 1 | -1;
};

function initPaneResizers(mount: Element): void {
  const shell = query<HTMLElement>(mount, '.x509-shell');
  const toolbar = query<HTMLElement>(mount, '.x509-toolbar');
  const workspace = query<HTMLElement>(mount, '.x509-workspace');
  const browser = query<HTMLElement>(mount, '.x509-browser');
  const inspector = query<HTMLElement>(mount, '.x509-inspector');
  const detail = query<HTMLElement>(mount, '.x509-detail');
  const validation = query<HTMLElement>(mount, '.x509-validation-panel');
  const operationLog = query<HTMLElement>(mount, '.x509-log-panel');
  const configs: PaneResizeConfig[] = [
    {
      splitter: query<HTMLElement>(mount, '#x509BrowserSplitter'),
      orientation: 'vertical',
      getSize: () => browser.getBoundingClientRect().width,
      setSize: (size) => workspace.style.setProperty('--browser-width', `${size}px`),
      minSize: 220,
      maxSize: () => workspace.clientWidth - 7 - 320 - 14
    },
    {
      splitter: query<HTMLElement>(mount, '#x509InspectorSplitter'),
      orientation: 'horizontal',
      getSize: () => detail.getBoundingClientRect().height,
      setSize: (size) => inspector.style.setProperty('--detail-height', `${size}px`),
      minSize: 120,
      maxSize: () => inspector.clientHeight - 7 - 180
    },
    {
      splitter: query<HTMLElement>(mount, '#x509WorkspaceSplitter'),
      orientation: 'horizontal',
      getSize: () => validation.getBoundingClientRect().height,
      setSize: (size) => shell.style.setProperty('--validation-height', `${size}px`),
      minSize: 90,
      maxSize: () => shell.clientHeight - toolbar.offsetHeight - operationLog.offsetHeight - 14 - 220,
      pointerFactor: -1
    },
    {
      splitter: query<HTMLElement>(mount, '#x509ValidationSplitter'),
      orientation: 'horizontal',
      getSize: () => operationLog.getBoundingClientRect().height,
      setSize: (size) => shell.style.setProperty('--log-height', `${size}px`),
      minSize: 70,
      maxSize: () => shell.clientHeight - toolbar.offsetHeight - validation.offsetHeight - 14 - 220,
      pointerFactor: -1
    }
  ];

  for (const config of configs) setupPaneResize(shell, config);
  window.addEventListener('resize', () => {
    if (window.matchMedia('(max-width: 820px)').matches) return;
    for (const config of configs) applyPaneSize(config, config.getSize());
  });
}

function setupPaneResize(shell: HTMLElement, config: PaneResizeConfig): void {
  const { splitter, orientation } = config;
  const coordinate = (event: PointerEvent): number => orientation === 'vertical' ? event.clientX : event.clientY;
  let startCoordinate = 0;
  let startSize = 0;

  const finish = (event: PointerEvent): void => {
    if (!splitter.hasPointerCapture(event.pointerId)) return;
    splitter.releasePointerCapture(event.pointerId);
    splitter.classList.remove('active');
    shell.classList.remove('resizing', 'resizing-columns');
  };

  splitter.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    startCoordinate = coordinate(event);
    startSize = config.getSize();
    splitter.setPointerCapture(event.pointerId);
    splitter.classList.add('active');
    shell.classList.add('resizing');
    shell.classList.toggle('resizing-columns', orientation === 'vertical');
    event.preventDefault();
  });
  splitter.addEventListener('pointermove', (event) => {
    if (!splitter.hasPointerCapture(event.pointerId)) return;
    const delta = coordinate(event) - startCoordinate;
    applyPaneSize(config, startSize + (delta * (config.pointerFactor ?? 1)));
  });
  splitter.addEventListener('pointerup', finish);
  splitter.addEventListener('pointercancel', finish);
  splitter.addEventListener('keydown', (event) => {
    const previousKey = orientation === 'vertical' ? 'ArrowLeft' : 'ArrowUp';
    const nextKey = orientation === 'vertical' ? 'ArrowRight' : 'ArrowDown';
    if (event.key === 'Home') {
      applyPaneSize(config, config.minSize);
    } else if (event.key === 'End') {
      applyPaneSize(config, config.maxSize());
    } else if (event.key === previousKey || event.key === nextKey) {
      const coordinateDelta = event.key === previousKey ? -16 : 16;
      applyPaneSize(config, config.getSize() + (coordinateDelta * (config.pointerFactor ?? 1)));
    } else {
      return;
    }
    event.preventDefault();
  });
  applyPaneSize(config, config.getSize());
}

function applyPaneSize(config: PaneResizeConfig, requestedSize: number): void {
  const maxSize = Math.max(config.minSize, config.maxSize());
  const size = Math.round(Math.min(maxSize, Math.max(config.minSize, requestedSize)));
  config.setSize(size);
  config.splitter.setAttribute('aria-valuemin', String(config.minSize));
  config.splitter.setAttribute('aria-valuemax', String(Math.round(maxSize)));
  config.splitter.setAttribute('aria-valuenow', String(size));
}

function appTemplate(): string {
  return `
    <main class="x509-shell">
      <header class="x509-toolbar">
        <strong>X.509 Gadgets</strong>
        <button id="x509About" type="button">About</button>
      </header>
      <section class="x509-workspace">
        <aside class="x509-browser" aria-label="Local document structure">
          <nav class="x509-document-menu" aria-label="Document actions">
            <div class="x509-menu-group">
              <button id="x509LoadMenuButton" type="button" aria-haspopup="menu" aria-expanded="false">Load</button>
              <div id="x509LoadMenu" class="x509-submenu" role="menu" hidden>
                <button id="x509LoadFile" type="button" role="menuitem">from files</button>
                <button id="x509LoadClipboard" type="button" role="menuitem">from clipboard</button>
              </div>
            </div>
            <div class="x509-menu-group">
              <button id="x509SaveMenuButton" type="button" aria-haspopup="menu" aria-expanded="false" disabled>Save</button>
              <div id="x509SaveMenu" class="x509-submenu" role="menu" hidden>
                <button id="x509SavePem" type="button" role="menuitem" disabled>as PEM</button>
                <button id="x509SaveDer" type="button" role="menuitem" disabled>as DER</button>
              </div>
            </div>
            <button id="x509Clear" type="button" disabled>Close</button>
            <div class="x509-menu-group">
              <button id="x509ToolsMenuButton" type="button" aria-haspopup="menu" aria-expanded="false" disabled>Tools</button>
              <div id="x509ToolsMenu" class="x509-submenu x509-tools-menu" role="menu" hidden>
                <button id="x509SendToMenuButton" class="x509-nested-menu-button" type="button" role="menuitem" aria-haspopup="menu" aria-expanded="false" disabled>Send to</button>
                <div id="x509SendToMenu" class="x509-nested-submenu" role="menu" aria-label="Send to" hidden>
                  <button id="x509ClipboardPem" type="button" role="menuitem" disabled>Clipboard as PEM</button>
                  <button id="x509ClipboardHex" type="button" role="menuitem" disabled>Clipboard as HEX</button>
                  <button id="x509ClipboardAbstractText" type="button" role="menuitem" disabled>Clipboard as Abstract Text</button>
                </div>
                <button id="x509VerifyIssuerMenuButton" class="x509-nested-menu-button" type="button" role="menuitem" aria-haspopup="menu" aria-expanded="false" disabled>Verify with Issuer Cert from</button>
                <div id="x509VerifyIssuerMenu" class="x509-nested-submenu" role="menu" aria-label="Verify with Issuer Cert from" hidden>
                  <button id="x509VerifyIssuerFile" type="button" role="menuitem" disabled>File</button>
                  <button id="x509VerifyIssuerClipboard" type="button" role="menuitem" disabled>Clipboard</button>
                </div>
                <button id="x509FindSerialMenuButton" class="x509-nested-menu-button" type="button" role="menuitem" aria-haspopup="menu" aria-expanded="false" hidden disabled>Find SerialNumber of Cert from</button>
                <div id="x509FindSerialMenu" class="x509-nested-submenu" role="menu" aria-label="Find SerialNumber of Cert from" hidden>
                  <button id="x509FindSerialFile" type="button" role="menuitem" disabled>File</button>
                  <button id="x509FindSerialClipboard" type="button" role="menuitem" disabled>Clipboard</button>
                </div>
              </div>
            </div>
            <input id="x509FileInput" type="file" accept=".cer,.crt,.der,.pem,.crl,application/pkix-cert,application/pkix-crl" hidden />
            <input id="x509IssuerFileInput" type="file" accept=".cer,.crt,.der,.pem,application/pkix-cert,application/x-x509-ca-cert" hidden />
            <input id="x509RevocationCertificateFileInput" type="file" accept=".cer,.crt,.der,.pem,application/pkix-cert" hidden />
          </nav>
          <section class="x509-browser-body">
            <section class="x509-structure">
              <header><h2>Structure</h2><input id="x509CrlSearch" class="x509-search" type="search" aria-label="Filter revoked serials" placeholder="Filter revoked serials" hidden /></header>
              <div id="x509Tree"></div>
            </section>
          </section>
        </aside>
        <div id="x509BrowserSplitter" class="x509-pane-splitter x509-vertical-splitter" role="separator" aria-label="Resize structure and inspector panes" aria-orientation="vertical" tabindex="0"></div>
        <section class="x509-inspector" aria-label="Selected document">
          <section id="x509Detail" class="x509-detail" aria-label="Semantic details"></section>
          <div id="x509InspectorSplitter" class="x509-pane-splitter x509-horizontal-splitter x509-viewer-divider" role="separator" aria-label="Resize semantic details and ASN.1 viewer" aria-orientation="horizontal" tabindex="0"></div>
          <section id="x509DerViewer" class="x509-viewer" aria-label="Read-only ASN.1 viewer"></section>
        </section>
      </section>
      <div id="x509WorkspaceSplitter" class="x509-pane-splitter x509-horizontal-splitter x509-shell-splitter" role="separator" aria-label="Resize workspace and local validation panes" aria-orientation="horizontal" tabindex="0"></div>
      <section class="x509-validation-panel">
        <header><strong>Local validation</strong><span><button id="x509Validate" type="button" disabled>Validate locally</button><button id="x509ClearValidation" type="button">Clear</button></span></header>
        <div id="x509Validation"></div>
      </section>
      <div id="x509ValidationSplitter" class="x509-pane-splitter x509-horizontal-splitter x509-shell-splitter" role="separator" aria-label="Resize local validation and operation log panes" aria-orientation="horizontal" tabindex="0"></div>
      <section class="x509-log-panel" aria-label="Operation log">
        <header><p id="x509Status" class="x509-status" role="status">All processing is local. No remote certificate or CRL retrieval is available.</p><button id="x509ClearLog" type="button">Clear</button></header>
        <div id="x509OperationLog" class="x509-operation-log" role="log" aria-live="polite"></div>
      </section>
      <dialog id="x509AboutDialog" class="x509-about-dialog">
        <section>
          <strong>X.509 Gadgets</strong>
          <p>Version ${escapeHtml(X509GADGETS_VERSION)}</p>
          <p>Local certificate and CRL investigation tools. No remote retrieval is available.</p>
          <div><button id="x509CloseAbout" type="button">Close</button></div>
        </section>
      </dialog>
    </main>`;
}

function toggleMenu(
  menu: HTMLElement,
  button: HTMLButtonElement,
  otherMenus: ReadonlyArray<readonly [HTMLElement, HTMLButtonElement]>
): void {
  const shouldOpen = menu.hidden;
  for (const [otherMenu, otherButton] of otherMenus) {
    otherMenu.hidden = true;
    otherButton.setAttribute('aria-expanded', 'false');
  }
  menu.hidden = !shouldOpen;
  button.setAttribute('aria-expanded', String(shouldOpen));
}

function hasDerEditorTransferPayload(): boolean {
  const search = new URL(window.location.href).searchParams;
  return search.has('subtree') || search.has('expand');
}

function setDocumentIcon(url: string): void {
  let icon = document.querySelector<HTMLLinkElement>('link[rel~="icon"]');
  if (!icon) {
    icon = document.createElement('link');
    icon.rel = 'icon';
    icon.setAttribute('sizes', 'any');
    document.head.append(icon);
  }
  icon.href = url;
}

function resolveMount(mount: string | Element): Element {
  const element = typeof mount === 'string' ? document.querySelector(mount) : mount;
  if (!element) throw new Error(`Mount not found: ${String(mount)}`);
  return element;
}

function query<T extends Element>(root: Element, selector: string): T {
  const value = root.querySelector<T>(selector);
  if (!value) throw new Error(`Required element not found: ${selector}`);
  return value;
}

function findNode(root: X509TreeNode, id: string): X509TreeNode | null {
  if (root.id === id) return root;
  for (const child of root.children) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return null;
}

function renderInertValue(value: string): string {
  const escaped = escapeHtml(value);
  return /https?:\/\//i.test(value) ? `<code class="x509-inert-url" title="URL display only; remote access is disabled">${escaped}</code>` : escaped;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>'"]/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    "'": '&#39;',
    '"': '&quot;'
  })[character] ?? character);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
