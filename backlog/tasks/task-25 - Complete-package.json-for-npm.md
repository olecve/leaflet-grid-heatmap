---
id: TASK-25
title: Complete package.json for npm
status: To Do
assignee: []
created_date: '2026-12-26T16:52:43Z'
labels:
  - release
milestone: m-0
dependencies: []
priority: medium
type: chore
ordinal: 7000
workflow_history:
  - at: '2026-12-26T16:52:44Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
package.json has no engines, bugs or publishConfig field, prepare only builds, and exports has no ./package.json.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 engines and bugs are set
- [ ] #2 prepublishOnly runs npm run check
- [ ] #3 exports includes ./package.json
- [ ] #4 keywords include leaflet-plugin
<!-- AC:END -->
