export type X509ObjectKind = 'certificate' | 'crl';

export type X509Detail = {
  label: string;
  value: string;
};

export type X509TreeNodeKind =
  | 'document'
  | 'section'
  | 'field'
  | 'extension'
  | 'revoked-entry';

export type X509TreeNode = {
  id: string;
  kind: X509TreeNodeKind;
  label: string;
  value?: string;
  bytes?: Uint8Array;
  details?: X509Detail[];
  children: X509TreeNode[];
};

export type X509ExtensionView = {
  oid: string;
  name: string;
  critical: boolean;
  value: string;
  bytes: Uint8Array;
};

export type X509DistinguishedNameView = {
  value: string;
  rdns: string;
  encodings: string;
};

export type X509DocumentBase = {
  id: string;
  kind: X509ObjectKind;
  sourceName: string;
  format: string;
  title: string;
  size: number;
  loadedAt: Date;
  bytes: Uint8Array;
  pem: string;
  issuer: X509DistinguishedNameView;
  signatureAlgorithm: string;
  extensions: X509ExtensionView[];
  tree: X509TreeNode;
  validdays: number;
};

export type X509CertificateDocument = X509DocumentBase & {
  kind: 'certificate';
  subject: X509DistinguishedNameView;
  serialNumber: string;
  version: number;
  notBefore: Date;
  notAfter: Date;
  publicKeyAlgorithm: string;
};

export type X509RevokedEntry = {
  serialNumber: string;
  revocationDate: Date;
  extensions: X509ExtensionView[];
  bytes: Uint8Array;
};

export type X509CrlDocument = X509DocumentBase & {
  kind: 'crl';
  version: number;
  thisUpdate: Date;
  nextUpdate?: Date;
  revokedCertificates: X509RevokedEntry[];
};

export type X509Document = X509CertificateDocument | X509CrlDocument;
