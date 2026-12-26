---
id: TASK-20
title: Publish 0.1.0 to npm
status: To Do
assignee: []
created_date: '2026-12-26T11:47:44Z'
updated_date: '2026-12-26T16:52:51Z'
field_updated_at:
  content: '2026-12-26T16:52:51.165Z'
labels:
  - review
milestone: m-0
dependencies:
  - TASK-19
  - TASK-28
  - TASK-26
  - TASK-25
priority: high
type: chore
ordinal: 11000
workflow_history:
  - at: '2026-12-26T11:47:45Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The package is not on npm yet, and the repo has no tag. The version is already 0.1.0 in package.json. Publishing is public, so the maintainer confirms first.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 publishConfig.access is public, since a scoped package is restricted by default
- [ ] #2 The package is published from CI with provenance, or the task says why not
- [ ] #3 npm view @olecve/leaflet-grid-heatmap shows 0.1.0, and the tag v0.1.0 exists
- [ ] #4 A GitHub release v0.1.0 links the CHANGELOG
- [ ] #5 A new project installs the package from npm and runs the README example
<!-- AC:END -->
