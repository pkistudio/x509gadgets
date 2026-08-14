# npm Publishing

## Package and workflow

The public package name is `@pkistudio/x509gadgets`. Publication is performed
only by the manually dispatched **Publish to npm** workflow. It never calculates
or commits a version: an existing published stable GitHub Release is the source
of truth, and the workflow checks out that exact numeric tag.

Before publishing, the workflow verifies the package name and version, rejects
an already published version, installs from the lockfile, runs tests and strict
TypeScript checks, builds `dist`, displays `npm pack --dry-run`, and rejects
unexpected tracked changes. After publishing, it waits for the exact version to
be readable from the npm registry.

## Initial npm setup in detail

At the time this automation was added, `npm view @pkistudio/x509gadgets version`
returned `E404`, so the package had not yet been created. npm Trusted Publishing
is configured from an existing package's settings; therefore the first publish
uses one temporary granular access token.

### 1. Prepare the npm account and scope

1. Sign in to `https://www.npmjs.com/` as the maintainer that owns or can publish
   to the `@pkistudio` scope.
2. Verify the account email address.
3. Enable account two-factor authentication and save recovery codes securely.
4. Confirm the account can already maintain `@pkistudio/dereditor`; the npm
   scope and GitHub organization are administered independently even though
   they have the same name.
5. Confirm the package is still absent:

   ```sh
   npm view @pkistudio/x509gadgets version
   ```

   Continue with bootstrap only when this returns `E404`. If it returns a
   version, do not reuse the bootstrap path; inspect package ownership and use
   Trusted Publishing.

### 2. Create the GitHub `npm` environment

1. Open `pkistudio/x509gadgets` → **Settings → Environments**.
2. Create an environment named exactly `npm`.
3. Under deployment branches and tags, allow only branch `main`.
4. Leave required reviewers, wait timer, and custom protection rules unset.
5. Do not add repository-wide npm secrets. The bootstrap secret belongs only
   to this environment.

### 3. Create the one-time bootstrap token

1. On npmjs.com, open the account menu → **Access Tokens** → **Generate New
   Token** and choose a granular token.
2. Give it an explicit name such as `x509gadgets-first-publish` and the shortest
   practical expiration.
3. Enable **Bypass two-factor authentication** because GitHub Actions cannot
   answer an interactive OTP prompt.
4. Under **Packages and scopes**, choose **Read and write** and restrict the
   token to the `@pkistudio` scope. Do not grant unrelated packages.
5. Leave npm organization-management permission at **No access**; organization
   permission does not grant package publication permission.
6. Avoid an IP allowlist unless it covers GitHub-hosted runner addresses.
7. Generate the token and copy it immediately; npm will not show the full value
   again.
8. In the GitHub `npm` environment, create the environment secret `NPM_TOKEN`
   containing that token.

Never put the token in `.npmrc`, a repository secret, a workflow file, a shell
command, an issue, or a pull request.

### 4. Create the first GitHub Release

The initial publication used GitHub Release `0.1.0`. For a new package using
this bootstrap procedure, first synchronize its version metadata as described
in [the release process](release-process.md). The exact `main` commit must have
a successful Pages deploy before the Release is created.

### 5. Run the first npm publication

Open **Actions → Publish to npm → Run workflow** and enter:

| Input | Initial value |
| --- | --- |
| Branch | `main` |
| `version` | `0.1.0` |
| `authentication` | `token-bootstrap` |
| `confirmation` | `NPM_RELEASE` |

After it succeeds, verify independently:

```sh
npm view @pkistudio/x509gadgets@0.1.0 version
npm view @pkistudio/x509gadgets@0.1.0 dist.tarball
npm install @pkistudio/x509gadgets@0.1.0
```

Also confirm the npm package page marks the package public. Scoped packages are
private by default, so the workflow always uses `npm publish --access public`.

## Configure Trusted Publishing after bootstrap

Once the package page exists, open
**npmjs.com → @pkistudio/x509gadgets → Settings → Trusted publishing**, choose
GitHub Actions, and enter these exact case-sensitive values:

| Field | Value |
| --- | --- |
| Organization or user | `pkistudio` |
| Repository | `x509gadgets` |
| Workflow filename | `npm-publish.yml` |
| Environment name | `npm` |
| Allowed action | `npm publish` |

The workflow runs on a GitHub-hosted runner, grants `id-token: write`, and
installs an OIDC-capable npm CLI. Do not rename the workflow file or environment
without updating npm's Trusted Publisher configuration.

For the next release, select `authentication: trusted`. After that publication
succeeds:

1. delete `NPM_TOKEN` from the GitHub `npm` environment;
2. revoke the bootstrap granular token on npmjs.com; and
3. under package **Settings → Publishing access**, select **Require two-factor
   authentication and disallow tokens**.

The disallow-tokens setting does not block OIDC Trusted Publishing. npm
automatically adds provenance for a public package published from this public
GitHub repository through Trusted Publishing.

## Normal publication

1. Prepare and merge the next version metadata.
2. Wait for Pages deployment of that exact `main` commit.
3. Run **Release** with `confirmation: RELEASE`.
4. Run **Publish to npm** for that version with `authentication: trusted` and
   `confirmation: NPM_RELEASE`.
5. Verify the exact version from npm.

Neither workflow is automatically triggered by a merge. Creating a GitHub
Release and publishing to npm remain explicit operations.

### Dispatching from an agent Codespace

After the stable GitHub Release succeeds, the agent uses the same dedicated
Codespaces secret `X509GADGETS_GH_TOKEN` to dispatch npm Trusted Publishing:

```sh
GH_TOKEN="$X509GADGETS_GH_TOKEN" \
  gh workflow run npm-publish.yml \
  --repo pkistudio/x509gadgets \
  --ref main \
  -f version=0.2.2 \
  -f authentication=trusted \
  -f confirmation=NPM_RELEASE
```

Use the exact existing GitHub Release version; the example version is
illustrative. `X509GADGETS_GH_TOKEN` only authorizes the workflow dispatch. It
does not authenticate to npm and must not be copied into the `npm` environment.
The workflow obtains its npm credential through OIDC Trusted Publishing. The
agent must wait for the run to succeed, verify the exact version from the npm
registry, and confirm that npm `latest`, the Release tag, Pages, and `main`
refer to the intended release.

Official npm references:

- [Creating and publishing scoped public packages](https://docs.npmjs.com/creating-and-publishing-scoped-public-packages/)
- [Creating and viewing granular access tokens](https://docs.npmjs.com/creating-and-viewing-access-tokens/)
- [Configuring two-factor authentication](https://docs.npmjs.com/configuring-two-factor-authentication/)
- [Trusted publishing for npm packages](https://docs.npmjs.com/trusted-publishers/)
- [Requiring 2FA and disallowing tokens](https://docs.npmjs.com/requiring-2fa-for-package-publishing-and-settings-modification/)
