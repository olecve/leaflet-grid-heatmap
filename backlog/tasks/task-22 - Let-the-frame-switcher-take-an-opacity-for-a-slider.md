---
id: TASK-22
title: Let the frame switcher take an opacity, for a slider
status: To Do
assignee: []
created_date: '2026-12-26T11:47:46Z'
updated_date: '2026-12-26T16:52:40Z'
field_updated_at:
  content: '2026-12-26T16:52:40.973Z'
labels:
  - follow-up
dependencies: []
priority: low
type: enhancement
ordinal: 13000
workflow_history:
  - at: '2026-12-26T11:47:48Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Issue: https://github.com/olecve/leaflet-grid-heatmap/issues/16. The switcher keeps the opacity an overlay has when it takes the frame (`src/layerFade.ts:50`), so a later setOpacity does not last; the README says so. An option and a switcher setOpacity add API without breaking it, so this can come after 0.1.0. Decide first: does the switcher opacity multiply the opacity of the overlay, or replace it?
<!-- SECTION:DESCRIPTION:END -->
