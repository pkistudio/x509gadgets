# X.509 Gadgets User Guide

## Loading objects

Use **Load > from files**, drag files onto the application, or use **Load >
from clipboard** for PEM, Base64, or HEX text. Multiple certificate and CRL
files can be loaded into the same local session.

The Objects pane marks each item as `CERT` or `CRL`. Selecting an object opens
its semantic structure, details, and complete read-only ASN.1 representation.

## Certificates

Certificate fields include identity names, serial number, validity, public-key
algorithm, signature algorithm, and extensions. URLs in extension values are
display-only text.

## CRLs

CRLs show their issuer, update window, signature, CRL extensions, and revoked
entries. Use the filter above the Structure pane to find a serial number in the
currently rendered CRL entry set.

## Local validation

Load issuer certificates, target certificates, and CRLs, then choose
**Validate locally**. The application checks dates, selects issuer certificates
using local names and key identifiers, verifies supported signatures, and
looks up certificate serial numbers in matching local CRLs.

An informational result means required local input is absent. It does not cause
the application to retrieve that input.

## Saving

Use **Save > as PEM** or **Save > as DER** to export the selected object. Export
uses a local browser Blob and does not upload the data. The lower operation log
records local loads, validation, export, and error messages without retaining
document contents outside the page session.
