# GitHub Distribution Prerequisites

## Actions and repository permissions

Repository administrators must allow GitHub Actions and the GitHub-owned
actions used by the workflows. Under **Settings → Actions → General**, enable
Actions and set workflow permissions to **Read and write permissions**. Each
workflow still narrows `GITHUB_TOKEN` through its own `permissions` block.

The Release workflow needs `contents: write` to create a tag and GitHub Release,
and `deployments: read` to verify Pages. The Pages workflow needs `pages: write`
and `id-token: write`. The npm workflow needs `id-token: write` for npm Trusted
Publishing.

## Environments

Configure two case-sensitive GitHub environments:

- `github-pages`: allow only branch `main`; no required reviewers, wait timer,
  custom protection rules, secrets, or variables.
- `npm`: allow only branch `main`; no required reviewers, wait timer, or custom
  protection rules. It temporarily contains `NPM_TOKEN` only for the first npm
  publication.

The npm workflow is dispatched from `main` and subsequently checks out a
Release tag, so the environment branch rule must allow `main`.

## Pages

Under **Settings → Pages**, set **Source** to **GitHub Actions**. The existing
site should remain available at `https://pkistudio.github.io/x509gadgets/` with
HTTPS enforced. See [deployment](deployment.md).

## Recommended `main` ruleset

Create an active ruleset targeting `main` that requires a pull request, requires
the `validate` job from the CI workflow, blocks force pushes, and does not require an additional
human approval unless the project wants that release gate. If numeric tags are
protected, allow the GitHub Actions app used by the Release workflow to create
them.

## Agent workflow-dispatch token for Codespaces

Agents dispatch the Release and npm publishing workflows with the user-level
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
- `github-pages` exists, allows `main`, and Pages uses GitHub Actions.
- The current `main` commit has a successful Pages deployment.
- `npm` exists, allows `main`, and has no manual gate.
- The first-publish `NPM_TOKEN` is present only until Trusted Publishing works.
- npm Trusted Publisher fields exactly match this repository and workflow.
- `X509GADGETS_GH_TOKEN` is restricted to this repository and can list its
  workflows from a restarted Codespace.
- No long-lived npm publishing token remains after migration.

Reference documentation:

- [Managing Actions settings](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/enabling-features-for-your-repository/managing-github-actions-settings-for-a-repository)
- [Managing deployment environments](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)
- [GitHub Actions workflow permissions](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#permissions)
