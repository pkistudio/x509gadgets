# X.509 Gadgets Feature Specification

## Scope

X.509 Gadgets loads X.509 certificates and CRLs supplied by the user. Both
object types support input decoding, semantic inspection, ASN.1 inspection,
abstract-text export, regular export, and local validation.

Supported representations are DER/BER bytes, PEM, headerless Base64, and HEX.

## Certificate behavior

The application shows version, serial number, issuer, subject, validity,
validity length in days, signature algorithm, public-key algorithm, extensions,
and signature value. The Core model also exposes subject and issuer RDN type
order, multi-valued RDN grouping, and ASN.1 string encodings as abstraction
values.

## CRL behavior

The application shows version, issuer, thisUpdate, nextUpdate, update-window
length in days, signature algorithm, CRL extensions, and revoked-certificate
entries. The Core model exposes the issuer RDN type order, grouping, and ASN.1
string encodings as abstraction values. Each revoked entry shows its serial
number, revocation date, and entry extensions.

The UI renders at most 250 revoked entries at a time and provides serial/date
filtering before rendering. The complete parsed entry collection remains
available through the Core document model.

## Shared ASN.1 behavior

The complete object and selectable semantic substructures can be opened in an
embedded read-only DerEditor viewer.

## Browser layout

The browser application uses a light desktop investigation layout inspired by
the Certificate Gadgets viewer: document actions and navigation are grouped on
the left, semantic details and the read-only ASN.1 viewer share the main work
area, and local validation plus operation status remain in separate lower
panels. This is an independent implementation and does not consume Certificate
Gadgets source, styles, assets, or packages.

Certificates and CRLs use the same menus, single current-document structure
tree, details, viewer, validation table, and export workflow. Loading another
object closes and replaces the current object. On narrow screens the panels
stack vertically without changing document behavior.

The certificate structure tree uses English labels and shows, in order:
Version, Serial Number, Signature Algorithm (TBS), Issuer, Not Before, Not
After, Subject, Subject Public Key Info, Extensions, Signature Algorithm, and
Signature Data. Extension children retain their order from the encoded
certificate. Selecting the Extensions section sends only that encoded ASN.1
substructure, rather than the full TBSCertificate, to the lower read-only
viewer.

The CRL structure tree also uses English labels and shows, in order: Version,
Signature Algorithm (TBS), Issuer, This Update, optional Next Update, Revoked
Certificates, Extensions, Signature Algorithm, and Signature Data. Revoked
Certificates is present even when empty and displays its entry count. Selecting
it shows every CRL-entry detail in the upper pane and only the encoded
revokedCertificates ASN.1 sequence in the lower viewer. CRL extensions retain
their encoded order. Individual CRL entries are not expanded beneath Revoked
Certificates in the structure tree.

On desktop-sized screens, accessible pointer- and keyboard-operated separators
resize the structure/inspector width, semantic/ASN.1 height, workspace/local
validation height, and local validation/operation-log height. Each pane keeps a
minimum usable size. The separators are removed from the narrow-screen stacked
layout and standalone DerEditor transfer view.

The embedded ASN.1 viewer scrolls within its lower inspector pane when a
certificate or CRL tree is taller or wider than the resized pane.

The left document menu includes **Tools > Send to** actions that copy the
current document to the local clipboard as PEM, lowercase HEX, or deterministic
Abstract Text JSON. These actions are disabled when no document is selected and
report clipboard success or failure in the local operation log.

The **Tools > Verify with Issuer Cert from** submenu accepts a local issuer
certificate from a file dialog or from PEM/HEX clipboard text. It retains the
current certificate or CRL, verifies only its cryptographic signature with the
supplied certificate's public key, and reports the result in both Local
validation and the operation log. File-dialog cancellation performs no action.

When the current document is a CRL, **Tools > Find SerialNumber of Cert from**
accepts a certificate from a file dialog or PEM/HEX clipboard text. It retains
the current CRL, checks the certificate serial against its revoked entries, and
reports the result in Local validation and the operation log. A matching entry
shows the serial number, revocation date, and CRL-entry extension information.
When the certificate issuer differs from the CRL issuer, the Revoked value is
shown with an issuer-mismatch annotation. A serial that occurs in the CRL is
still shown as `Yes`; an absent serial is shown as `No`.
The submenu is hidden for certificates, and file-dialog cancellation performs
no action.

Every semantic tree item supplies an ASN.1 representation to the embedded
read-only DerEditor. DerEditor's **Send to > New Window** action opens the
selected ASN.1 subtree in a standalone editable DerEditor view within the same
local origin, where normal DerEditor edit and save actions are available.

The normal X.509 Gadgets tab uses the published
`@pkistudio/dereditor/pkistudio.ico` package asset. Standalone DerEditor
transfer tabs use the separately published
`@pkistudio/dereditor/dereditor.ico` package asset.

## Abstract text

The Core API can produce deterministic JSON that describes certificate and CRL
abstract characteristics without identity values, key material, signature bits,
timestamps, or extension values. Algorithm parameters remain represented as
DER HEX because their encoding is part of the algorithm abstraction. Extension
OIDs and revoked-certificate objects are sorted so semantically equivalent
input ordering does not change the output text. A revoked-certificate object
contains its serial number and, when present, a sorted array of CRL-entry
extension OIDs.

## Local validation

Validation uses only the current browser document or documents explicitly
passed to the reusable Validation API. It covers validity dates, CRL update
dates, issuer matching, signature checks when a local issuer certificate is
available, and CRL serial-number lookup.

## Network boundary

X.509 Gadgets performs no network validation or document retrieval. URLs found
inside a certificate or CRL are inert document values. The production HTML
sets `connect-src 'none'` as a defense-in-depth control.

Static JavaScript, CSS, and locally packaged OID names are application assets,
not document retrieval. No CDN dependency is used.

The browser acceptance suite loads certificate and CRL fixtures, exercises CRL
filtering, performs local validation and export, verifies that DerEditor is
read-only, and fails on unexpected external requests or browser errors.

## Initial compatibility limits

- Delta CRL and indirect CRL extensions are displayed, but base/delta merging
  and indirect-issuer path processing are not performed automatically.
- Signature algorithms unsupported by the active WebCrypto implementation are
  reported as `unsupported` rather than invalid.
- Trust anchors are user-supplied local certificates; the application does not
  read an operating-system trust store.
