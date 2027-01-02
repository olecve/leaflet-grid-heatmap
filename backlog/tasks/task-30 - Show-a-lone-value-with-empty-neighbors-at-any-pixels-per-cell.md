---
id: TASK-30
title: Show a lone value with empty neighbors at any pixels per cell
status: Done
assignee: []
created_date: '2026-12-26T17:29:28Z'
updated_date: '2027-01-02T13:06:44Z'
field_updated_at:
  status: '2027-01-02T13:06:44.735Z'
  content: '2027-01-02T13:06:44.735Z'
labels:
  - review
milestone: m-0
dependencies: []
priority: high
type: bug
ordinal: 2500
workflow_history:
  - at: '2026-12-26T17:29:29Z'
    status: To Do
  - at: '2027-01-02T13:03:29Z'
    from: To Do
    status: In Progress
  - at: '2027-01-02T13:06:44Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Next to empty grid points the image fades out about halfway into each cell (`edgeAlpha` in `src/heatmapImage.ts`: alpha 0 at a weight of 0.25 or less). At 1 pixel per cell, every pixel center near a lone value is about half a cell from it on both axes, so its weight is about 0.25 and its alpha 0. Any grid of more than 256 cells on an axis gets 1 pixel per cell, so a single station reading can be missing from the map, with no sign of it. The image must not hide data.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A lone value with empty neighbors is drawn on a grid of 1, 2 and 4 pixels per cell
- [x] #2 Tests cover a lone value on a grid of more than 256 cells
- [x] #3 The README says how far a value with empty neighbors reaches, in cells
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Done in https://github.com/olecve/leaflet-grid-heatmap/pull/21
<!-- SECTION:FINAL_SUMMARY:END -->
