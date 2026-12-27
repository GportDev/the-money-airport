# Issue tracker: Linear

Specs and progress for this repo live in Linear: team **Code Airport** (key `CAP`), project **The Money Airport**. Use the Linear connector (MCP tools) for all operations. GitHub is for code and pull requests only; do not open GitHub issues.

The rules for when to read and update an issue are in `AGENTS.md`, under Workflow.

## Conventions

- **Find an issue**: `SearchEntities` with `entityType: "Issue"`. An identifier such as `CAP-123` resolves directly. Search before creating.
- **Read an issue**: `RetrieveEntities`, selecting `title`, `status`, `description`, `comments` (with replies), `parentIssue`, `subIssues`, and `labels`. A summary alone omits the spec.
- **List issues**: `ListIssues` with the project or team view.
- **Create an issue**: `CreateIssue` in team `CAP`, project The Money Airport.
- **Write the spec**: `UpdateIssue` on `description`. Keep what is already there; do not overwrite the User's notes.
- **Comment**: `PostComment` on the issue.
- **Status**: `UpdateIssue` with `state`: Backlog, Todo, In Progress, In Review, Done, Canceled, Duplicate.
- **Split work**: sub-issues through `parent`; order them with blocking relations.

Never put secrets, tokens, PII, or order contents in an issue or comment.

## Pull requests as a triage surface

**PRs as a request surface: no.** _(Set to `yes` if this repo treats external PRs as feature requests; `/triage` reads this flag.)_

When set to `yes`, PRs run through the same triage labels, read and updated with the `gh pr` commands.

## When a skill says "publish to the issue tracker"

Create a Linear issue.

## When a skill says "fetch the relevant ticket"

Retrieve the Linear issue with its description and comments.

## Wayfinding operations

Used by `/wayfinder`. The **map** is a single issue with **child** issues as tickets.

- **Map**: an issue labelled `wayfinder:map`, holding the Notes / Decisions-so-far / Fog body.
- **Child ticket**: a sub-issue of the map, labelled `wayfinder:<type>` (`research`/`prototype`/`grilling`/`task`).
- **Blocking**: Linear's `isBlockedBy` relation. A ticket is unblocked when every blocker is Done or Canceled.
- **Frontier query**: the map's open sub-issues, without open blockers or an assignee; first in map order wins.
- **Claim**: assign the ticket to the driving dev and set it In Progress. This is the session's first write.
- **Resolve**: comment with the answer, set it Done, then add a context pointer (gist and link) to the map's Decisions-so-far.
