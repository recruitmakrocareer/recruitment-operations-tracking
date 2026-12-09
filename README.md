# talent-acquisition-webapp — Vacancy Management (CP AXTRA)

Branch HR view/update vacancies in realtime; TA works recruitment queue; EXEC dashboard. Scope: Section Manager & Above, 171 branches.

## Stack
Node 22 + Fastify 5 + TypeScript (apps/api) · React + Vite (apps/web) · Azure SQL / SQL Server (db/) · SSE realtime · Easy Auth (Entra ID).

## Run local
```bash
npm install
# SQL Server local:  docker run -e ACCEPT_EULA=Y -e MSSQL_SA_PASSWORD='Strong!Passw0rd' -p 1433:1433 -d mcr.microsoft.com/mssql/server:2022-latest
cp .env.example .env      # AUTH_MODE=dev, DB_* point to local SQL
npm run db:migrate && npm run db:seed
npm run dev:api           # :3000
npm run dev:web           # :5173, proxy /api
```
Dev login: browser console `localStorage.devUser='hr01@...'` (use an `hrm_email` from `core.store`, or add a TA row to `core.app_user`). Dev mode is refused when `WEBSITE_SITE_NAME` is set (Azure).

## Try the full system on GitHub (private, Codespaces)
Repo → Code → Codespaces → Create codespace on branch. It starts SQL Server + app (`AUTH_MODE=dev`), migrates, seeds, builds, then serves port 3000 (forwarded **private** to you). Open the forwarded URL → pick a demo user (TA / EXEC / ADMIN / branch HR). Only people with repo access can use a Codespace. Demo login is for testing; Azure uses Entra ID (dev mode is refused on App Service).

## GitHub CI (first step)
`.github/workflows/ci.yml`: unit tests (queue/DQ rules) → build → SQL Server 2022 container → migrate → seed → parity (SQL view vs `rules.ts`) → API integration tests (scope, 403 field, 409 conflict). First run with no lockfile uses `npm install`; commit the generated `package-lock.json`, then switch CI to `npm ci`.

## Azure (after CI green, import to Azure DevOps)
1. Import repo into Azure DevOps (`azure-pipelines.yml` ready).
2. Azure SQL DB + App Service (Node 22 Linux). One App Service serves web + API (`apps/web/dist`).
3. App Service → Authentication: Microsoft Entra ID, require login. Cookie session keeps SSE working.
4. App settings: `AUTH_MODE=easyauth`, `ADMIN_EMAILS`, `GROUP_TA/EXEC/ADMIN` (Entra group object IDs), `DB_SERVER`, `DB_NAME`, `DB_AUTH=msi` (managed identity) or SQL user.
5. Run `npm run db:migrate && npm run db:seed` once against Azure SQL.
6. Scale-out later: swap `realtime.ts` publisher for Azure Web PubSub.

## Infra as code (infra/)
`infra/main.bicep` = Azure SQL (Entra-only admin) + App Service (Node 22, managed identity, Easy Auth required login, `/healthz` open).
1. Create Entra app registration (web, redirect `https://<app>.azurewebsites.net/.auth/login/aad/callback`), add client secret → App Service setting `MICROSOFT_PROVIDER_AUTHENTICATION_SECRET`.
2. `az deployment group create -g <rg> -f infra/main.bicep -p infra/main.parameters.example.json` (copy + fill params first).
3. Run `infra/post-deploy.sql` on DB `vacancy` (managed identity user), then `npm run db:migrate && npm run db:seed` with `az login` as SQL admin (`DB_AUTH=msi`).
4. Azure DevOps: service connection + environment `vacancy-prod` (approval) → pipeline deploys on `main`.
Not validated here (no az CLI in build sandbox): run `az bicep build` once and fix any API-version warnings.

## Security — before go-live
- Branch HR share mailbox `hrmNN@cpaxtra.co.th`. Audit log stores mandatory `acting_name` + IP. **MFA on hrmNN accounts must be confirmed with IT first.**
- Notes / comments (`vm.vacancy_comment`, author + time recorded) may hold employee names (PDPA): EXEC can neither read nor write them.
- Seed data = vacancy snapshot 27 Oct 2026; no personal data in repo. Replace `hrm_email` with real mailboxes before use.

## Rules
Queue Group and DQ codes live in `apps/api/src/rules.ts` and `rpt.v_vacancy_dq`; `npm run db:parity -w @taw/api` keeps them identical.
