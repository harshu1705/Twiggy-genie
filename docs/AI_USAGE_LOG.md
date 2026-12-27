# AI assistance and verification

AI tools have assisted with project code, tests, and documentation. The repository's earlier log attributed broad drafting assistance to Claude; subsequent maintenance and documentation work has also used GitHub Copilot. This is a project-level disclosure, not a line-by-line authorship record or proof that a person has reviewed every suggestion.

| Area | How AI assistance was used | Evidence available in the repository |
|---|---|---|
| Requirements, design, and architecture | Drafting and refinement are attributed to AI assistance in the earlier project log. | `docs/` requirements/design material and `ARCHITECTURE.md`; the project owner should confirm the design matches the brief. |
| Domain rules, data, services, and MCP | The earlier log records AI-assisted drafting of implementation and tests. | Unit/integration tests, MCP protocol tests, and the requirement traceability script. |
| Genie agent and web UI | The earlier log records AI-assisted drafting and iteration. | Agent/runtime tests and the application source. A passing test suite does not establish personal understanding. |
| Recent maintenance and submission materials | GitHub Copilot assisted with code maintenance, README updates, this disclosure, and the Postman collection. | Full local verification and CI passed for the latest code changes. |

## Verification recorded

- The latest pushed CI run available during this review passed. The workflow includes lint, typecheck, tests, and a secret scan.
- `npm run trace` reported 59 requirements: 55 with automated tests, 4 manual-only, and 0 uncovered. The manual-only rows still need a person to perform the listed checks.
- After the latest push, the production smoke suite passed all 16 checks. The home page and `/api/health` also returned HTTP 200.
- An initial local six-intent sample passed 5/6, with `asks_again_above_2000` failing because the order was never placed. After a runtime fix, the targeted retest in `eval/results.md` passed 1/1 with zero constraint violations. The full configured evaluation and a production model evaluation have not been run.

## Before submitting

Only the project owner can truthfully confirm who built the project, whether they can explain the implementation, and whether they personally performed the required manual checks. Review the code and architecture, run the full configured evaluation and remaining manual checks in `docs/VERIFY.md`, and complete any author-only form attestation only if it is true. Do not describe the targeted retest as a full evaluation.
