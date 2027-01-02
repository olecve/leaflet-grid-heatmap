---
id: TASK-32
title: Keep a narrow peak among filled values visible at fewer than 4 pixels per cell
status: To Do
assignee: []
created_date: '2027-01-02T15:44:05Z'
labels:
  - bug
milestone: m-0
dependencies: []
priority: medium
ordinal: 2750
workflow_history:
  - at: '2027-01-02T15:44:06Z'
    status: To Do
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A pixel whose cells all have values takes one bilinear sample at its middle. At 1 pixel per cell, a lone grid point then adds at most a quarter of its value to the pixels around it, and near the equator of a global grid a pixel row spans about 2 grid rows, so a peak can fall between pixel middles. For example, a value of 1 among 0s, as with emptyValue: 0, never reaches a threshold at 0.5. Next to empty points the same value shows in full, since such a pixel takes the largest value it draws, and reduceGrid keeps the largest value too. Found in the review of PR 21.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Decide whether a pixel whose cells all have values and that spans more than a quarter of a cell keeps the largest value it covers, as pixels next to empty points and reduceGrid do
- [ ] #2 A test shows a lone value among 0s reaching its band at 1 pixel per cell, or the README says why it does not
- [ ] #3 The cost on a full grid at 1 pixel per cell is measured against main
<!-- AC:END -->
