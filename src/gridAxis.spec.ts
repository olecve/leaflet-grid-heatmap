import { describe, expect, it } from 'vitest'

import { SNAP_DEGREES, axisOfCoordinates, nearestIndex } from './gridAxis.js'

describe('axisOfCoordinates', () => {
  it('merges coordinates of one grid point that float noise moved apart', () => {
    expect(axisOfCoordinates([2, 1, 3, 1.0000000001, 2.000000000002]).points).toEqual([1, 2, 3])
  })

  it('merges one grid point written with 6 decimals in two ways', () => {
    expect(axisOfCoordinates([10.123456, 10.123457, 11]).points, 'the two values are 1e-6 apart').toEqual([
      10.123456, 11,
    ])
  })

  it('limits a run to 0.00001° above its grid point, so a chain of close coordinates does not merge without end', () => {
    const chain = Array.from({ length: 11 }, (_, k) => 51 + k * 0.000009)
    const { points, runEnds } = axisOfCoordinates(chain)
    expect(points.length, 'a chain of gaps of 0.000009° would merge into one point').toBe(6)
    expect(points.every((point, k) => runEnds[k] - point <= SNAP_DEGREES)).toBe(true)
  })

  it('merges coordinates written exactly 0.00001° apart, however the float subtraction rounds', () => {
    expect(
      [
        [10.12345, 10.12346],
        [2, 2.00001],
        [179.99999, 180],
      ].map(pair => axisOfCoordinates(pair).points.length),
      '2.00001 - 2 is 1.0000000000066e-5 in floats',
    ).toEqual([1, 1, 1])
  })

  it('keeps every real step of a grid with a large gap', () => {
    const steps = Array.from({ length: 21 }, (_, k) => Math.round(k * 0.1 * 10) / 10)
    expect(axisOfCoordinates([...steps, 12]).points, 'a large gap must not merge the small steps').toEqual([
      ...steps,
      12,
    ])
  })

  it('leaves out coordinates that are not finite', () => {
    expect(axisOfCoordinates([1, NaN, 2, Infinity, -Infinity]).points).toEqual([1, 2])
  })
})

describe('nearestIndex', () => {
  const axis = axisOfCoordinates([0, 1, 2, 3])

  it('finds the grid point of a coordinate anywhere in its run, or within SNAP_DEGREES of the run', () => {
    const run = axisOfCoordinates([51, 51.000008, 52])
    expect(
      [51.000008, 51.000008 + 0.9 * SNAP_DEGREES, 51.000008 + 2 * SNAP_DEGREES].map(v => nearestIndex(run, v)),
    ).toEqual([0, 0, undefined])
  })

  it('finds no grid point on an empty axis', () => {
    expect(nearestIndex(axisOfCoordinates([]), 5)).toBeUndefined()
  })

  it('finds the grid point of a coordinate on it, or within SNAP_DEGREES of it', () => {
    expect([0, 2, 2 + SNAP_DEGREES / 2, 2 - 0.9 * SNAP_DEGREES, 3].map(value => nearestIndex(axis, value))).toEqual([
      0, 2, 2, 2, 3,
    ])
  })

  it('finds no grid point for a coordinate farther from every grid point', () => {
    expect([0.5, 2 + 2 * SNAP_DEGREES, -0.1, 3.5, NaN].map(value => nearestIndex(axis, value))).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ])
  })

  it('finds the point of an axis of one point', () => {
    const one = axisOfCoordinates([5])
    expect([nearestIndex(one, 5), nearestIndex(one, 6)]).toEqual([0, undefined])
  })
})
