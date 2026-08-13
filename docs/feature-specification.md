# X.509 Gadgets Feature Specification

## Scope

X.509 Gadgets loads X.509 certificates and CRLs supplied by the user. Both
object types support input decoding, semantic inspection, ASN.1 inspection,
export, and local validation.

Supported representations are DER/BER bytes, PEM, headerless Base64, and HEX.

## Certificate behavior

The application shows version, serial number, issuer, subject, validity,
signature algorithm, public-key algorithm, extensions, and signature value.

## CRL behavior

The application shows version, issuer, thisUpdate, nextUpdate, signature
algorithm, CRL extensions, and revoked-certificate entries. Each revoked entry
shows its serial number, revocation date, and entry extensions.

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

Every semantic tree item supplies an ASN.1 representation to the embedded
read-only DerEditor. DerEditor's **Send to > New Window** action opens the
selected ASN.1 subtree in a standalone editable DerEditor view within the same
local origin, where normal DerEditor edit and save actions are available.

The normal X.509 Gadgets tab uses the published
`@pkistudio/dereditor/pkistudio.ico` package asset. A dedicated icon for the
standalone DerEditor transfer tab remains unset until DerEditor publishes that
icon through a stable package export.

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
