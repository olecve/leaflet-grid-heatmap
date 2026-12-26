---
id: TASK-29
title: Give the demo an icon, so the browser does not request /favicon.ico
status: To Do
assignee: []
created_date: '2026-12-26T16:52:48Z'
labels:
  - demo
dependencies: []
priority: low
type: chore
ordinal: 12000
workflow_history:
  - at: '2026-12-26T16:52:50Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The demo page sets no icon, so the browser asks for https://olecve.github.io/favicon.ico and gets a 404 in the console.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 demo/index.html sets an inline icon
- [ ] #2 The live demo shows no 404 in the console
<!-- AC:END -->
