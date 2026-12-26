# Ilhom Travel AI CRM — isolated MVP (2026-12-27)
 
**Not production.** Standalone Node.js 24 application; no imports from Next.js, no edits to existing code, no deployment configuration changes. Demo runs with fictional records in localStorage; never use real client information in demo. No runtime dependencies.

## Audit
GitHub Bif1989/my-agent-air main at 488a8a80661fab6567bcf6f79854a798a159ff73 (PR #80). Reviewed README, AGENTS, package.json, vercel.json, director/intake, OpenAI model resolver, marketing lead API and SQL. Existing Next.js 16.4.6, React 19, Supabase JS. Production schema inspected read-only: profiles, requests, offers, deals, request_targets, supplier_capabilities, marketing_leads/events, billing, chat. Existing admin CRM uses admin-only RPCs; not suitable for staff/tenant access. Existing Geo-Tender foundation and RFQ flow should be reused later via a reviewed authenticated boundary. Director only allows Samarkand, Tashkent and Bukhara today; extend separately, not here. No production migration or data access beyond table metadata.

## Run
From this directory:
```sh
node --test tests/*.test.mjs
node server.mjs
```
Open http://127.0.0.1:4173. Add a request, change status, search by name/phone/destination, review proposed follow-up, confirm creation, finish the task, inspect sales in two currencies and copy RFQ draft. No real booking or supplier outreach. 

## Architecture
Browser UI + shared validation/business logic → standalone localhost Node HTTP adapter → separate Supabase staging REST/Auth. Optional OpenAI Responses API receives only aggregated sales counts and currency totals, never client PII. Use existing OPENAI_AI_MODEL naming convention with an explicit server model ID. No automatic AI mutations; task creation explicitly confirmed; AI text no tools. Demo works offline without LLM, recommendations are deterministic. No external integration is enabled in demo. The client token lives only in memory.

## Staging setup (not executed)
1. Create a new isolated Supabase project; never use existing My Agent Air or VK database. Configure Auth with test users, disable public signup, no real data.
2. Review and execute staging-schema.sql in the new project only (manual bootstrap, not production migration). Enable Data API for the two public tables if required; explicit authenticated grants and RLS included.
3. Set server-only CRM_STAGING_SUPABASE_URL and CRM_STAGING_SUPABASE_PUBLISHABLE_KEY (sb_publishable_...). Never use secret or service_role key. Optional OPENAI_API_KEY and OPENAI_AI_MODEL for real AI analysis; do not commit keys. Known existing project refs are blocked by the server. Start node server.mjs and login with a test user.
4. Test two separate authenticated accounts: A cannot read/update B's deals, insert tasks against B's deal, alter owner_id or delete rows. Verify anonymous access denied; run advisors on staging. Verify API and AI provider calls. Do not proceed to deployment while these tests are incomplete.

## Scope / limitations
Single-user ownership per authenticated account, not shared team workspace yet. Contact list is a view of deals, not independent contact entities; repeated same phone prompts the user. Data API load bounded to 1000 deals and 1000 tasks; metrics only cover loaded records. Production needs pagination/SQL aggregate, role-based tenant membership, audit log, conflict handling, session refresh/logout revocation, robust rate limits, backups/privacy/consent, HTTPS deployment, full acceptance testing. AI endpoint only has a local one-minute per-user cooldown; not a production quota. LLM not called in this run, SQL not applied, no live auth/RLS verification. Calls/recordings/UZ-RU speech transcription, Telegram/WhatsApp/Meta intake, supplier pricing, RFQ submission, accounting and mobile native integration stay next steps.

## Verification
Node 24: 7/7 unit and HTTP tests passed, JS syntax checked. Test browser smoke script included (Playwright and compatible Chromium required); attempt blocked by missing Chromium executable in environment, not a pass. Run again in a configured browser environment before release. Existing parent app build/test not run because no parent runtime changed and workspace does not contain a checked-out full repo. No production deploy.

## Integration plan
1. Stage the CRM with synthetic data; two-user RLS and browser checks.
2. Add org/workspace membership, manager roles, client entity and audit events. Import customer history only with consent.
3. Use existing request assistant + director intake as read-only draft adapters; map service and route fields; confirm before authenticated RFQ submission. Geo-Tender uses existing request_targets; never recreate supplier distribution in the CRM or transmit contact PII.
4. Pilot Ilhom Travel Chust; validate feedback and sales funnel, then prepare a controlled deployment on a dedicated host. Production requires a separate approval.
