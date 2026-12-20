# X.509 Gadgets

X.509 Gadgets is a local-only browser application and reusable TypeScript API
for inspecting X.509 certificates and certificate revocation lists (CRLs).

Current version: 0.2.2

All certificate and CRL processing stays in the browser. Distribution-point,
AIA, and OCSP URLs are displayed as inert document data; the application does
not retrieve them. The production page also sets `connect-src 'none'`.

## Features

- Load certificates and CRLs from DER, PEM, Base64, or HEX input.
- Inspect certificate fields, extensions, public keys, and signatures.
- Inspect CRL metadata, extensions, revoked entries, dates, and reason codes.
- View the complete object or selected substructures in a read-only DerEditor.
- Match locally loaded certificates and CRLs and perform local signature and
  revocation checks.
- Use the Core and Validation APIs independently from the browser UI.

## Install

```sh
npm install @pkistudio/x509gadgets
```

The only runtime dependency on another PkiStudio package is the published
`@pkistudio/dereditor` npm package. X.509 Gadgets does not consume source,
assets, Git branches or unpublished APIs from another product repository.
The [distribution workflow](docs/deployment.md) uses pinned PKI Studio tooling
to verify Pages and publish a GitHub Release on version increases.

## Core API

```ts
import { parseX509Object, toAbstractText } from '@pkistudio/x509gadgets';

const object = parseX509Object(await file.arrayBuffer(), {
  sourceName: file.name
});

// Stable JSON containing abstract characteristics rather than document values.
console.log(toAbstractText(object));

if (object.kind === 'certificate') {
  console.log(object.subject.value, object.serialNumber);
  console.log(object.subject.rdns, object.subject.encodings, object.validdays);
} else {
  console.log(object.issuer.value, object.revokedCertificates.length);
  console.log(object.issuer.rdns, object.issuer.encodings, object.validdays);
}
```

## Local validation

```ts
import {
  findCertificateRevocation,
  validateLocalDocuments
} from '@pkistudio/x509gadgets/validation';

const results = await validateLocalDocuments([issuer, certificate, crl]);
const revocationResult = findCertificateRevocation(crl, certificate);
```

Only supplied objects participate in validation. A missing issuer or CRL is
reported as local information and never triggers retrieval.

## Browser app

```ts
import { initX509Gadgets } from '@pkistudio/x509gadgets/app';
import '@pkistudio/x509gadgets/styles.css';

const app = initX509Gadgets({ mount: '#app' });
app.loadObject(certificateBytes, 'certificate.der');
```

The same production build is deployed to GitHub Pages after validation on
`main`. The first deployment requires the repository's Pages source to be set
to **GitHub Actions**; see [the deployment guide](docs/deployment.md).

## Development

```sh
npm install
npm test
npm run check
npm run build
npm run test:e2e:install
npm run test:e2e
npm run pack:dry-run
```

Use `npm run dev` during development or `npm run preview` to test the production
build locally. Install the Chromium test browser once, then use
`npm run verify:browser` to rebuild and run the browser acceptance suite.

See [the feature specification](docs/feature-specification.md),
[API specification](docs/api-specification.md), and
[dependency policy](docs/dependency-policy.md) for the stable boundaries. The
[user guide](docs/user-guide.md) describes certificate and CRL workflows, and
[deployment guide](docs/deployment.md) covers the static Pages release. See the
[release process](docs/release-process.md), [npm publishing guide](docs/npm-publishing.md),
and [GitHub prerequisites](docs/github-prerequisites.md) for distribution setup.

## License

MIT
