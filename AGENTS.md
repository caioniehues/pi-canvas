## Agent skills

### Issue tracker

Issues live in GitHub Issues for caioniehues/pi-canvas (gh CLI). See `docs/agents/issue-tracker.md`.

### Triage labels

Default five-role vocabulary (needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

## Code

canvas is plain TypeScript, not Effect (ADR 0002). The per-frame code stays synchronous, and the prototype patch is installed once per process and dispatches through a hook slot (ADR 0001).

Before you touch a pi internal (a patch target, the image API, tool-call events), read `docs/pi-internals.md`, and update it when you find a line has moved.
