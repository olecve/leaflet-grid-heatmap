import { describe, expect, it } from 'vitest'

import { createThresholdContours } from './thresholdContours.js'

const latitudes = [60, 61, 62]
const longitudes = [30, 31, 32]

function contoursOf(values: (number | null)[][], thresholds: number[]) {
  return createThresholdContours({ latitudes, longitudes, values, thresholds })
}

describe('createThresholdContours', () => {
  it('gives one contour for each threshold, with the threshold as its value', () => {
    const contours = contoursOf(
      [
        [0, 0, 0],
        [0, 5, 0],
        [0, 0, 0],
      ],
      [1, 4],
    )

    expect(contours.map(contour => contour.value)).toEqual([1, 4])
  })

  it('draws a lone value between empty grid points, as L.contour does', () => {
    const contours = contoursOf(
      [
        [null, null, null],
        [null, 5, null],
        [null, null, null],
      ],
      [1],
    )

    expect(contours[0].coordinates, 'an empty grid point counts as 0, not as a hole').toHaveLength(1)
  })

  it('counts a value that is not a finite number as 0, as the image with an empty value of 0 does', () => {
    const contours = contoursOf(
      [
        [0, 0, 0],
        [0, Infinity, 0],
        [0, NaN, 0],
      ],
      [1],
    )

    expect(contours[0].coordinates, 'an Infinity would fill every band around its grid point').toEqual([])
  })

  it('places the contour around the grid point of the value, in latitude and longitude', () => {
    const [contour] = contoursOf(
      [
        [0, 0, 0],
        [0, 5, 0],
        [0, 0, 0],
      ],
      [1],
    )
    const ring = contour.coordinates[0][0]
    const lons = ring.map(([lon]) => lon)
    const lats = ring.map(([, lat]) => lat)

    expect((Math.min(...lons) + Math.max(...lons)) / 2).toBeCloseTo(31)
    expect((Math.min(...lats) + Math.max(...lats)) / 2).toBeCloseTo(61)
  })

  it('gives no area for a threshold above every value', () => {
    const contours = contoursOf(
      [
        [1, 1, 1],
        [1, 1, 1],
        [1, 1, 1],
      ],
      [5],
    )

    expect(contours[0].coordinates).toEqual([])
  })

  it('puts the first row of values on the first latitude and the first column on the first longitude', () => {
    const [contour] = contoursOf(
      [
        [0, 0, 0],
        [5, 0, 0],
        [0, 0, 0],
      ],
      [1],
    )
    const ring = contour.coordinates[0][0]

    expect(Math.min(...ring.map(([lon]) => lon)), 'the value sits on the west edge of the grid').toBeCloseTo(30)
    expect((Math.min(...ring.map(([, lat]) => lat)) + Math.max(...ring.map(([, lat]) => lat))) / 2).toBeCloseTo(61)
  })
})
