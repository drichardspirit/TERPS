# Decision 0004: Use one formatter and linter with separate test layers

Status: accepted

Biome owns formatting and linting to keep the baseline small and consistent. Vitest covers fast unit and local HTTP checks; Playwright covers the HTTP surface against a production Next.js server. The E2E run follows the build so it tests the same artifact shape used in deployment.
