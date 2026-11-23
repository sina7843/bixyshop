# BixyShop — Claude Code working instructions

## Document priority
1. `IMPLEMENTATION_DECISIONS.md` (BixyShop-approved engineering constraints)
2. `Requirements.md` (BixyShop PRD)
3. Current BIXY prompt in `prompts/`
4. Existing repository and implemented contracts
5. Small documented assumptions

## Rules
- Execute exactly one prompt BIXY-01 through BIXY-07 at a time, in manifest order. Do not treat source zip's Dragon Ecosystem business requirements as applicable.
- Require a recoverable Git baseline (`git rev-list --all --count` > 0) before stage 01. Never overwrite seeded root documents or run destructive commands without user approval.
- Preserve existing work; implement the smallest coherent vertical slice that meets the current stage's acceptance tests.
- Protect `Requirements.md`, `IMPLEMENTATION_DECISIONS.md`, `CLAUDE.md`, `.claude/`, `tools/` and `prompts/` against edits during implementation. Tracking/status documents may be updated with facts.
- Avoid reading/creating `.env` and all production secret files. Use `.env.example`. Developers create `.env` outside Claude.
- Use PRD §18 recommendations only after recording which have been accepted, not as automatically mandatory requirements.
- Security/privacy/legal/supplier authorization are real gates, not assumptions. Use mocks, review-required settings and test fixtures until live provider and product approvals are proven.
- Persian RTL and correct IRR/toman and locale handling are mandatory across stages.
- Use specialized `.claude/agents/` only for cleanly separable work, never spawn an endless chain of agents. One review pass for high-risk features is enough.
- Run actual relevant checks; no invented success claims. Never claim readiness for actual financial transactions based on mock E2E tests.

## End-of-prompt report
What works; important files; tests actually executed and outcomes; assumptions/blockers; remaining risks; next eligible BIXY stage. Mark a stage checked only when fully accepted, preferably committing code+status as one change.
