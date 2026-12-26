---
id: TASK-23
title: Review the public API names before 0.1.0
status: To Do
assignee: []
created_date: '2026-12-26T16:52:41Z'
labels:
  - release
milestone: m-0
dependencies: []
priority: high
type: task
ordinal: 3000
workflow_history:
  - at: '2026-12-26T16:52:42Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Names and shapes are costly to change after 0.1.0. The return type of createFrameSwitcher has no name, so users write ReturnType<typeof createFrameSwitcher>. createFrameCache returns a bare function, so it cannot gain methods such as size or delete without a breaking change. The two builders take different inputs (GeoJSON with getProperty, and values[][]), and createThresholdContours has no emptyValue or count form of thresholds. parseColor accepts only #rrggbb and rgb() and returns 3 values, while BandColor has 4.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A FrameSwitcher type is exported
- [ ] #2 Each other point is changed, or recorded as accepted in a decision
<!-- AC:END -->
