import { contours } from 'd3-contour'
import { MultiPolygon, Position } from 'geojson'

import { finiteValue } from './finiteValue.js'

export type ThresholdContour = MultiPolygon & { value: number }

// d3.contours puts the value of grid index i at coordinate i + 0.5.
function axisValueAt(axis: number[], coordinate: number): number {
  const position = Math.min(axis.length - 1, Math.max(0, coordinate - 0.5))
  const index = Math.min(axis.length - 2, Math.floor(position))
  return axis[index] + (position - index) * (axis[index + 1] - axis[index])
}

function ascends(axis: number[]): boolean {
  return axis[axis.length - 1] > axis[0]
}

/**
 * The area at or above each threshold, as L.contour draws it, for any thresholds. An empty grid point, null or a value
 * that is not a finite number, counts as 0, as in L.contour. Exterior rings run counterclockwise and holes clockwise, as
 * RFC 7946 asks. Gives no contours for fewer than 2 points on an axis, as the image gives none.
 */
export function createThresholdContours({
  latitudes,
  longitudes,
  values,
  thresholds,
}: {
  latitudes: number[]
  longitudes: number[]
  values: (number | null)[][]
  thresholds: number[]
}): ThresholdContour[] {
  if (latitudes.length < 2 || longitudes.length < 2) return []
  const bands = contours().size([longitudes.length, latitudes.length]).thresholds(thresholds)(
    values.flat().map(value => finiteValue(value) || 0),
  )
  const toLonLat = ([x, y]: Position): Position => [axisValueAt(longitudes, x), axisValueAt(latitudes, y)]
  // d3.contours counts rows down, as on a screen. Rows that go north, or columns that go west, each mirror its rings.
  const mirrored = ascends(latitudes) === ascends(longitudes)
  const toLonLatRing = (ring: Position[]) => (mirrored ? ring.map(toLonLat).reverse() : ring.map(toLonLat))
  return bands.map(contour => ({
    type: 'MultiPolygon',
    value: contour.value,
    coordinates: contour.coordinates.map(polygon => polygon.map(toLonLatRing)),
  }))
}
