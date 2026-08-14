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
issuer, signature algorithm, extensions, a semantic tree, and `validdays`.
Certificate documents add subject, serial, validity, and public-key
information. CRL documents add update dates and revoked-certificate entries.

Issuer and certificate subject names are `X509DistinguishedNameView` objects:

```ts
type X509DistinguishedNameView = {
  value: string;
  rdns: string;
  encodings: string;
};
```

`value` is the display form of the name. `rdns` exposes the abstract
attribute-type structure while preserving RDN grouping: attributes in separate
RDNs are joined with `,`, and attributes in one multi-valued RDN are joined
with `+`. For example, `C,O,OU+OU,CN`.

`encodings` has the same grouping and exposes the lowercase ASN.1 value type,
for example
`printablestring,utf8string,ia5string+ia5string,utf8string`.

For certificates, `validdays` is `(notAfter - notBefore) / 86,400,000`. For
CRLs, it is `(nextUpdate - thisUpdate) / 86,400,000`, or `0` when `nextUpdate`
is absent. The result is rounded down with `Math.floor`, so it always represents
the number of complete days in the interval.

### Conversion helpers

- `toPem(documentOrBytes, kind?)`
- `toAbstractText(document)`
- `X509GadgetsCore.toHex(bytes)`
- `X509GadgetsCore.toBase64(bytes)`

### `toAbstractText(document)`

`toAbstractText` returns pretty-printed, deterministic JSON for comparing the
abstract characteristics of two documents. It does not include certificate
serial values, distinguished-name values, public-key bits, extension values,
validity timestamps, revocation timestamps, or signature bits.

Certificate abstraction properties are emitted in this order:

1. `signatureAlgorithm`: outer signature algorithm OID and DER-encoded
   parameter HEX
2. `tbsSignatureAlgorithm`: TBSCertificate signature algorithm OID and
   parameter HEX
3. `version`
4. `serialnumber`: the literal `serialnumber`
5. `issuer`: the literal `issuer`
6. `validdays`
7. `subject`: `rdns` and `encodings`
8. `subjectPublicKeyInfo`: algorithm OID and parameter HEX only
9. `extensions`: OID and `critical` only, sorted by OID text

CRL abstraction properties use the corresponding outer and TBSCertList
signature algorithms, version, literal issuer, `validdays`, and sorted CRL
extensions. They end with `revokecertificates`, an array sorted by serial-number
HEX. Each array element is an object containing `serialnumber`. When a CRL entry
has extensions, its object also contains an `extensions` array of OID strings
sorted by OID text. The `extensions` property is omitted when the entry has no
extensions.

Algorithm `parameters` includes the complete DER encoding in lowercase HEX;
for example, ASN.1 NULL is `0500`. An absent parameter is the empty string.
The two signature algorithm keys are intentionally distinct because duplicate
JSON object keys cannot be compared reliably.

## Validation

`@pkistudio/x509gadgets/validation` exports `validateLocalDocuments(documents,
options?)`, `verifyDocumentSignature(document, issuerCertificate)`, and
`findCertificateRevocation(crl, certificate)`. None of these operations
retrieves missing issuers or revocation information.

Results use `ok`, `error`, `warning`, `info`, or `unsupported`. Issuer
candidates are matched by distinguished name and, when available, AKI/SKI.
Certificate and CRL signatures are verified through PKIjs and WebCrypto.
`verifyDocumentSignature` uses only the explicitly supplied issuer
certificate's public key to verify the target certificate or CRL signature. It
does not build or validate a certification path and does not apply CA, key
usage, trust-anchor, or remote-retrieval policy.

`findCertificateRevocation` compares the supplied certificate serial number
with the supplied CRL's revoked entries. Its result identifies whether the
serial is present and includes structured details for the serial number,
revocation date, and every CRL-entry extension (OID, resolved name, critical
flag, and decoded display value). A present serial has `error` status; an absent
serial has `ok` status. The certificate issuer must equal the CRL issuer before
a serial match is considered applicable without qualification. Issuer mismatch
does not override the serial lookup: a present serial is reported as
`Yes (Certificate issuer does not match CRL issuer)`, and an absent serial as
`No (Certificate issuer does not match CRL issuer)`.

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
