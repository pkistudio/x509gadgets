# GitHub Distribution Prerequisites

## Actions and repository permissions

Allow the GitHub-owned actions and the commit-pinned `pkistudio/managedrules`
workflow `.github/workflows/pages-release.yml` and actions `stage-pages`,
`stage-npm` and `publish-npm`. Review and update all pins together.
Pull requests can only validate and package. The Pages job uses `pages: write`
and OIDC. Only the GitHub Release job uses `contents: write`. The npm job has
`contents: read` and `id-token: write`, runs in the `npm` environment, and
uses Trusted Publishing. The automatic path needs no personal access token.

## Environments

Configure two case-sensitive GitHub environments:

- `github-pages`: allow only branch `main`; no required reviewers, wait timer,
  custom protection rules, secrets, or variables.
- `npm`: allow only branch `main`; no required reviewers, wait timer, or custom
  protection rules. Leave the environment free of secrets and tag rules.

Configure the [npm Trusted Publisher](npm-publishing.md) to match
`npm-publish.yml` and environment `npm`. Both automatic publication and
confirmed recovery run from `main`.

## Pages

Under **Settings → Pages**, set **Source** to **GitHub Actions**. The existing
site should remain available at `https://pkistudio.github.io/x509gadgets/` with
HTTPS enforced. See [deployment](deployment.md).

## Recommended `main` ruleset

Create an active ruleset targeting `main` that requires a pull request, requires
the `validate` job from the CI workflow, blocks force pushes, and does not require an additional
human approval unless the project wants that release gate. If numeric tags are
protected, allow the GitHub Actions app used by the release job to create
them.

## Agent workflow-dispatch token for Codespaces

Agents dispatch manual GitHub Release and npm recovery with the user-level
Codespaces secret named exactly `X509GADGETS_GH_TOKEN`. The automatically
supplied Codespaces `GITHUB_TOKEN` may have only **Actions: Read** and is not a
substitute for this secret.

Create a dedicated, short-lived fine-grained personal access token with:

- resource owner `pkistudio`;
- repository access limited to `pkistudio/x509gadgets`;
- repository permission **Actions: Read and write**; and
- repository permission **Contents: Read-only**.

Under the user's GitHub **Settings → Codespaces → Codespaces secrets**, store
the token as `X509GADGETS_GH_TOKEN` and grant it only the
`pkistudio/x509gadgets` repository. Stop and restart an existing Codespace after
adding or changing the secret. Do not reuse `DEREDITOR_GH_TOKEN`, because each
repository must have a separately scoped credential. Never store the token
value in the repository, documentation, shell history, issue, pull request, or
workflow log.

`gh` does not recognize the project-specific name automatically. Pass it to
each dispatch or monitoring command as `GH_TOKEN` without exporting it
globally. Verify only its presence and access:

```sh
test -n "${X509GADGETS_GH_TOKEN:-}" && echo "dispatch token available"
GH_TOKEN="$X509GADGETS_GH_TOKEN" gh workflow list --repo pkistudio/x509gadgets
```

The token starts workflows but is not passed into their jobs. Release creation
uses the job's scoped `GITHUB_TOKEN`, and npm publication uses OIDC Trusted
Publishing. Revoke and replace the fine-grained token at its expiration or
immediately after suspected exposure.

## Readiness checklist

- Actions and required GitHub-owned actions are enabled.
- `github-pages` exists, allows only the branch `main`, and Pages uses GitHub Actions.
- The current `main` commit has a successful Pages deployment.
- `npm` exists, allows only the branch `main`, and has no manual gate.
- npm Trusted Publisher fields exactly match this repository and workflow.
- `X509GADGETS_GH_TOKEN` is restricted to this repository and can list its
  workflows from a restarted Codespace.
- No long-lived npm publishing token remains.

Reference documentation:

- [Managing Actions settings](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/enabling-features-for-your-repository/managing-github-actions-settings-for-a-repository)
- [Managing deployment environments](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)
- [GitHub Actions workflow permissions](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#permissions)
