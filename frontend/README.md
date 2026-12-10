# Naseej front end

React 19, TypeScript, Vite, Tailwind CSS 4, TanStack Query, React Router, react-i18next (`en`, `ar`), and a That Open Components 3D viewer.

| Command           | Does                                                                                                  |
| ----------------- | ----------------------------------------------------------------------------------------------------- |
| `npm run dev`     | Vite on port 5173. `/api` goes to Rails on `PORT` from the repo-root `.env`.                          |
| `npm run gen:api` | Regenerates `src/api/schema.d.ts` from `../backend/openapi.yaml`. Run it after every contract change. |
| `npm test`        | Vitest, including the check that rejects physical left/right classes and text under 14px.             |
| `npm run lint`    | ESLint and `prettier --check`.                                                                        |
| `npm run build`   | Type check and production build.                                                                      |
| `npm run e2e`     | Playwright demo path (SPEC §15). Needs Rails, the worker and the generated samples.                   |

Every UI string lives in `src/i18n/en.ts`. `src/i18n/ar.ts` has the same type, so a missing Arabic key fails `tsc`.
