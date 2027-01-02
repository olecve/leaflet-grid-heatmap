---
id: TASK-31
title: Draw every grid row near the equator of a global grid at 1 pixel per cell
status: To Do
assignee: []
created_date: '2027-01-02T14:51:27Z'
labels:
  - review
milestone: m-0
dependencies: []
priority: medium
type: bug
ordinal: 2700
workflow_history:
  - at: '2027-01-02T14:51:28Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Rows are spaced evenly in Web Mercator, so on a grid that spans many latitudes, a pixel row near the equator spans about 2 grid rows at 1 pixel per cell. A pixel takes its value from its middle, so on a grid with no gaps, some rows are never read, and a band one row wide there does not show. reduceGrid keeps narrow peaks only on grids of more than 1024 cells, and counts cells, not Mercator. Found in the review of PR 21.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A band one grid row wide near the equator of a global grid shows at 1 pixel per cell
- [ ] #2 A test covers it through heatmapPixels
- [ ] #3 The README says what a pixel that spans several grid rows shows
<!-- AC:END -->
