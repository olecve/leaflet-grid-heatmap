// Float noise, and a coordinate written with 6 decimals, put one grid point at values this close. A grid step is far more.
export const SNAP_DEGREES = 1e-5

/** Grid point k is points[k], from a run of coordinates that ends at runEnds[k]. */
export type GridAxis = { points: number[]; runEnds: number[] }

function sortedUnique(numbers: number[]): number[] {
  return Array.from(new Set(numbers)).sort((a, b) => a - b)
}

/** The finite coordinates, ascending, with each run of coordinates at most SNAP_DEGREES apart as one grid point. */
export function axisOfCoordinates(coordinates: number[]): GridAxis {
  const points: number[] = []
  const runEnds: number[] = []
  for (const coordinate of sortedUnique(coordinates.filter(Number.isFinite))) {
    if (points.length > 0 && coordinate - runEnds[runEnds.length - 1] <= SNAP_DEGREES) {
      runEnds[runEnds.length - 1] = coordinate
    } else {
      points.push(coordinate)
      runEnds.push(coordinate)
    }
  }
  return { points, runEnds }
}

function gapToRun(axis: GridAxis, k: number, value: number): number {
  if (value < axis.points[k]) return axis.points[k] - value
  if (value > axis.runEnds[k]) return value - axis.runEnds[k]
  return 0
}

/** The index of the grid point whose run is nearest to `value`, or undefined when none is within SNAP_DEGREES. */
export function nearestIndex(axis: GridAxis, value: number): number | undefined {
  if (!Number.isFinite(value)) return undefined
  const { points } = axis
  let low = 0
  let high = points.length - 1
  while (high - low > 1) {
    const middle = (low + high) >> 1
    if (points[middle] <= value) low = middle
    else high = middle
  }
  const nearest = gapToRun(axis, high, value) < gapToRun(axis, low, value) ? high : low
  return gapToRun(axis, nearest, value) <= SNAP_DEGREES ? nearest : undefined
}
