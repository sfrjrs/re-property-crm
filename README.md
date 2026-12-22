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
4. Put the project URL and publishable key in `apps/web/src/environments/environment.ts`.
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

## Agent team

The main agent orchestrates:

- `feature-builder` for product work
- `bug-fixer` for defects
- `architecture-researcher` for design questions

Ask for a feature, bug, or architecture question and let the orchestrator delegate.
