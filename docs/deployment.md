# GitHub Pages Deployment

## Deployment model

`npm-publish.yml` calls `pages.yml` to validate pull requests without publishing. Pushes
to `main` and manual Pages runs on `main` deploy the validated site. The build job installs from the lockfile, audits
dependencies, runs unit and abstraction tests, performs strict TypeScript checking,
builds the production application, runs the Chromium acceptance suite, checks
the npm package contents, and verifies the local-only Content Security Policy.

Only the validated `dist` directory is uploaded as the Pages artifact. The
deploy job publishes that artifact to the `github-pages` environment, downloads
every public file, and compares it byte-for-byte with the retained build output.
The expected site is:

```text
https://pkistudio.github.io/x509gadgets/
```

After verifying that exact commit, a version increase on `main` publishes
the GitHub Release, verifies its downloads and publishes the tested npm
package. The same version deploys Pages only.
See [release instructions](release-process.md).

## Repository setup

An administrator must open **Settings → Pages → Build and deployment** and set
**Source** to **GitHub Actions**. Do not create a `gh-pages` branch.

Under **Settings → Environments**, confirm an environment named exactly
`github-pages` exists. Configure it to allow only `main`, with no required
reviewers, wait timer, custom protection rules, secrets, or variables. The
deployment job uses `contents: read`, `pages: write`, and `id-token: write`.

The repository is currently configured for Actions-based Pages and HTTPS, but
these administrator settings must be preserved if the repository is moved or
recreated.

## Local verification

```sh
npm ci
npm run test:e2e:install
npm test
npm run check
npm run build
npm run test:e2e
npm run pack:dry-run
```

Relative Vite asset paths allow the same `dist` directory to run under the
repository subpath and in local preview.

GitHub documents the required artifact/deploy job model in
[Using custom workflows with GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)
and the source setting in
[Configuring a publishing source](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).
