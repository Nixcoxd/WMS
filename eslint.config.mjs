import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals.js';
import nextTs from 'eslint-config-next/typescript.js';

const asConfigs = (value) => Array.isArray(value) ? value : [value];

export default defineConfig([
  ...asConfigs(nextVitals),
  ...asConfigs(nextTs),
  globalIgnores(['.next/**', 'out/**', 'build/**', 'next-env.d.ts']),
]);
