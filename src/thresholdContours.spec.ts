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

  it('places the contour on uneven axes by the coordinates of the grid points', () => {
    const [contour] = createThresholdContours({
      latitudes: [0, 1, 5],
      longitudes: [0, 1, 5],
      values: [
        [0, 0, 0],
        [0, 5, 0],
        [0, 0, 0],
      ],
      thresholds: [1],
    })
    const lons = contour.coordinates[0][0].map(([lon]) => lon)
    expect(Math.min(...lons), '0.8 of the way from 1 towards 0').toBeCloseTo(0.2)
    expect(Math.max(...lons), '0.8 of the way from 1 towards 5, a step of 4').toBeCloseTo(4.2)
  })

  it('places the contour the same for latitudes in descending order, with the rows in the same order', () => {
    const values = [
      [0, 0, 0],
      [0, 5, 0],
      [0, 9, 0],
      [0, 0, 0],
    ]
    const latitudeRange = (latitudes: number[], rows: number[][]) => {
      const [contour] = createThresholdContours({ latitudes, longitudes, values: rows, thresholds: [1] })
      const lats = contour.coordinates[0][0].map(([, lat]) => lat)
      return [Math.min(...lats), Math.max(...lats)]
    }
    const [south, north] = latitudeRange([60, 61, 62, 63], values)
    const [descendingSouth, descendingNorth] = latitudeRange([63, 62, 61, 60], [...values].reverse())
    expect([south, north], 'both edges lie between grid points, not on the edge rows').toEqual([
      expect.closeTo(60.2, 5),
      expect.closeTo(62 + 8 / 9, 5),
    ])
    expect(descendingSouth).toBeCloseTo(south, 5)
    expect(descendingNorth).toBeCloseTo(north, 5)
  })

  it('gives no contours for fewer than 2 points on an axis', () => {
    const contours = createThresholdContours({ latitudes: [60], longitudes, values: [[0, 5, 0]], thresholds: [1] })
    expect(contours, 'one point has no step to place a ring by, so every coordinate would be NaN').toEqual([])
  })

  describe('winds exterior rings counterclockwise and holes clockwise, as RFC 7946 asks', () => {
    const signedArea = (ring: number[][]) =>
      ring.reduce((sum, [x1, y1], i) => {
        const [x2, y2] = ring[(i + 1) % ring.length]
        return sum + x1 * y2 - x2 * y1
      }, 0) / 2
    const ringValues = [
      [0, 0, 0, 0, 0],
      [0, 5, 5, 5, 0],
      [0, 5, 0, 5, 0],
      [0, 5, 5, 5, 0],
      [0, 0, 0, 0, 0],
    ]
    const axis = [0, 1, 2, 3, 4]
    const reversed = (rows: number[][]) => rows.map(row => [...row].reverse())

    it.each([
      ['ascending axes', axis, axis, ringValues],
      ['descending latitudes', [...axis].reverse(), axis, [...ringValues].reverse()],
      ['descending longitudes', axis, [...axis].reverse(), reversed(ringValues)],
      ['descending axes', [...axis].reverse(), [...axis].reverse(), reversed([...ringValues].reverse())],
    ])('with %s', (_, latitudes, longitudes, values) => {
      const [contour] = createThresholdContours({ latitudes, longitudes, values, thresholds: [1] })
      const [[exterior, hole]] = contour.coordinates
      expect(
        signedArea(exterior),
        'a tool that follows the rule reads a clockwise exterior as the rest of the world',
      ).toBeGreaterThan(0)
      expect(signedArea(hole)).toBeLessThan(0)
    })
  })

  describe('throws a RangeError when values do not match the axes', () => {
    const latitudes = [10, 20, 30]
    const longitudes = [1, 2, 3, 4]
    const contoursOf = (values: (number | null)[][]) => () =>
      createThresholdContours({ latitudes, longitudes, values, thresholds: [1] })

    it('for a wrong number of rows', () => {
      expect(
        contoursOf([
          [0, 0, 0, 0],
          [0, 0, 0, 0],
        ]),
        'a missing row would shift the contours with no error',
      ).toThrow(new RangeError('values must be 3 × 4 (latitudes × longitudes), but values.length is 2'))
    })

    it('for a short row, naming the first one', () => {
      expect(
        contoursOf([
          [0, 0, 0, 0],
          [0, 0, 0],
          [0, 0],
        ]),
        'a short row would shift every row after it',
      ).toThrow(new RangeError('values must be 3 × 4 (latitudes × longitudes), but values[1].length is 3'))
    })

    it('for a long row', () => {
      expect(
        contoursOf([
          [0, 0, 0, 0],
          [0, 0, 0, 0],
          [0, 0, 0, 0, 0],
        ]),
        'a long row would shift the rows too',
      ).toThrow(new RangeError('values must be 3 × 4 (latitudes × longitudes), but values[2].length is 5'))
    })

    it('for a row that is not an array', () => {
      const values = [[0, 0, 0, 0], null, [0, 0, 0, 0]] as unknown as (number | null)[][]

      expect(contoursOf(values), 'reading the length of null would give a TypeError').toThrow(
        new RangeError('values must be 3 × 4 (latitudes × longitudes), but values[1] is null'),
      )
    })

    it('also when an axis has too few points to draw', () => {
      expect(
        () => createThresholdContours({ latitudes: [10], longitudes, values: [], thresholds: [1] }),
        'the shape is checked before an axis with 1 point gives no polygons',
      ).toThrow(new RangeError('values must be 1 × 4 (latitudes × longitudes), but values.length is 0'))
    })
  })
})
