---
id: TASK-21
title: Add destroy() to the frame switcher, so its pane goes away
status: To Do
assignee: []
created_date: '2026-12-26T11:47:45Z'
updated_date: '2026-12-26T16:52:50Z'
field_updated_at:
  labels: '2026-12-26T16:52:40.033Z'
  content: '2026-12-26T16:52:50.430Z'
labels:
  - follow-up
  - review
milestone: m-0
dependencies:
  - TASK-23
priority: medium
type: enhancement
ordinal: 4000
workflow_history:
  - at: '2026-12-26T11:47:46Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Issue: https://github.com/olecve/leaflet-grid-heatmap/issues/12. Each switcher creates a pane with `map.createPane` (`src/layerFade.ts:42`), and nothing removes it. An app that turns the layer off and on with a new switcher each time leaves one empty pane per switcher. `destroy()` is a new method, so it breaks nothing, but the README example invites one switcher per map, so it belongs in 0.1.0.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After destroy(), the frames are gone and the pane element is removed from the map container
- [ ] #2 A new switcher on the same map works after destroy()
- [ ] #3 show() after destroy() throws, or the README says it does nothing
- [ ] #4 The README documents destroy() and how the pane is removed, since Leaflet has no API to remove a pane
<!-- AC:END -->
