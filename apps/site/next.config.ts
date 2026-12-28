// Owner: FRONTEND. qGATE 2.0 site: a fully static export for GitHub Pages. No server, no API routes,
// no middleware, no response headers (GitHub Pages can't set them): the CSP is a <meta> tag that
// scripts/csp.mjs writes into every page with the hashes of Next's inline scripts.
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./i18n/request.ts");

// GitHub Pages project sites live under /<repo>: QGATE_BASE_PATH=/qgate (empty for a custom domain).
const basePath = (process.env.QGATE_BASE_PATH ?? "").replace(/\/+$/, "");
if (basePath && !basePath.split("/").every((seg, i) => (i === 0 ? seg === "" : /^[\w.-]+$/.test(seg)))) {
  throw new Error("QGATE_BASE_PATH must look like /repo-name");
}

// The public repository the site links to. On GitHub Actions GITHUB_REPOSITORY (owner/name) is set by the
// runner, so the links follow the repository the site is deployed from; QGATE_REPO_URL overrides it.
const repoUrl =
  process.env.QGATE_REPO_URL ??
  (process.env.GITHUB_REPOSITORY
    ? `https://github.com/${process.env.GITHUB_REPOSITORY}`
    : "https://github.com/lucacavallaro02-ux/qgate-oss");
if (!/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/.test(repoUrl)) {
  throw new Error("The repository URL must look like https://github.com/owner/name");
}

const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  basePath: basePath || undefined,
  images: { unoptimized: true },
  poweredByHeader: false,
  reactStrictMode: true,
  productionBrowserSourceMaps: false,
  transpilePackages: ["@qgate/security"],
  env: { NEXT_PUBLIC_BASE_PATH: basePath, NEXT_PUBLIC_REPO_URL: repoUrl },
};

export default withNextIntl(nextConfig);
