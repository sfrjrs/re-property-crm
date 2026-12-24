# RE Property CRM

Multi-tenant property management CRM. Each management company is an organization. Renters are residents.

## Stack

- Angular 21 web app in `apps/web`
- NestJS 12 API in `apps/api`
- Shared TypeScript contracts in `packages/shared`
- Supabase for PostgreSQL, Auth, and Storage
- Cursor subagents in `.cursor/agents`

## Setup

1. Create a Supabase project.
2. Apply every file in `supabase/migrations/` in timestamp order, including `20261222120000_invite_onboarding.sql`.
3. Copy `apps/api/.env.example` to `apps/api/.env` and fill in the project URL, publishable key, secret key, and optional invite-email settings.
4. Put the project URL and publishable key in `apps/web/src/environments/environment.ts` and `apps/web/src/environments/environment.prod.ts`.
5. Create Auth users, then adapt and run `supabase/seed.example.sql`.
6. Install and start:

```bash
npm install
npm run build -w @re-property-crm/shared
npm run dev
```

- Web: http://localhost:4200
- API health: http://localhost:3000/api/health

Local Supabase (`npx supabase start`) needs Docker Desktop. This machine does not have Docker yet, so use a hosted project until that is installed.

## Deploying to Render

This repo includes a Blueprint that creates two Render services and keeps using the existing hosted Supabase project:

- `re-property-crm-api`: Node web service for `apps/api`
- `re-property-crm-web`: static site for `apps/web`

1. In the Render Dashboard, choose **New > Blueprint** and connect this repository.
2. When prompted, set the API environment variables:
   - `SUPABASE_URL`
   - `SUPABASE_PUBLISHABLE_KEY`
   - `SUPABASE_SECRET_KEY`
   - `APP_PUBLIC_URL` — the public Angular URL, for example `https://re-property-crm-web.onrender.com` (no trailing slash)
   - Optional: `EMAIL_PROVIDER`, `RESEND_API_KEY`, `EMAIL_FROM`, `GEOAPIFY_API_KEY`
3. After the first deploy, confirm the `/api/*` rewrite on `re-property-crm-web`. Render Blueprints require a literal destination URL, so the Blueprint starts with `https://re-property-crm-api.onrender.com/api/*`. If the API hostname differs, copy `API_PUBLIC_URL` from the static site Environment tab and update that one rewrite destination to `{API_PUBLIC_URL}/api/*`.
4. Set `APP_PUBLIC_URL` on the API to the live static site URL if it was not known during Blueprint creation, then redeploy the API.
5. In the Supabase dashboard, open **Authentication > URL Configuration**. Set **Site URL** to the live frontend URL and add that origin to **Redirect URLs** (include `/auth/callback` if you list full callback paths).

The Angular app calls `/api` on its own origin. The static site rewrites those requests to the API, and `/*` falls back to `index.html` for client-side routes. The API also allows `APP_PUBLIC_URL` and optional comma-separated `CORS_ORIGINS`, and always allows `http://localhost:4200` for local development.

## Agent team

The main agent orchestrates:

- `feature-builder` for product work
- `bug-fixer` for defects
- `architecture-researcher` for design questions

Ask for a feature, bug, or architecture question and let the orchestrator delegate.
