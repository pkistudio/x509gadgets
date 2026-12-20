# Dependency Policy

## PkiStudio boundary

`@pkistudio/dereditor` is the only allowed runtime dependency whose package
name begins with `@pkistudio/`. It must be installed from npm at an exact
version and used only through exports declared by its `package.json`.

This includes static assets: X.509 Gadgets may import the published
`@pkistudio/dereditor/pkistudio.ico` and
`@pkistudio/dereditor/dereditor.ico` subpaths, but must not reach into
DerEditor's internal `app/static` directory for icons.

The project must not:

- depend on `@pkistudio/certgadgets` or `@pkistudio/pkistudiojs`;
- copy DerEditor implementation files into this repository;
- use Git URLs, submodules, workspace links, or unpublished DerEditor paths;
- check out another PkiStudio product repository in CI; or
- retrieve runtime code or OID data from a CDN or repository URL.

## General dependencies

PKIjs and ASN1js provide standards-oriented X.509 semantic models. Their use is
independent of the PkiStudio repository boundary. Exact direct dependency
versions and the npm lockfile make updates reviewable.

## Enforcement

Tests inspect `package.json`, source imports, CI workflows, and browser source.
Dependency updates must be isolated and validated through the normal review
process.

## Distribution tooling

The release workflow uses commit-pinned tooling from `pkistudio/managedrules`
after product validation. It packages only the tested site and offline
instructions. No other product checkout is needed for the build or tests.
