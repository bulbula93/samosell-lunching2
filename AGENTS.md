<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

## SamoSell collaboration

Unless the owner assigns a different split, Codex leads UI, responsive layouts,
accessibility, interactions and frontend tests. Claude Code leads backend, API,
Supabase, payments, integration tests and code review. Each author tests their
own changes. Either agent can review the other's work.

- Start each task from current origin/main in a separate checkout. Use
  codex/<task> and claude/<task>. Keep one writer per file, especially for
  mixed Next.js pages, shared types, migrations and the lockfile.
- Use one shared task brief per feature (see TASKS.md). Agree on request and
  response fields, errors and file ownership before parallel implementation.
  Use fixtures for UI work while the API is pending.
- For review, read the exact PR diff and report the reviewed commit. Return a
  handoff using HANDOFF.md. Never assume another session received a message.
- Run relevant tests and report skipped checks. Keep secrets and customer
  data out of examples and reports. Use test services for integration checks.
- Open PRs when authorized. Document dependencies and test the combined
  changes before release. Leave main merges and production releases to the
  owner unless explicitly delegated.
