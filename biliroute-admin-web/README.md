# React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend enabling type-aware lint rules by installing `oxlint-tsgolint` and editing `.oxlintrc.json`:

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "options": {
    "typeAware": true
  },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

See the [Oxlint rules documentation](https://oxc.rs/docs/guide/usage/linter/rules) for the full list of rules and categories.

## Browser tests (Playwright)

`npm run e2e` starts a test API on port 5055 over the **`biliroute_e2e`** database and the admin on port 5174, then runs
the tests in `e2e/` (sign in, Fares add / edit / duplicate warning / delete, CSV preview → apply → undo, Data health
"Add fare"). Every test file empties and reseeds the test database (`biliroute-api/src/scripts/seedE2e.js`). Both the
runner and the seed refuse any database whose name does not end in `_e2e`, so the live `biliroute` database is never
touched. Failures leave screenshots and traces in `e2e-results/` and a report in `e2e-report/`.
First time only: `npx playwright install chromium`.
