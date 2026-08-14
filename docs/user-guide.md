# X.509 Gadgets User Guide

## Loading objects

Use **Load > from files**, drag files onto the application, or use **Load >
from clipboard** for PEM, Base64, or HEX text. Multiple certificate and CRL
input formats use the same local workflow. Loading another file closes and
replaces the current document.

The left pane shows the current certificate or CRL as one semantic structure
tree. Selecting any item opens its details and a read-only ASN.1 representation.
In the ASN.1 tree, select a node icon and choose **Send to > New Window** to
open that subtree in a standalone editable DerEditor tab. Editing and saving in
that tab do not modify the certificate or CRL held by the X.509 Gadgets tab.
The main tab uses the PkiStudio icon, while transferred editor tabs use the
DerEditor icon.

On desktop-sized screens, drag the separators between the structure and
inspector panes, semantic details and ASN.1 viewer, workspace and local
validation, or local validation and operation log to resize them. A focused
separator also accepts arrow keys in its resize direction; **Home** selects the
minimum size and **End** the maximum. On narrow screens the panes return to the
fixed vertical layout so they remain reachable without horizontal scrolling.

## Certificates

The Structure pane lists Version, Serial Number, Signature Algorithm (TBS),
Issuer, Not Before, Not After, Subject, Subject Public Key Info, Extensions,
Signature Algorithm, and Signature Data in that order. Extensions retain their
encoded certificate order. Labels remain English; certificate values are shown
as encoded, including Japanese text. URLs in extension values are display-only
text. Selecting **Extensions** displays only that ASN.1 section in the lower
viewer.

## CRLs

The Structure pane lists Version, Signature Algorithm (TBS), Issuer, This
Update, optional Next Update, Revoked Certificates, Extensions, Signature
Algorithm, and Signature Data in that order. The revoked-certificate entry is
always present and shows its count, including zero. Selecting it displays each
CRL entry's serial number, revocation date, and entry extensions in the upper
pane, and only the revokedCertificates ASN.1 sequence in the lower viewer. CRL
entries are not shown as child rows in the Structure pane. CRL extensions
retain their encoded order. Labels remain English; CRL values are shown as
encoded, including Japanese text.

## Local validation

Choose **Validate locally** to run checks that can be completed from the current
certificate or CRL. Date and update-window checks run directly. Checks that
require a separate issuer, certificate, or CRL report the missing local input;
they never retrieve it.

An informational result means required local input is absent. It does not cause
the application to retrieve that input.

## Saving

Use **Save > as PEM** or **Save > as DER** to export the selected object. Export
uses a local browser Blob and does not upload the data. The lower operation log
records local loads, validation, export, and error messages without retaining
document contents outside the page session.

Use **Tools > Send to** to copy the selected document to the local clipboard as
PEM, lowercase HEX, or deterministic Abstract Text JSON. Clipboard operations do
not upload the document. The browser may require clipboard permission, and a
denied write is reported in the status and operation log.

Use **Tools > Verify with Issuer Cert from > File** to choose an issuer
certificate with the browser file dialog, or choose **Clipboard** to read an
issuer certificate encoded as PEM or HEX. Cancelling the file dialog leaves the
current document and validation results unchanged. After a certificate is
read, X.509 Gadgets verifies only the current certificate or CRL signature with
that certificate's public key; it does not perform certification-path or trust
validation. The result appears in **Local validation** and the operation log,
and the issuer certificate does not replace the current document.

When a CRL is loaded, use **Tools > Find SerialNumber of Cert from > File** to
choose the certificate whose revocation status you want to inspect, or choose
**Clipboard** to read it as PEM or HEX. X.509 Gadgets compares that
certificate's serial number with the loaded CRL without replacing the CRL. The
Local validation result shows the serial number and, for a matching revoked
entry, its revocation date and CRL-entry extensions. The operation is also
recorded in the operation log. If the certificate issuer does not match the CRL
issuer, **Revoked** includes `(Certificate issuer does not match CRL issuer)`
after `Yes` or `No`. A matching serial remains `Yes` even when issuers differ.
Cancelling the file dialog performs no lookup.
