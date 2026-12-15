import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // React Compiler advisory rules (new in eslint-config-next 16). They flag correct patterns used here:
    // Date.now() in server components (rendered once per request), the "latest value in a ref" idiom,
    // render-local accumulators, and effects that reset dialog/form state. Kept visible as warnings.
    // See docs/ASSUMPTIONS.md (Lint policy).
    rules: {
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/purity": "warn",
      "react-hooks/refs": "warn",
      "react-hooks/immutability": "warn",
    },
  },
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts"]),
]);

export default eslintConfig;
