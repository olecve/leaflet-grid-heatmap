---
id: TASK-17
title: Throw from createThresholdContours when values do not match the axes
status: To Do
assignee: []
created_date: '2026-12-26T11:47:40Z'
labels:
  - review
milestone: m-0
dependencies: []
priority: medium
type: bug
ordinal: 17000
workflow_history:
  - at: '2026-12-26T11:47:41Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A `values` grid whose shape differs from `latitudes` × `longitudes` gives wrong contours with no error.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A ragged or wrongly sized values array throws an error that names the expected shape
- [ ] #2 Tests cover rows and columns
<!-- AC:END -->
