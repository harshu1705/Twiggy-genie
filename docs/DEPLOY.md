# Deploy checklist (Vercel + Neon)

1. **Repo**: public, on GitHub, created after 21 Dec 12 AM, commits on several days. `git log --oneline` should show the history. No `.env*` in history: `git log --all -p -- .env.local` must print nothing.
2. **Neon**: create the project, copy the *pooled* connection string.
3. **Vercel** → New Project → import the repo. Add environment variables (Production): `DATABASE_URL`, `GEMINI_API_KEY`, `GROQ_API_KEY` (recommended), `TOKEN_PEPPER` (a fresh random 32-byte hex), `APP_BASE_URL` (the final Vercel URL), `SIM_STAGE_SECONDS=20`, optionally `GEMINI_MODEL` / `GROQ_MODEL`.
4. **Database** (from your PC, pointing at the production DB): put the production `DATABASE_URL` in `.env.local` temporarily, run `npm run db:migrate` then `npm run seed`, then switch `.env.local` back.
5. **Deploy**, then run `npm run smoke -- --base-url https://YOUR_APP.vercel.app`. Every line must say PASS.
6. **Incognito check**: open the URL. A fresh browser should show the **Make it yours** profile page; choose "Try it now", then order a safe dish, confirm the preview with "yes", and watch the tracker. If chat appears immediately, that browser has a saved session; use "Switch user" or a new incognito window.
7. **MCP check**: MCP Inspector → your `/mcp` URL → bearer token from `/api/eval/token` → list tools → call `search_restaurants`.
8. **Evals**: `npm run eval -- --base-url https://YOUR_APP.vercel.app --limit 25`, paste `eval/results.md` into the README, commit.
9. **Stay up until 31 Jan**: do not delete the Vercel project or the Neon database; run `npm run smoke` once a week. Free Neon projects may scale to zero (the first request after idle is slower, which is fine).
10. **Submit** only when 1 to 8 are done. Links lock on submit; the walkthrough link arrives within 24 h and lasts 48 h.
