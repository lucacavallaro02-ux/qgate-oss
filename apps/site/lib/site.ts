/** Sub-path the site is served under (GitHub Pages project site: /<repo>), empty at a domain root. */
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

/** The open source repository (set by next.config from GITHUB_REPOSITORY / QGATE_REPO_URL at build time). */
export const REPO_URL = process.env.NEXT_PUBLIC_REPO_URL ?? "https://github.com/lucacavallaro02-ux/qgate-oss";
/** Repository name, e.g. qgate-oss: the folder `git clone` creates. */
export const REPO_NAME = REPO_URL.split("/").pop() ?? "qgate-oss";

/** Security reports go through GitHub's private vulnerability reporting, never a public issue. */
export const SECURITY_URL = `${REPO_URL}/security/advisories/new`;
export const ISSUES_URL = `${REPO_URL}/issues`;
