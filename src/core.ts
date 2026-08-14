import {
  Certificate,
  CertificateRevocationList,
  type AlgorithmIdentifier,
  type Extension,
  type RelativeDistinguishedNames,
  type RevokedCertificate
} from 'pkijs';
import {
  bytesToBase64,
  bytesToHex,
  derEditorVersion,
  parseDerEditorInput,
  resolveOid
} from './dereditor-adapter';
import { registerDocumentInternal, requireDocumentInternal } from './internal';
import type {
  X509CertificateDocument,
  X509CrlDocument,
  X509Detail,
  X509DistinguishedNameView,
  X509Document,
  X509ExtensionView,
  X509ObjectKind,
  X509RevokedEntry,
  X509TreeNode
} from './model';
import { X509GADGETS_VERSION } from './version';

export type ParseX509ObjectOptions = {
  sourceName?: string;
  format?: 'auto' | 'der' | 'ber' | 'pem' | 'base64' | 'headerless-pem' | 'hex';
  kind?: X509ObjectKind;
};

export type X509GadgetsCoreApi = {
  readonly version: string;
  readonly derEditorVersion: string;
  parseX509Object: typeof parseX509Object;
  toPem: typeof toPem;
  toAbstractText: typeof toAbstractText;
  toHex: typeof bytesToHex;
  toBase64: typeof bytesToBase64;
};

export const X509GadgetsCore: X509GadgetsCoreApi = {
  version: X509GADGETS_VERSION,
  derEditorVersion,
  parseX509Object,
  toPem,
  toAbstractText,
  toHex: bytesToHex,
  toBase64: bytesToBase64
};

export function parseX509Object(
  input: string | Uint8Array | ArrayBuffer | ArrayBufferView,
  options: ParseX509ObjectOptions = {}
): X509Document {
  const der = parseDerEditorInput(input, options.format ?? 'auto');
  const bytes = new Uint8Array(der.bytes);
  const hintedKind = options.kind ?? detectPemKind(typeof input === 'string' ? input : '');
  const kind = hintedKind ?? detectAsn1Kind(der);
  const sourceName = options.sourceName ?? (kind === 'certificate' ? 'certificate.der' : 'crl.der');
  const semantic = kind === 'certificate'
    ? Certificate.fromBER(copyArrayBuffer(bytes))
    : CertificateRevocationList.fromBER(copyArrayBuffer(bytes));
  const document = kind === 'certificate'
    ? createCertificateDocument(semantic as Certificate, der.format, bytes, sourceName)
    : createCrlDocument(semantic as CertificateRevocationList, der.format, bytes, sourceName);
  registerDocumentInternal(document, { der, semantic });
  return document;
}

export function toPem(documentOrBytes: X509Document | Uint8Array, kind?: X509ObjectKind): string {
  const bytes = documentOrBytes instanceof Uint8Array ? documentOrBytes : documentOrBytes.bytes;
  const resolvedKind = documentOrBytes instanceof Uint8Array ? kind : documentOrBytes.kind;
  if (!resolvedKind) throw new Error('Object kind is required when converting raw bytes to PEM.');
  const label = resolvedKind === 'certificate' ? 'CERTIFICATE' : 'X509 CRL';
  const base64 = bytesToBase64(bytes);
  const lines = base64.match(/.{1,64}/g) ?? [];
  return `-----BEGIN ${label}-----\n${lines.join('\n')}\n-----END ${label}-----\n`;
}

export function toAbstractText(document: X509Document): string {
  const semantic = requireDocumentInternal(document).semantic;
  const abstraction = document.kind === 'certificate'
    ? createCertificateAbstraction(document, requireCertificate(semantic))
    : createCrlAbstraction(document, requireCrl(semantic));
  return JSON.stringify(abstraction, null, 2);
}

function createCertificateAbstraction(document: X509CertificateDocument, certificate: Certificate): object {
  return {
    signatureAlgorithm: createAlgorithmAbstraction(certificate.signatureAlgorithm),
    tbsSignatureAlgorithm: createAlgorithmAbstraction(certificate.signature),
    version: document.version,
    serialnumber: 'serialnumber',
    issuer: 'issuer',
    validdays: document.validdays,
    subject: {
      rdns: document.subject.rdns,
      encodings: document.subject.encodings
    },
    subjectPublicKeyInfo: createAlgorithmAbstraction(certificate.subjectPublicKeyInfo.algorithm),
    extensions: createExtensionAbstractions(document.extensions)
  };
}

