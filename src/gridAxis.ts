// Float noise and rounding move a coordinate far less than this from its grid point, and a real grid step is far more.
const SNAP_FRACTION = 0.01

export function sortedUnique(numbers: number[]): number[] {
  return Array.from(new Set(numbers)).sort((a, b) => a - b)
}

/** How far a coordinate may be from a grid point and still be on it: a fraction of the largest step of the axis. */
export function snapTolerance(axis: number[]): number {
  let largestStep = 0
  for (let k = 1; k < axis.length; k++) largestStep = Math.max(largestStep, axis[k] - axis[k - 1])
  return SNAP_FRACTION * largestStep
}

/** The grid axis of the coordinates of the features, with coordinates that are within the tolerance merged into one. */
export function axisOfCoordinates(coordinates: number[]): number[] {
  const sorted = sortedUnique(coordinates)
  const tolerance = snapTolerance(sorted)
  const axis: number[] = []
  for (const coordinate of sorted) {
    if (axis.length === 0 || coordinate - axis[axis.length - 1] > tolerance) axis.push(coordinate)
  }
  return axis
}

/** The index of the grid point nearest to `value`, or undefined when none is within the tolerance. */
export function nearestIndex(axis: number[], value: number, tolerance: number): number | undefined {
  let low = 0
  let high = axis.length - 1
  while (high - low > 1) {
    const middle = (low + high) >> 1
    if (axis[middle] <= value) low = middle
    else high = middle
  }
  const nearest = Math.abs(axis[high] - value) < Math.abs(axis[low] - value) ? high : low
  return Math.abs(axis[nearest] - value) <= tolerance ? nearest : undefined
}
