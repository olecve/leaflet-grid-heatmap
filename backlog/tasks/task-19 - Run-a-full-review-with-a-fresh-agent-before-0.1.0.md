---
id: TASK-19
title: Run a full review with a fresh agent before 0.1.0
status: To Do
assignee: []
created_date: '2026-12-26T11:47:43Z'
updated_date: '2027-01-02T14:51:28Z'
field_updated_at:
  content: '2027-01-02T14:51:28.549Z'
labels:
  - review
milestone: m-0
dependencies:
  - TASK-16
  - TASK-17
  - TASK-18
  - TASK-21
  - TASK-23
  - TASK-24
  - TASK-25
  - TASK-26
  - TASK-27
  - TASK-30
  - TASK-31
priority: high
type: task
ordinal: 9000
workflow_history:
  - at: '2026-12-26T11:47:44Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A last review of the whole library before 0.1.0, by an agent with no earlier context, plus a check by hand in real browsers.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The review covers src/, the README, package.json, the workflows and the packed tarball
- [ ] #2 The switcher and the demo are checked in current Chrome, Firefox, desktop Safari and iOS Safari: playback, fast steps, a hidden tab and reduced motion
- [ ] #3 Each finding is fixed, or becomes a task or issue that the review links
<!-- AC:END -->
