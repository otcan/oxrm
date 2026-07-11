# Job search setup

Use this when you want oXRM to become a local job application system that a
human and an assistant can operate together.

## Recommended start

Install Codex for desktop, create a new Project, and paste:

```text
docs/prompts/job-search-codex-onboarding.md
```

That prompt tells Codex to clone oXRM, run `./oxrm doctor`, start Docker, ask
the essential job-search setup questions, and configure this setup contract.
The setup should use only the sources the user names; example sources are for
public demos, not personal onboarding.

## Manual start

```bash
./oxrm start
./oxrm ready
./oxrm cli setup:job-search
./oxrm cli setup:job-search:get
./oxrm cli setup:job-search:next
./oxrm urls
```

Running `setup:job-search` without `--input` creates or refreshes the setup
playbook, blueprints, timers, and todos. It does not create fake starter
sources or overwrite existing setup sources. Add or replace sources with
explicit input or from the setup page.

Open the web app and go to:

```text
/setup/job-search
```

Before connecting a real user's Gmail, LinkedIn, WhatsApp, or job-site accounts,
review and collect acceptance for the
[Career Automation Service Agreement and Consent](../legal/career-automation-service-agreement.md).
The web app exposes the operational summary at:

```text
/agreement
```

## What setup creates

The setup flow writes normal XRM records:

- `source_config` records for job boards, career pages, recruiter inboxes,
  referrals, CSVs, APIs, and manual sources
- `action_blueprint` records for importing jobs, calculating fit, creating CV
  versions, drafting cover letters, preparing follow-ups, and summarizing the
  application ledger
- `automation_timer` records for daily import/scoring and daily review/drafts
- an `operator_playbook` record with human and agent instructions
- `setup_todo` records for open setup gaps and warnings

No separate setup table is used. Agents and humans read the same XRM records.

After setup, the day-to-day operating model is documented in
[job-search XRM operating model](../job-search-xrm-operating-model.md).

## Readiness contract

Every setup response includes:

- `readinessScore`
- `todos`
- `warnings`
- `agentDirections`
- `nextAction`
- `suggestedPrompt`

Agents should resolve blocking todos before importing, scoring, drafting, or
creating application records. Warnings do not block local work, but they should
change agent behavior. For example, if the base CV is missing, the agent should
ask for it before drafting CV variants.

## Sources

Sources are where jobs come from.

Examples:

- job boards and saved alerts
- company career pages
- recruiter inboxes
- referral lists
- CSV imports
- manual URLs

Each source should say how to import it, how often to review it, and what
privacy limits apply.

## CV strategy

The CV strategy tells the assistant how to handle CV work.

Supported modes:

- `master`: keep one CV
- `master_plus_variants`: keep a base CV and create focused variants
- `role_specific`: create a variant for each application
- `manual`: human edits only

Use the setup page to record the base CV path and editing rules. The assistant
may draft local CV versions, but the human approves final claims and uploads.

## Cover-letter strategy

The cover-letter strategy controls when letters are drafted.

Supported modes:

- `never`
- `high_fit_only`
- `every_application`
- `manual`

Set a threshold so low-fit jobs do not generate unnecessary documents.

## Fit rubric

The fit rubric tells the assistant how to score a job posting.

Define:

- high-fit threshold
- must-have criteria
- nice-to-have criteria
- exclusion criteria
- scoring discipline

Fit scores are suggestions. They should include evidence, uncertainty, gaps,
and the proposed next action.

## Actions

Actions are the per-instance instruction layer. They are stored as editable
`action_blueprint` records rather than separate prompt files.

The job-search setup creates actions for:

- importing job alerts and postings
- rating JD/CV fit
- preparing CV material for an application packet
- drafting cover letters
- preparing follow-ups
- summarizing an application thread and ledger

Each action records its instructions, required context, output contract, target
records, and approval policy. The setup page can edit these instructions, and
MCP agents can read them through `oxrm://actions/job-search`.

## Timers

The setup creates two timer records:

- daily import and fit scoring
- daily review, drafts, and follow-ups

Today these timers are setup records and operating instructions. They are not a
guarantee that a background job has run. A human or assistant still needs to
execute the loop until scheduled execution is wired for the relevant source.

## MCP resources

```bash
./oxrm cli mcp:read oxrm://setup/job-search
./oxrm cli mcp:read oxrm://profile/job-search
./oxrm cli mcp:read oxrm://daily-contract/job-search
./oxrm cli mcp:read oxrm://playbook/job-search
./oxrm cli mcp:read oxrm://actions/job-search
./oxrm cli mcp:read oxrm://actions/job-search/rate_fit
./oxrm cli mcp:call job_search.get_setup --input '{}'
./oxrm cli mcp:call job_search.get_setup_next --input '{}'
./oxrm cli mcp:call job_search.get_action --input '{"actionKey":"rate_fit"}'
```

## Custom setup

```bash
./oxrm cli setup:job-search --input '{
  "sources": [
    {
      "title": "Target company career pages",
      "channel": "career_page",
      "sourceUrl": "https://example.invalid/careers",
      "cadence": "daily",
      "importInstructions": "Import role, company, source URL, raw job description, and discovered date."
    }
  ],
  "fitRubric": {
    "threshold": 80,
    "mustHave": ["TypeScript", "backend systems", "remote-friendly"],
    "exclusions": ["requires relocation"]
  }
}'
```

## Human control

Agents may import local records, calculate fit, draft CV changes, draft cover
letters, draft follow-ups, and create tasks.

Humans still control final CV edits, final cover letters, external
applications, uploads, recruiter messages, approvals, and final judgment.

## Verify

```bash
bash scripts/smoke-job-search-setup.sh
```
