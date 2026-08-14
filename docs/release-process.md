# GitHub Release Process

## Release boundary

GitHub Releases are manual. A push, pull request, merge, or Pages deployment
does not create a tag or Release. `.github/workflows/release.yml` requires the
operator to type `RELEASE` and releases only the current default-branch commit.

The workflow requires a successful GitHub Pages deployment for the exact commit
being released. It then validates version metadata and package contents, creates
an annotated numeric tag such as `0.1.0`, and creates a published stable GitHub
Release with the same version-only title and an empty description. It does not
publish to npm; npm publication is a separate workflow.

## Version preparation

All version metadata must be merged before dispatch. Prepare a release version
on a normal branch and include these changes in the release pull request:

```sh
npm run release:prepare -- 0.1.1
npm test
npm run check
npm run build
npm run test:e2e
npm run pack:dry-run
git diff --check
```

The preparation script synchronizes `package.json`, `package-lock.json`, the
fallback API version in `src/version.ts`, and the README version marker. The
Release workflow runs the same transformation and rejects the release if it
would change the merged checkout.

For the first release, an omitted version resolves to `0.1.0`. For later
releases, an omitted version increments the latest stable GitHub Release using
the selected `patch`, `minor`, or `major` increment. An explicit version must be
strictly newer and must use `X.Y.Z` without a `v` prefix.

## Creating a GitHub Release

1. Merge the version-preparation pull request.
2. Wait for **Deploy GitHub Pages** to succeed for the resulting `main` commit.
3. Open **Actions → Release → Run workflow**.
4. Select `main`.
5. Enter the exact `version`, or leave it empty and choose an increment.
6. Enter `RELEASE` in `confirmation`.
7. Run the workflow and confirm the numeric tag and GitHub Release exist.

For the initial `0.1.0` release, the repository already contains synchronized
`0.1.0` metadata, so no version change is required unless another version is
chosen.

### Dispatching from an agent Codespace

The agent must use the dedicated user-level Codespaces secret
`X509GADGETS_GH_TOKEN` described in
[GitHub prerequisites](github-prerequisites.md). Set the exact version and
confirmation explicitly:

```sh
GH_TOKEN="$X509GADGETS_GH_TOKEN" \
  gh workflow run release.yml \
  --repo pkistudio/x509gadgets \
  --ref main \
  -f version=0.2.2 \
  -f increment=patch \
  -f confirmation=RELEASE
```

Use the version already merged into `main`; the example version is illustrative.
The agent must wait for the workflow to succeed and verify that the annotated
tag resolves to the same commit as the successful Pages deployment before
starting npm publication. Do not fall back to `GITHUB_TOKEN` or another
project's Codespaces secret when dispatch is denied.

## Publishing the Release to npm

After the GitHub Release succeeds, follow [npm publishing](npm-publishing.md).
The npm workflow checks out the immutable Release tag and will reject a draft,
prerelease, mismatched version, or version already present on npm.

See GitHub's [Managing releases in a repository](https://docs.github.com/en/repositories/releasing-projects-on-github/managing-releases-in-a-repository)
for the platform-level Release and tag behavior.
