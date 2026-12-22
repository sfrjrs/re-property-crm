# RE Property CRM agents

The main agent is the orchestrator. Delegate specialized work instead of doing every job in one pass.

## Domain language

- **Organization**: the SaaS customer, usually a property management company.
- **Resident**: a person who rents a unit.
- Do not use "tenant" for the SaaS customer. That word collides with renters.

## When to delegate

- Feature work: use `feature-builder`.
- Bugs, failing tests, or unexpected behavior: use `bug-fixer`.
- Stack, schema, tenancy, or design questions: use `architecture-researcher`.

Give each subagent a narrow task, the relevant files, and the definition of done. Review the result before moving on.

## Tenancy rules

- Every tenant-owned table has `organization_id`.
- RLS stays enabled. Request-path queries use the user's access token.
- The Supabase secret key never ships to the browser.
- Organization context comes from membership, not from an untrusted client field alone.

## Definition of done

- The change matches the requested scope.
- Tenant isolation still holds.
- API and UI still compile.
- User-visible UI changes are checked in the browser.
