// Root ESLint config (flat). apps/site extends it with the Next.js rules.
import js from "@eslint/js";
import tseslint from "typescript-eslint";
import security from "eslint-plugin-security";
import globals from "globals";

export default tseslint.config(
  { ignores: ["**/node_modules/**", "**/.next/**", "**/dist/**", "**/coverage/**", "**/*.d.ts"] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  security.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
    rules: {
      "no-eval": "error",
      "no-implied-eval": "error",
      "no-new-func": "error",
      "no-console": ["error", { allow: ["warn", "error"] }],
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      // Too noisy for typed index access (we use noUncheckedIndexedAccess instead).
      "security/detect-object-injection": "off",
    },
  },
  {
    files: ["**/test/**", "**/*.test.ts", "**/*.test.mjs", "**/e2e/**"],
    rules: { "security/detect-non-literal-regexp": "off", "@typescript-eslint/no-non-null-assertion": "off" },
  },
  {
    // Build-time tools: they read and write files under the build output by design, and report on stdout.
    files: ["**/scripts/**/*.mjs"],
    rules: {
      "security/detect-non-literal-fs-filename": "off",
      "security/detect-non-literal-regexp": "off",
      "no-console": "off",
    },
  },
);
