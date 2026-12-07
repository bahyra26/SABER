import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "convex/_generated/**",
    "ai/**",
    "public/models/material-classifier-phase210-v1/**",
    "public/models/material-classifier-five-v1/**",
    "public/models/material-classifier-five-v2/**",
  ]),
]);

export default eslintConfig;
