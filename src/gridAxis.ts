// Float noise, and a coordinate written with 6 decimals, put one grid point at values this close. A grid step is far more.
export const SNAP_DEGREES = 1e-5

function sortedUnique(numbers: number[]): number[] {
  return Array.from(new Set(numbers)).sort((a, b) => a - b)
}

/** The finite coordinates, ascending, with each run of coordinates less than SNAP_DEGREES apart merged into its first. */
export function axisOfCoordinates(coordinates: number[]): number[] {
  const axis: number[] = []
  let previous = -Infinity
  for (const coordinate of sortedUnique(coordinates.filter(Number.isFinite))) {
    if (coordinate - previous > SNAP_DEGREES) axis.push(coordinate)
    previous = coordinate
  }
  return axis
}

/** The index of the grid point nearest to `value`, or undefined when none is within SNAP_DEGREES. */
export function nearestIndex(axis: number[], value: number): number | undefined {
  let low = 0
  let high = axis.length - 1
  while (high - low > 1) {
    const middle = (low + high) >> 1
    if (axis[middle] <= value) low = middle
    else high = middle
  }
  const nearest = Math.abs(axis[high] - value) < Math.abs(axis[low] - value) ? high : low
  return Math.abs(axis[nearest] - value) <= SNAP_DEGREES ? nearest : undefined
}
