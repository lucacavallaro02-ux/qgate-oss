// apps/site: the root rules (typescript-eslint strict + eslint-plugin-security) plus Next.js' own rules.
import next from "@next/eslint-plugin-next";
import root from "../../eslint.config.mjs";

export default [
  ...root,
  { ignores: ["out/**", "public/widget/**", "next-env.d.ts"] },
  {
    plugins: { "@next/next": next },
    rules: {
      ...next.configs.recommended.rules,
      ...next.configs["core-web-vitals"].rules,
      // App Router only: there is no pages/ directory to check links against.
      "@next/next/no-html-link-for-pages": "off",
    },
  },
];