function createCrlAbstraction(document: X509CrlDocument, crl: CertificateRevocationList): object {
  return {
    signatureAlgorithm: createAlgorithmAbstraction(crl.signatureAlgorithm),
    tbsSignatureAlgorithm: createAlgorithmAbstraction(crl.signature),
    version: document.version,
    issuer: 'issuer',
    validdays: document.validdays,
    extensions: createExtensionAbstractions(document.extensions),
    revokecertificates: document.revokedCertificates
      .map((entry) => {
        const extensions = entry.extensions.map((extension) => extension.oid).sort(compareText);
        return extensions.length > 0
          ? { serialnumber: entry.serialNumber, extensions }
          : { serialnumber: entry.serialNumber };
      })
      .sort((left, right) => compareText(left.serialnumber, right.serialnumber))
  };
}

function createAlgorithmAbstraction(algorithm: AlgorithmIdentifier): { oid: string; parameters: string } {
  const parameters = algorithm.algorithmParams as { toBER?: (sizeOnly?: boolean) => ArrayBuffer } | undefined;
  return {
    oid: algorithm.algorithmId,
    parameters: parameters?.toBER ? bytesToHex(new Uint8Array(parameters.toBER(false))) : ''
  };
}

function createExtensionAbstractions(extensions: readonly X509ExtensionView[]): Array<{ oid: string; critical: boolean }> {
  return extensions
    .map(({ oid, critical }) => ({ oid, critical }))
    .sort((left, right) => compareText(left.oid, right.oid));
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function requireCertificate(semantic: Certificate | CertificateRevocationList): Certificate {
  if (!(semantic instanceof Certificate)) throw new Error('Certificate implementation is unavailable.');
  return semantic;
}

function requireCrl(semantic: Certificate | CertificateRevocationList): CertificateRevocationList {
  if (!(semantic instanceof CertificateRevocationList)) throw new Error('CRL implementation is unavailable.');
  return semantic;
}

function detectPemKind(text: string): X509ObjectKind | undefined {
  if (/-----BEGIN (?:X509 |X\.509 )?CRL-----/i.test(text)) return 'crl';
  if (/-----BEGIN (?:X509 )?CERTIFICATE-----/i.test(text)) return 'certificate';
  return undefined;
}

function detectAsn1Kind(der: ReturnType<typeof parseDerEditorInput>): X509ObjectKind {
  const root = der.nodes[0];
  const tbs = root?.children[0];
  if (!root || root.tagClass !== 0 || root.tagNumber !== 16 || root.children.length !== 3 || !tbs) {
    throw new Error('Input is not an X.509 Certificate or CertificateList structure.');
  }
  const children = tbs.children;
  let index = 0;
  if (children[index]?.tagClass === 2 && children[index]?.tagNumber === 0) index += 1;
  if (children[index]?.tagClass === 0 && children[index]?.tagNumber === 2) {
    const afterIssuer = children[index + 3];
    if (afterIssuer?.tagClass === 0 && afterIssuer.tagNumber === 16) return 'certificate';
  }
  index = children[0]?.tagClass === 0 && children[0]?.tagNumber === 2 ? 1 : 0;
  const thisUpdate = children[index + 2];
  if (thisUpdate?.tagClass === 0 && (thisUpdate.tagNumber === 23 || thisUpdate.tagNumber === 24)) return 'crl';
  throw new Error('Unable to distinguish an X.509 Certificate from a CertificateList.');
}

function createCertificateDocument(
  certificate: Certificate,
  format: string,
  bytes: Uint8Array,
  sourceName: string
): X509CertificateDocument {
  const subject = createDistinguishedNameView(certificate.subject);
  const issuer = createDistinguishedNameView(certificate.issuer);
  const serialNumber = integerHex(certificate.serialNumber);
  const validdays = daysBetween(certificate.notBefore.value, certificate.notAfter.value);
  const extensions = createExtensionViews(certificate.extensions ?? []);
  const fields: X509Detail[] = [
    { label: 'Version', value: `v${certificate.version + 1}` },
    { label: 'Serial Number', value: serialNumber },
    { label: 'Signature Algorithm (TBS)', value: algorithmName(certificate.signature.algorithmId) },
    { label: 'Issuer', value: issuer.value },
    { label: 'Not Before', value: formatDate(certificate.notBefore.value) },
    { label: 'Not After', value: formatDate(certificate.notAfter.value) },
    { label: 'Subject', value: subject.value },
    { label: 'Subject Public Key Info', value: algorithmName(certificate.subjectPublicKeyInfo.algorithm.algorithmId) },
    { label: 'Signature Algorithm', value: algorithmName(certificate.signatureAlgorithm.algorithmId) },
    {
      label: 'Signature Data',
      value: bytesToHex(new Uint8Array(certificate.signatureValue.valueBlock.valueHexView))
    }
  ];
  const document: X509CertificateDocument = {
    id: createId('certificate'),
    kind: 'certificate',
    sourceName,
    format,
    title: findCommonName(certificate.subject) || subject.value || sourceName,
    size: bytes.byteLength,
    loadedAt: new Date(),
    bytes,
    pem: toPem(bytes, 'certificate'),
    issuer,
    signatureAlgorithm: algorithmName(certificate.signatureAlgorithm.algorithmId),
    extensions,
    tree: emptyTree(),
    validdays,
    subject,
    serialNumber,
    version: certificate.version + 1,
    notBefore: certificate.notBefore.value,
    notAfter: certificate.notAfter.value,
    publicKeyAlgorithm: algorithmName(certificate.subjectPublicKeyInfo.algorithm.algorithmId)
  };
  document.tree = buildCertificateTree(document, certificate, fields);
  return document;
}

function createCrlDocument(
  crl: CertificateRevocationList,
  format: string,
  bytes: Uint8Array,
  sourceName: string
): X509CrlDocument {
  const issuer = createDistinguishedNameView(crl.issuer);
  const validdays = daysBetween(crl.thisUpdate.value, crl.nextUpdate?.value);
  const revokedCertificates = (crl.revokedCertificates ?? []).map(createRevokedEntry);
  const extensions = createExtensionViews(crl.crlExtensions?.extensions ?? []);
  const fields: X509Detail[] = [
    { label: 'Version', value: `v${crl.version + 1}` },
    { label: 'Signature Algorithm (TBS)', value: algorithmName(crl.signature.algorithmId) },
    { label: 'Issuer', value: issuer.value },
    { label: 'This Update', value: formatDate(crl.thisUpdate.value) },
    ...(crl.nextUpdate ? [{ label: 'Next Update', value: formatDate(crl.nextUpdate.value) }] : []),
    { label: 'Revoked Certificates', value: String(revokedCertificates.length) },
    { label: 'Signature Algorithm', value: algorithmName(crl.signatureAlgorithm.algorithmId) },
    {
      label: 'Signature Data',
      value: bytesToHex(new Uint8Array(crl.signatureValue.valueBlock.valueHexView))
    }
  ];
  const document: X509CrlDocument = {
    id: createId('crl'),
    kind: 'crl',
    sourceName,
    format,
    title: `${issuer.value || sourceName} CRL`,
    size: bytes.byteLength,
    loadedAt: new Date(),
    bytes,
    pem: toPem(bytes, 'crl'),
    issuer,
    signatureAlgorithm: algorithmName(crl.signatureAlgorithm.algorithmId),
    extensions,
    tree: emptyTree(),
    validdays,
    version: crl.version + 1,
    thisUpdate: crl.thisUpdate.value,
    nextUpdate: crl.nextUpdate?.value,
    revokedCertificates
  };
  document.tree = buildCrlTree(document, crl, fields);
  return document;
}

function buildCertificateTree(
  document: X509CertificateDocument,
  certificate: Certificate,
  fields: X509Detail[]
): X509TreeNode {
  const tbsBytes = new Uint8Array(certificate.tbsView);
  const fieldBytes: Record<string, Uint8Array> = {
    Version: tbsBytes,
    'Serial Number': berBytes(certificate.serialNumber),
    'Signature Algorithm (TBS)': schemaBytes(certificate.signature),
    Issuer: schemaBytes(certificate.issuer),
    'Not Before': schemaBytes(certificate.notBefore),
    'Not After': schemaBytes(certificate.notAfter),
    Subject: schemaBytes(certificate.subject),
    'Subject Public Key Info': schemaBytes(certificate.subjectPublicKeyInfo),
    'Signature Algorithm': schemaBytes(certificate.signatureAlgorithm),
    'Signature Data': berBytes(certificate.signatureValue)
  };
  const field = (label: string): X509TreeNode => {
    const detail = fields.find((candidate) => candidate.label === label);
    if (!detail) throw new Error(`Certificate tree field is unavailable: ${label}`);
    return fieldNode(detail.label, detail.value, fieldBytes[detail.label] ?? tbsBytes);
  };
  return {
    id: createId('node'),
    kind: 'document',
    label: document.title,
    value: 'Certificate',
    bytes: document.bytes,
    details: fields,
    children: [
      field('Version'),
      field('Serial Number'),
      field('Signature Algorithm (TBS)'),
      field('Issuer'),
      field('Not Before'),
      field('Not After'),
      field('Subject'),
      field('Subject Public Key Info'),
      extensionSection(document.extensions, certificateExtensionsBytes(document.bytes)),
      field('Signature Algorithm'),
      field('Signature Data')
    ]
  };
}

function certificateExtensionsBytes(certificateBytes: Uint8Array): Uint8Array {
  const parsed = parseDerEditorInput(certificateBytes, 'der');
  const tbsCertificate = parsed.nodes[0]?.children[0];
  const extensions = tbsCertificate?.children.find((node) => node.tagClass === 2 && node.tagNumber === 3);
  if (!extensions) return Uint8Array.of(0x30, 0x00);
  return certificateBytes.slice(extensions.start, extensions.end);
}

function buildCrlTree(document: X509CrlDocument, crl: CertificateRevocationList, fields: X509Detail[]): X509TreeNode {
  const tbsBytes = new Uint8Array(crl.tbsView);
  const fieldBytes: Record<string, Uint8Array> = {
    Version: tbsBytes,
    'Signature Algorithm (TBS)': schemaBytes(crl.signature),
    Issuer: schemaBytes(crl.issuer),
    'This Update': schemaBytes(crl.thisUpdate),
    'Next Update': crl.nextUpdate ? schemaBytes(crl.nextUpdate) : tbsBytes,
    'Revoked Certificates': crlRevokedCertificatesBytes(document.bytes),
    'Signature Algorithm': schemaBytes(crl.signatureAlgorithm),
    'Signature Data': berBytes(crl.signatureValue)
  };
  const revokedDetails = document.revokedCertificates.map((entry, index) => ({
    label: `CRL Entry ${index + 1}`,
    value: [
      `Serial Number: ${entry.serialNumber}`,
      `Revocation Date: ${formatDate(entry.revocationDate)}`,
      `Extensions: ${entry.extensions.length}`,
      ...entry.extensions.flatMap((extension, extensionIndex) => [
        `Extension ${extensionIndex + 1} OID: ${extension.oid}`,
        `Extension ${extensionIndex + 1} Name: ${extension.name}`,
        `Extension ${extensionIndex + 1} Critical: ${extension.critical ? 'Yes' : 'No'}`,
        `Extension ${extensionIndex + 1} Value: ${extension.value}`
      ])
    ].join('\n')
  }));
  const field = (label: string): X509TreeNode => {
    const detail = fields.find((candidate) => candidate.label === label);
    if (!detail) throw new Error(`CRL tree field is unavailable: ${label}`);
    return fieldNode(detail.label, detail.value, fieldBytes[detail.label] ?? tbsBytes);
  };
  const revokedCertificatesNode: X509TreeNode = {
    id: createId('node'),
    kind: 'section',
    label: 'Revoked Certificates',
    value: String(document.revokedCertificates.length),
    bytes: fieldBytes['Revoked Certificates'],
    details: revokedDetails,
    children: []
  };
  return {
    id: createId('node'),
    kind: 'document',
    label: document.title,
    value: 'CRL',
    bytes: document.bytes,
    details: fields,
    children: [
      field('Version'),
      field('Signature Algorithm (TBS)'),
      field('Issuer'),
      field('This Update'),
      ...(crl.nextUpdate ? [field('Next Update')] : []),
      revokedCertificatesNode,
      extensionSection(document.extensions, tbsBytes),
      field('Signature Algorithm'),
      field('Signature Data')
    ]
  };
}

function crlRevokedCertificatesBytes(crlBytes: Uint8Array): Uint8Array {
  const parsed = parseDerEditorInput(crlBytes, 'der');
  const tbsCertList = parsed.nodes[0]?.children[0];
  if (!tbsCertList) return Uint8Array.of(0x30, 0x00);
  let index = tbsCertList.children[0]?.tagClass === 0 && tbsCertList.children[0]?.tagNumber === 2 ? 1 : 0;
  index += 3;
  const possibleNextUpdate = tbsCertList.children[index];
  if (possibleNextUpdate?.tagClass === 0 && (possibleNextUpdate.tagNumber === 23 || possibleNextUpdate.tagNumber === 24)) {
    index += 1;
  }
  const revokedCertificates = tbsCertList.children[index];
  if (revokedCertificates?.tagClass !== 0 || revokedCertificates.tagNumber !== 16) return Uint8Array.of(0x30, 0x00);
  return crlBytes.slice(revokedCertificates.start, revokedCertificates.end);
}

function createRevokedEntry(entry: RevokedCertificate): X509RevokedEntry {
  return {
    serialNumber: integerHex(entry.userCertificate),
    revocationDate: entry.revocationDate.value,
    extensions: createExtensionViews(entry.crlEntryExtensions?.extensions ?? []),
    bytes: schemaBytes(entry)
  };
}

function createExtensionViews(extensions: Extension[]): X509ExtensionView[] {
  return extensions.map((extension) => ({
    oid: extension.extnID,
    name: resolveOid(extension.extnID),
    critical: extension.critical,
    value: describeExtension(extension),
    bytes: schemaBytes(extension)
  }));
}

function describeExtension(extension: Extension): string {
  const parsed = extension.parsedValue;
  if (!parsed) return bytesToHex(new Uint8Array(extension.extnValue.valueBlock.valueHexView));
  try {
    const json = 'toJSON' in parsed && typeof parsed.toJSON === 'function' ? parsed.toJSON() : parsed;
    const text = JSON.stringify(json, jsonReplacer);
    return text.length > 900 ? `${text.slice(0, 897)}...` : text;
  } catch {
    return bytesToHex(new Uint8Array(extension.extnValue.valueBlock.valueHexView));
  }
}

function jsonReplacer(key: string, value: unknown): unknown {
  if (/valueHex|valueBeforeDecode|tbs/i.test(key) && typeof value === 'string' && value.length > 160) {
    return `${value.slice(0, 157)}...`;
  }
  return value;
}

function extensionSection(extensions: X509ExtensionView[], bytes: Uint8Array): X509TreeNode {
  return {
    id: createId('node'),
    kind: 'section',
    label: `Extensions (${extensions.length})`,
    bytes,
    children: extensions.map(extensionNode)
  };
}

function extensionNode(extension: X509ExtensionView): X509TreeNode {
  return {
    id: createId('node'),
    kind: 'extension',
    label: extension.name,
    value: extension.critical ? `${extension.oid} · critical` : extension.oid,
    bytes: extension.bytes,
    details: [
      { label: 'OID', value: extension.oid },
      { label: 'Critical', value: extension.critical ? 'Yes' : 'No' },
      { label: 'Value', value: extension.value }
    ],
    children: []
  };
}

function fieldNode(label: string, value: string, bytes?: Uint8Array): X509TreeNode {
  return { id: createId('node'), kind: 'field', label, value, bytes, details: [{ label, value }], children: [] };
}

function emptyTree(): X509TreeNode {
  return { id: '', kind: 'document', label: '', children: [] };
}

function formatRdn(rdn: RelativeDistinguishedNames): string {
  return rdn.typesAndValues.map((attribute) => {
    const valueBlock = attribute.value.valueBlock as unknown as { value?: unknown; valueHexView?: Uint8Array };
    const rawValue = typeof valueBlock.value === 'string'
      ? valueBlock.value
      : valueBlock.value !== undefined
        ? String(valueBlock.value)
        : bytesToHex(new Uint8Array(valueBlock.valueHexView ?? []));
    return `${shortOid(attribute.type)}=${rawValue}`;
  }).join(', ');
}

type Asn1NodeView = {
  idBlock?: { tagClass?: number; tagNumber?: number };
  valueBlock?: { value?: unknown[] };
};

function createDistinguishedNameView(rdn: RelativeDistinguishedNames): X509DistinguishedNameView {
  const schema = rdn.toSchema() as unknown as Asn1NodeView;
  const groups = asn1Children(schema).map(asn1Children).filter((group) => group.length > 0);
  const rdns: string[] = [];
  const encodings: string[] = [];
  let attributeIndex = 0;

  for (const group of groups) {
    const rdnNames: string[] = [];
    const rdnEncodings: string[] = [];
    for (const attributeNode of group) {
      const attribute = rdn.typesAndValues[attributeIndex++];
      if (!attribute) continue;
      const valueNode = asn1Children(attributeNode)[1]
        ?? attribute.value as unknown as Asn1NodeView;
      rdnNames.push(shortOid(attribute.type));
      rdnEncodings.push(asn1EncodingName(valueNode));
    }
    if (rdnNames.length > 0) {
      rdns.push(rdnNames.join('+'));
      encodings.push(rdnEncodings.join('+'));
    }
  }

  for (const attribute of rdn.typesAndValues.slice(attributeIndex)) {
    rdns.push(shortOid(attribute.type));
    encodings.push(asn1EncodingName(attribute.value as unknown as Asn1NodeView));
  }

  return {
    value: formatRdn(rdn),
    rdns: rdns.join(','),
    encodings: encodings.join(',')
  };
}

function asn1Children(node: Asn1NodeView): Asn1NodeView[] {
  return Array.isArray(node.valueBlock?.value)
    ? node.valueBlock.value as Asn1NodeView[]
    : [];
}

function asn1EncodingName(node: Asn1NodeView): string {
  if (node.idBlock?.tagClass !== 1) return 'unknown';
  const names: Readonly<Record<number, string>> = {
    12: 'utf8string',
    18: 'numericstring',
    19: 'printablestring',
    20: 'teletexstring',
    21: 'videotexstring',
    22: 'ia5string',
    25: 'graphicstring',
    26: 'visiblestring',
    27: 'generalstring',
    28: 'universalstring',
    29: 'characterstring',
    30: 'bmpstring'
  };
  return names[node.idBlock.tagNumber ?? -1] ?? `universal-${node.idBlock.tagNumber ?? 'unknown'}`;
}

function findCommonName(rdn: RelativeDistinguishedNames): string {
  const commonName = rdn.typesAndValues.find((attribute) => attribute.type === '2.5.4.3');
  const value = commonName?.value.valueBlock as unknown as { value?: unknown } | undefined;
  return typeof value?.value === 'string' ? value.value : '';
}

function shortOid(oid: string): string {
  const names: Record<string, string> = {
    '2.5.4.3': 'CN',
    '2.5.4.6': 'C',
    '2.5.4.7': 'L',
    '2.5.4.8': 'ST',
    '2.5.4.10': 'O',
    '2.5.4.11': 'OU',
    '1.2.840.113549.1.9.1': 'emailAddress'
  };
  return names[oid] ?? resolveOid(oid);
}

function algorithmName(oid: string): string {
  return `${resolveOid(oid)} (${oid})`;
}

function integerHex(integer: { valueBlock: { valueHexView: ArrayBufferView } }): string {
  return bytesToHex(new Uint8Array(
    integer.valueBlock.valueHexView.buffer,
    integer.valueBlock.valueHexView.byteOffset,
    integer.valueBlock.valueHexView.byteLength
  )).replace(/^00(?=[0-9a-f])/, '').toUpperCase();
}

function schemaBytes(value: { toSchema: (...args: never[]) => { toBER: (sizeOnly?: boolean) => ArrayBuffer } }): Uint8Array {
  return new Uint8Array(value.toSchema().toBER(false));
}

function berBytes(value: { toBER: (sizeOnly?: boolean) => ArrayBuffer }): Uint8Array {
  return new Uint8Array(value.toBER(false));
}

function formatDate(date: Date): string {
  return Number.isNaN(date.getTime()) ? 'Invalid date' : date.toISOString();
}

function daysBetween(start: Date, end?: Date): number {
  return end ? Math.floor((end.getTime() - start.getTime()) / 86_400_000) : 0;
}

function createId(prefix: string): string {
  return `${prefix}-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`}`;
}

function copyArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return Uint8Array.from(bytes).buffer;
}

export type {
  X509CertificateDocument,
  X509CrlDocument,
  X509Detail,
  X509DistinguishedNameView,
  X509Document,
  X509ExtensionView,
  X509ObjectKind,
  X509RevokedEntry,
  X509TreeNode
} from './model';
