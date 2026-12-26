---
id: TASK-17
title: Throw from createThresholdContours when values do not match the axes
status: Done
assignee: []
created_date: '2026-12-26T11:47:40Z'
updated_date: '2026-12-26T17:01:18Z'
field_updated_at:
  status: '2026-12-26T17:01:18.693Z'
  content: '2026-12-26T17:01:18.693Z'
labels:
  - review
milestone: m-0
dependencies: []
priority: medium
type: bug
ordinal: 1000
workflow_history:
  - at: '2026-12-26T11:47:41Z'
    status: To Do
  - at: '2026-12-26T17:00:06Z'
    from: To Do
    status: In Progress
  - at: '2026-12-26T17:01:18Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Nothing checks that `values` has `latitudes.length` rows of `longitudes.length` values each. `values.flat()` (`src/thresholdContours.ts:36`) goes to d3 as it is: a short row becomes 0s through `finiteValue(undefined) || 0`, and every later row shifts, so the contours are wrong with no error.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 values.length !== latitudes.length, or any row length !== longitudes.length, throws a RangeError
- [x] #2 The message names the expected shape and the first bad row
- [x] #3 Tests cover a wrong number of rows and a short row
- [x] #4 The README states the error
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Done in https://github.com/olecve/leaflet-grid-heatmap/pull/19
<!-- SECTION:FINAL_SUMMARY:END -->
