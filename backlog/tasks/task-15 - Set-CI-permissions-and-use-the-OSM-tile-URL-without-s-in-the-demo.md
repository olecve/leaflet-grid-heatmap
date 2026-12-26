---
id: TASK-15
title: Set CI permissions and use the OSM tile URL without {s} in the demo
status: In Progress
assignee: []
created_date: '2026-12-26T11:47:37Z'
updated_date: '2026-12-26T12:22:23Z'
field_updated_at:
  status: '2026-12-26T12:22:23.848Z'
labels:
  - review
milestone: m-0
dependencies: []
priority: medium
type: chore
ordinal: 15000
workflow_history:
  - at: '2026-12-26T11:47:38Z'
    status: To Do
  - at: '2026-12-26T12:22:23Z'
    from: To Do
    status: In Progress
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Small items of the second full review. The CI workflow sets no `permissions`, so its token gets the default rights. The demo loads OSM tiles from `{s}.tile.openstreetmap.org`, which OSM asks clients to stop using.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The CI workflow sets the least permissions it needs
- [ ] #2 The demo uses https://tile.openstreetmap.org/{z}/{x}/{y}.png
<!-- AC:END -->
