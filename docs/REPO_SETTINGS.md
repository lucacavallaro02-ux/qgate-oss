# Settings to turn on in the new public repository (maintainer)

These apply to the new public repository (proposed name `qgate-oss`, site at `https://lucacavallaro02-ux.github.io/qgate-oss/`), not to the private v1 archive. Each item is a click in that repository's **Settings**. The workflows assume them.

1. **Pages**: Settings > Pages > Build and deployment > Source: **GitHub Actions**. Then Settings > Environments > `github-pages` > Deployment branches: **Selected branches** > `main` only.
2. **Branch protection on `main`**: Settings > Rules > Rulesets > New branch ruleset, target `main`: Restrict deletions, Block force pushes, Require a pull request before merging, Require status checks to pass (CI: "Typecheck, lint, format, test", "E2E (Playwright)", "Site E2E (Playwright on the hardened static build)", "Dependency audit", "Secret scan (gitleaks)", "Static analysis (Semgrep)"), Require signed commits (optional).
3. **Security** (Settings > Advanced Security, free on public repos): turn on Dependency graph, **Dependabot alerts**, **Dependabot security updates**, **Secret scanning**, **Push protection**, **Private vulnerability reporting**, **CodeQL** (the workflow runs by itself once the repo is public).
4. **Actions**: Settings > Actions > General: "Allow OWNER, and select non-OWNER, actions" with only `actions/*` and `github/codeql-action/*`; Workflow permissions: **Read repository contents**; leave "Allow GitHub Actions to create and approve pull requests" **off**; Fork pull request workflows: **Require approval for all external contributors**.
5. **Release environment**: Settings > Environments > New `release`: Required reviewers: yourself; Deployment tags: `v*`.
6. **npm (only when you publish)**: create the npm account with 2FA, then on npmjs.com add a **Trusted Publisher** for package `qgate`: GitHub Actions, this repository, workflow `release.yml`, environment `release`. No npm token is ever stored in GitHub.
7. **Your GitHub account**: Settings > Emails: tick **Keep my email addresses private** and **Block command line pushes that expose my email**; Settings > Password and authentication: 2FA on (passkey or app).
8. **Custom domain (later)**: first verify the domain under your account's Settings > Pages > Verified domains, then add it to the repository. This prevents subdomain takeover.
