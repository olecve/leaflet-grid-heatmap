import { describe, expect, it } from 'vitest'

import { axisOfCoordinates, nearestIndex, snapTolerance } from './gridAxis.js'

describe('snapTolerance', () => {
  it('is 1% of the largest step of the axis', () => {
    expect(snapTolerance([0, 1, 3])).toBe(0.02)
  })

  it('is 0 for an axis of one point, so only an equal coordinate is on it', () => {
    expect(snapTolerance([5])).toBe(0)
  })
})

describe('axisOfCoordinates', () => {
  it('merges coordinates within the tolerance into one grid point', () => {
    expect(
      axisOfCoordinates([2, 1, 3, 1.0000000001, 2.000001]),
      'float noise would add a row of empty grid points',
    ).toEqual([1, 2, 3])
  })

  it('keeps the uneven steps of a real grid', () => {
    expect(axisOfCoordinates([0, 0.5, 10, 0.5])).toEqual([0, 0.5, 10])
  })
})

describe('nearestIndex', () => {
  const axis = [0, 1, 2, 3]

  it('finds the grid point of a coordinate on it, or within the tolerance of it', () => {
    expect([0, 2, 2.004, 1.996, 3].map(value => nearestIndex(axis, value, 0.01))).toEqual([0, 2, 2, 2, 3])
  })

  it('finds no grid point for a coordinate between two of them', () => {
    expect([0.5, 2.02, -0.1, 3.5].map(value => nearestIndex(axis, value, 0.01))).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ])
  })

  it('finds the point of an axis of one point', () => {
    expect([nearestIndex([5], 5, 0), nearestIndex([5], 6, 0)]).toEqual([0, undefined])
  })
})
