---
id: TASK-15
title: Set CI permissions and use the OSM tile URL without {s} in the demo
status: Done
assignee: []
created_date: '2026-12-26T11:47:37Z'
updated_date: '2026-12-26T12:23:17Z'
field_updated_at:
  status: '2026-12-26T12:23:17.017Z'
  content: '2026-12-26T12:23:17.017Z'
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
  - at: '2026-12-26T12:23:17Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Small items of the second full review. The CI workflow sets no `permissions`, so its token gets the default rights. The demo loads OSM tiles from `{s}.tile.openstreetmap.org`, which OSM asks clients to stop using.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The CI workflow sets the least permissions it needs
- [x] #2 The demo uses https://tile.openstreetmap.org/{z}/{x}/{y}.png
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in https://github.com/olecve/leaflet-grid-heatmap/pull/18
<!-- SECTION:FINAL_SUMMARY:END -->
