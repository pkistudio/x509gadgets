# X.509 Gadgets API Specification

## Core

`@pkistudio/x509gadgets` and `@pkistudio/x509gadgets/core` export input parsing,
format conversion, semantic document models, and DerEditor ASN.1 helpers.

The principal operation is `parseX509Object(input, options?)`, which returns an
`X509CertificateDocument` or `X509CrlDocument`.

### `parseX509Object(input, options?)`

`input` accepts a string, `Uint8Array`, `ArrayBuffer`, or another ArrayBuffer
view. `options.format` can force DER, BER, PEM, Base64, headerless PEM, or HEX.
`options.kind` can force `certificate` or `crl` when the surrounding protocol
already knows the object type.

Every document includes source metadata, original normalized bytes, PEM,
issuer, signature algorithm, extensions, and a semantic tree. Certificate
documents add subject, serial, validity, and public-key information. CRL
documents add update dates and revoked-certificate entries.

### Conversion helpers

- `toPem(documentOrBytes, kind?)`
- `X509GadgetsCore.toHex(bytes)`
- `X509GadgetsCore.toBase64(bytes)`

## Validation

`@pkistudio/x509gadgets/validation` exports `validateLocalDocuments(documents,
options?)`. It never retrieves missing issuers or revocation information.

Results use `ok`, `error`, `warning`, `info`, or `unsupported`. Issuer
candidates are matched by distinguished name and, when available, AKI/SKI.
Certificate and CRL signatures are verified through PKIjs and WebCrypto.

## Browser application

`@pkistudio/x509gadgets/app` exports `initX509Gadgets(options?)`. The returned
instance exposes loaded documents, selection, loading, validation, and close
operations.

The browser instance retains at most one current document. Calling
`loadObject()` again closes and replaces the previous document. Multi-document
relationship checks remain available through the UI-independent
`validateLocalDocuments(documents)` API.

The embedded DerEditor is initialized with the package OID Resolver and
`editable: false`. This avoids DerEditor's optional OID URL lookup and prevents
the host from depending on viewer DOM internals.

A window created by DerEditor's public **Send to** workflow is detected through
its documented same-origin transfer parameters and initialized with
`editable: true`. The transferred subtree is independent of the current X.509
document.

## Compatibility

Only exported TypeScript declarations and package entry points are stable.
DerEditor DOM details and PKIjs objects held internally by a document are not
part of the public contract.
