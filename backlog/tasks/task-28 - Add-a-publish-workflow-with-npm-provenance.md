---
id: TASK-28
title: Add a publish workflow with npm provenance
status: To Do
assignee: []
created_date: '2026-12-26T16:52:47Z'
updated_date: '2026-12-26T16:52:50Z'
field_updated_at:
  content: '2026-12-26T16:52:50.926Z'
labels:
  - release
milestone: m-0
dependencies:
  - TASK-19
priority: high
type: chore
ordinal: 10000
workflow_history:
  - at: '2026-12-26T16:52:48Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Only ci.yml and deploy-demo.yml exist. A workflow on a v* tag lets the package be published from CI with provenance.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The workflow runs on a v* tag with id-token: write and contents: read
- [ ] #2 It runs npm ci, npm run check and npm run check:package before npm publish --provenance
<!-- AC:END -->
