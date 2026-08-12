import { parseX509Object, type X509Document, type X509TreeNode } from './core';
import { mountReadOnlyDerEditor } from './dereditor-adapter';
import {
  validateLocalDocuments,
  type LocalValidationResult
} from './validation';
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
  mount.innerHTML = appTemplate();

  const fileInput = query<HTMLInputElement>(mount, '#x509FileInput');
  const objectList = query<HTMLElement>(mount, '#x509ObjectList');
  const tree = query<HTMLElement>(mount, '#x509Tree');
  const detail = query<HTMLElement>(mount, '#x509Detail');
  const viewerMount = query<HTMLElement>(mount, '#x509DerViewer');
  const status = query<HTMLElement>(mount, '#x509Status');
  const operationLog = query<HTMLElement>(mount, '#x509OperationLog');
  const validation = query<HTMLElement>(mount, '#x509Validation');
  const crlSearch = query<HTMLInputElement>(mount, '#x509CrlSearch');
  const viewer = mountReadOnlyDerEditor(viewerMount);

  let documents: X509Document[] = [];
  let selectedDocument: X509Document | null = null;
  let selectedNode: X509TreeNode | null = null;
  let validationResults: LocalValidationResult[] = [];

  const loadMenuButton = query<HTMLButtonElement>(mount, '#x509LoadMenuButton');
  const saveMenuButton = query<HTMLButtonElement>(mount, '#x509SaveMenuButton');
  const loadMenu = query<HTMLElement>(mount, '#x509LoadMenu');
  const saveMenu = query<HTMLElement>(mount, '#x509SaveMenu');
  const aboutDialog = query<HTMLDialogElement>(mount, '#x509AboutDialog');

  loadMenuButton.addEventListener('click', () => toggleMenu(loadMenu, loadMenuButton, saveMenu, saveMenuButton));
  saveMenuButton.addEventListener('click', () => toggleMenu(saveMenu, saveMenuButton, loadMenu, loadMenuButton));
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
  crlSearch.addEventListener('input', renderTree);
  objectList.addEventListener('click', selectObjectFromEvent);
  objectList.addEventListener('keydown', activateOnKeyboard);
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
    if (!files) return;
    for (const file of files) {
      try {
        loadObject(new Uint8Array(await file.arrayBuffer()), file.name);
      } catch (error) {
        setStatus(`${file.name}: ${errorMessage(error)}`, true);
      }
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

  function loadObject(
    input: string | Uint8Array | ArrayBuffer | ArrayBufferView,
    sourceName?: string
  ): X509Document {
    const document = parseX509Object(input, { sourceName });
    documents = [...documents, document];
    selectedDocument = document;
    selectedNode = document.tree;
    validationResults = [];
    setStatus(`Loaded ${document.sourceName} as ${document.kind === 'certificate' ? 'a certificate' : 'a CRL'}.`);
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

  function selectObjectFromEvent(event: Event): void {
    const row = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-document-id]') : null;
    if (!row) return;
    selectedDocument = documents.find((document) => document.id === row.dataset.documentId) ?? null;
    selectedNode = selectedDocument?.tree ?? null;
    crlSearch.value = '';
    renderAll();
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
    renderObjects();
    renderTree();
    renderDetail();
    renderViewer();
    renderValidation();
    const hasSelection = Boolean(selectedDocument);
    query<HTMLButtonElement>(mount, '#x509SavePem').disabled = !hasSelection;
    query<HTMLButtonElement>(mount, '#x509SaveDer').disabled = !hasSelection;
    saveMenuButton.disabled = !hasSelection;
    query<HTMLButtonElement>(mount, '#x509Validate').disabled = documents.length === 0;
    query<HTMLButtonElement>(mount, '#x509Clear').disabled = documents.length === 0;
    crlSearch.hidden = selectedDocument?.kind !== 'crl';
  }

  function renderObjects(): void {
    objectList.innerHTML = documents.length === 0
      ? '<p class="x509-empty">Drop or load a certificate or CRL.</p>'
      : documents.map((document) => `
        <button class="x509-object${document.id === selectedDocument?.id ? ' selected' : ''}" type="button" data-document-id="${escapeHtml(document.id)}">
          <span class="x509-object-kind">${document.kind === 'certificate' ? 'CERT' : 'CRL'}</span>
          <span><strong>${escapeHtml(document.title)}</strong><small>${escapeHtml(document.sourceName)} · ${document.size.toLocaleString()} bytes</small></span>
        </button>`).join('');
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
    if (!selectedNode?.bytes) {
      viewer.close();
      return;
    }
    try {
      viewer.loadBytes(selectedNode.bytes, `${selectedNode.label} · read-only`);
      viewer.setEditable(false);
    } catch (error) {
      viewer.close();
      setStatus(`ASN.1 viewer: ${errorMessage(error)}`, true);
    }
  }

  function renderValidation(): void {
    if (validationResults.length === 0) {
      validation.innerHTML = '<p class="x509-empty">Run local validation after loading related certificates and CRLs.</p>';
      return;
    }
    validation.innerHTML = `<table><thead><tr><th>Object</th><th>Check</th><th>Status</th><th>Result</th></tr></thead><tbody>${validationResults.map((entry) => {
      const document = documents.find((candidate) => candidate.id === entry.documentId);
      return `<tr class="${entry.status}"><td>${escapeHtml(document?.sourceName ?? entry.documentId)}</td><td>${escapeHtml(entry.check)}</td><td>${escapeHtml(entry.status.toUpperCase())}</td><td>${escapeHtml(entry.summary)}</td></tr>`;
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

  function close(): void {
    closeMenus();
    documents = [];
    selectedDocument = null;
    selectedNode = null;
    validationResults = [];
    crlSearch.value = '';
    viewer.close();
    setStatus('All local documents were cleared.');
    renderAll();
  }

  function setStatus(message: string, isError = false): void {
    status.textContent = message;
    status.classList.toggle('error', isError);
    const entry = document.createElement('div');
    entry.className = `x509-log-entry${isError ? ' error' : ''}`;
    const timestamp = document.createElement('time');
    timestamp.dateTime = new Date().toISOString();
    timestamp.textContent = new Date().toLocaleTimeString();
    const operation = document.createElement('span');
    operation.textContent = isError ? 'error' : 'local';
    const detail = document.createElement('span');
    detail.textContent = message;
    entry.append(timestamp, operation, detail);
    operationLog.append(entry);
    operationLog.scrollTop = operationLog.scrollHeight;
  }

  function closeMenus(): void {
    loadMenu.hidden = true;
    saveMenu.hidden = true;
    loadMenuButton.setAttribute('aria-expanded', 'false');
    saveMenuButton.setAttribute('aria-expanded', 'false');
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

function appTemplate(): string {
  return `
    <main class="x509-shell">
      <header class="x509-toolbar">
        <strong>X.509 Gadgets</strong>
        <button id="x509About" type="button">About</button>
      </header>
      <section class="x509-workspace">
        <aside class="x509-browser" aria-label="Local documents">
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
            <input id="x509FileInput" type="file" accept=".cer,.crt,.der,.pem,.crl,application/pkix-cert,application/pkix-crl" multiple hidden />
          </nav>
          <section class="x509-browser-body">
            <section class="x509-objects">
              <h2>Documents</h2>
              <div id="x509ObjectList"></div>
            </section>
            <section class="x509-structure">
              <header><h2>Structure</h2><input id="x509CrlSearch" class="x509-search" type="search" aria-label="Filter revoked serials" placeholder="Filter revoked serials" hidden /></header>
              <div id="x509Tree"></div>
            </section>
          </section>
        </aside>
        <section class="x509-inspector" aria-label="Selected document">
          <section id="x509Detail" class="x509-detail" aria-label="Semantic details"></section>
          <div class="x509-viewer-divider" aria-hidden="true"></div>
          <section id="x509DerViewer" class="x509-viewer" aria-label="Read-only ASN.1 viewer"></section>
        </section>
      </section>
      <section class="x509-validation-panel">
        <header><strong>Local validation</strong><span><button id="x509Validate" type="button" disabled>Validate locally</button><button id="x509ClearValidation" type="button">Clear</button></span></header>
        <div id="x509Validation"></div>
      </section>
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

function toggleMenu(menu: HTMLElement, button: HTMLButtonElement, otherMenu: HTMLElement, otherButton: HTMLButtonElement): void {
  const shouldOpen = menu.hidden;
  otherMenu.hidden = true;
  otherButton.setAttribute('aria-expanded', 'false');
  menu.hidden = !shouldOpen;
  button.setAttribute('aria-expanded', String(shouldOpen));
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
