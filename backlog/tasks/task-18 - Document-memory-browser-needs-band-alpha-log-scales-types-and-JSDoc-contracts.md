---
id: TASK-18
title: >-
  Document memory, browser needs, band alpha, log scales, types and JSDoc
  contracts
status: To Do
assignee: []
created_date: '2026-12-26T11:47:41Z'
updated_date: '2026-12-26T17:39:48Z'
field_updated_at:
  content: '2026-12-26T17:39:48.538Z'
labels:
  - review
milestone: m-0
dependencies: []
priority: medium
type: docs
ordinal: 5000
workflow_history:
  - at: '2026-12-26T11:47:42Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Docs gaps of the second full review. Each item is one criterion below. The switcher pane moved to TASK-21.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 README: memory per frame, the data URL plus the decoded image (width × height × 4 bytes, up to 4 MB at 1024²), held as long as the cache keeps the frame
- [ ] #2 README: createHeatmapImage needs document and a 2D canvas, so it does not run in Node, SSR or a worker; createThresholdContours is pure
- [ ] #3 README: how alpha adds up over n stacked bands, 1 − (1 − a)^n, and how to choose it for a band count
- [ ] #4 README: an example with log-spaced thresholds
- [ ] #5 README: the exported types BandColor, HeatmapImage, HeatmapOptions and ThresholdContour
- [ ] #6 JSDoc: BandColor, parseColor, HeatmapImage and ThresholdContour have JSDoc that ships in dist/*.d.ts, and createHeatmapImage states its contract
- [ ] #7 README: the memory a grid takes before any reduction, 16 bytes per grid point, so a grid of 20000 × 20000 points needs about 6 GB
<!-- AC:END -->
