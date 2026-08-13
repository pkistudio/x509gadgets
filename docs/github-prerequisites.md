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

## Optional workflow-dispatch token for Codespaces

The automatically supplied Codespaces token may be unable to dispatch Actions.
If releases will be dispatched with `gh`, create a short-lived fine-grained
personal access token restricted to `pkistudio/x509gadgets` with **Actions: Read
and write** and **Contents: Read-only**. Store it as a user-level Codespaces
secret such as `X509GADGETS_GH_TOKEN`, grant it only this repository, and restart
the Codespace. Never store it in the repository or print it.

Verify only its presence and access:

```sh
test -n "${X509GADGETS_GH_TOKEN:-}" && echo "dispatch token available"
GH_TOKEN="$X509GADGETS_GH_TOKEN" gh workflow list --repo pkistudio/x509gadgets
```

## Readiness checklist

- Actions and required GitHub-owned actions are enabled.
- `github-pages` exists, allows `main`, and Pages uses GitHub Actions.
- The current `main` commit has a successful Pages deployment.
- `npm` exists, allows `main`, and has no manual gate.
- The first-publish `NPM_TOKEN` is present only until Trusted Publishing works.
- npm Trusted Publisher fields exactly match this repository and workflow.
- No long-lived npm publishing token remains after migration.

Reference documentation:

- [Managing Actions settings](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/enabling-features-for-your-repository/managing-github-actions-settings-for-a-repository)
- [Managing deployment environments](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)
- [GitHub Actions workflow permissions](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#permissions)
