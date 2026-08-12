# GitHub Pages Deployment

## Deployment model

The `GitHub Pages` workflow builds the application on pushes to `main` and on
manual dispatch. It runs the dependency audit, unit and policy tests, strict
TypeScript checks, production build, and Chromium acceptance suite before it
uploads `dist` as the Pages artifact.

The deploy job receives only that validated artifact. The workflow grants
read-only repository contents plus the `pages: write` and `id-token: write`
permissions required by GitHub Pages. It does not publish an npm package or a
GitHub release.

## First deployment

An administrator must select **Settings > Pages > Build and deployment >
Source > GitHub Actions** once for this repository. The standard workflow token
cannot enable Pages for a repository where Pages has never been configured.
After that setting is saved, merge to `main` or manually run the `GitHub Pages`
workflow.

The expected project site is `https://pkistudio.github.io/x509gadgets/`.
Relative asset paths in the Vite build allow the same `dist` directory to work
under this repository subpath and in local preview.

## Local verification

```sh
npm install
npm run test:e2e:install
npm test
npm run check
npm run verify:browser
npm run pack:dry-run
```

The deployment also checks the production Content Security Policy for
`connect-src 'none'` and rejects remote transport primitives in the
application entry modules.
