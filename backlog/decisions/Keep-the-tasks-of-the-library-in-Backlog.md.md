---
updated_date: '2026-12-26T12:20:38Z'
id: decision-1
title: Keep the tasks of the library in Backlog.md
date: '2026-12-26T11:48:08Z'
status: accepted
---
## Context

<!-- SECTION:CONTEXT:BEGIN -->
The library is kept by one maintainer, who works through review findings one PR at a time with an AI coding agent, across sessions. Until now the list of remaining work lived outside the repo, so it was hard to see and easy to lose. The tasks must be readable in a diff, easy for the agent to read and update, and must not need a service.
<!-- SECTION:CONTEXT:END -->

## Decision

<!-- SECTION:DECISION:BEGIN -->
Keep the tasks in Backlog.md, as Markdown files in `backlog/` in this repo. Each review finding is a task with acceptance criteria, linked to its PR when done. A finding that is only recorded for later gets a GitHub issue and a task that links to it.

The agent reads and updates the tasks with the `backlog` CLI, version 2.0.6 at setup. Backlog.md does not commit by itself (`auto_commit: false`), so task changes go in the same commits and PRs as the work.
<!-- SECTION:DECISION:END -->

## Consequences

<!-- SECTION:CONSEQUENCES:BEGIN -->
Good: the plan is in the repo, shows in each PR diff, and survives across sessions. The board, the web UI and the MCP server of Backlog.md work with no account.

Bad: the tasks and GitHub issues can drift apart, because nothing syncs them. A merged PR does not close its task, so the task is set to Done by hand. `backlog/` is not formatted by Prettier, because Backlog.md writes its own format.
<!-- SECTION:CONSEQUENCES:END -->

## Alternatives

<!-- SECTION:ALTERNATIVES:BEGIN -->
Compared on 2026-12-26:

- GitHub Issues and Projects: issues link to PRs and close when a PR merges. Rejected because the tasks would not be in the repo, and the agent needs network and auth. Issues stay for follow-ups that users should see.
- beads: tasks in a Dolt database in `.beads/`, with a dependency graph and a queue of ready tasks. Rejected because the data is not Markdown that shows in a diff, and it does more than a list of about 10 tasks needs.
- Task Master AI: turns a spec into a task tree with an LLM, and needs provider API keys. Rejected because the list already exists, and its last release was 0.43.1 on 2026-03-31.
- git-bug: tasks in git refs, with a sync to GitHub Issues. Rejected because the tasks do not show in a PR and it has no MCP server.
- A plain `TODO.md`: nothing to install. Rejected because it has no IDs, statuses or board.

Revisit when the library gets outside contributors who need to see or pick up the planned work, or when Backlog.md stops getting releases.
<!-- SECTION:ALTERNATIVES:END -->

