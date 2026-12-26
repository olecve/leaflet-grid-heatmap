---
id: TASK-16
title: Return null from createHeatmapImage when the canvas is too large to encode
status: To Do
assignee: []
created_date: '2026-12-26T11:47:39Z'
labels:
  - review
milestone: m-0
dependencies: []
priority: high
type: bug
ordinal: 16000
workflow_history:
  - at: '2026-12-26T11:47:40Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
`pixelsPerCell` never goes below 1, so a large grid asks for a canvas larger than Safari allows. Safari then returns `"data:,"` from `toDataURL`, and the overlay shows nothing with no error.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A canvas that encodes to "data:," gives null
- [ ] #2 A test covers it
- [ ] #3 The README says when null comes back
<!-- AC:END -->
