---
id: TASK-16
title: Keep the heatmap image within the canvas limits of browsers
status: Done
assignee: []
created_date: '2026-12-26T11:47:39Z'
updated_date: '2026-12-26T17:38:46Z'
field_updated_at:
  status: '2026-12-26T17:23:19.174Z'
  content: '2026-12-26T17:38:46.453Z'
labels:
  - review
milestone: m-0
dependencies: []
priority: high
type: bug
ordinal: 2000
workflow_history:
  - at: '2026-12-26T11:47:40Z'
    status: To Do
  - at: '2026-12-26T17:21:14Z'
    from: To Do
    status: In Progress
  - at: '2026-12-26T17:23:19Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4]}
  - at: '2026-12-26T17:38:46Z'
    checked: {ac: [1]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
`pixelsPerCell` never goes below 1 (`src/heatmapImage.ts:170`), so a grid wider than 1025 points gives a canvas of (points − 1) pixels on that axis. Past the canvas limit of a browser (about 16.7 megapixels in WebKit on iOS, and others have their own), `toDataURL` returns `"data:,"`. That string is truthy, so `createHeatmapImage` returns it as a valid URL and the overlay is blank with no error. `renderPixels` also allocates width × height × 4 bytes before that.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The image is never larger than MAX_IMAGE_SIZE on either axis: a grid of more cells is reduced to 1024 cells, each kept point taking the largest value of the points nearest to it
- [x] #2 A "data:," result, or a RangeError from createImageData, gives null
- [x] #3 Tests cover a grid of 2000 × 1000 points and a mocked "data:,"
- [x] #4 The README list of null cases names this case
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Done in https://github.com/olecve/leaflet-grid-heatmap/pull/20
<!-- SECTION:FINAL_SUMMARY:END -->
