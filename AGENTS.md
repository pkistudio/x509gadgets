# Project Guidelines

## Project overview

X.509 Gadgets is a local-only browser application and reusable TypeScript API
for inspecting X.509 certificates and CRLs.

## Architecture

- Keep all document processing client-side.
- Do not implement remote AIA, OCSP, CRL, or generic HTTP retrieval.
- The only allowed dependency on another PkiStudio package is the published,
  version-pinned `@pkistudio/dereditor` npm package.
- Consume only DerEditor package exports. Do not copy its source, import its
  internal paths, use a Git dependency, or checkout its repository in CI.
- Keep DerEditor interoperability in `src/dereditor-adapter.ts`.
- Keep reusable parsing in `src/core.ts`, local checks in `src/validation.ts`,
  and DOM behavior in `src/app.ts`.
- Certificate and CRL documents are equal, first-class inputs.

## Development commands

Run before handing off code changes:

```sh
npm test
npm run check
npm run build
npm run test:e2e
npm run pack:dry-run
```

Run `npm run test:e2e:install` once on a new development machine before the
browser suite. Build the production output before running E2E tests.

## Conventions

- Keep network-resource URLs inert and render them as untrusted text.
- Preserve strict TypeScript checks.
- Add focused certificate and CRL fixtures for behavior changes.
- Update specifications when public behavior or dependency boundaries change.
