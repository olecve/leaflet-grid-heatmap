import { FeatureCollection, Point } from 'geojson'
import L from 'leaflet'

import { finiteValue } from './finiteValue.js'
import { type GridAxis, axisOfCoordinates, gapToRun, nearestIndex } from './gridAxis.js'

const MAX_SCALE = 4 // Output pixels per grid cell on each axis, so the bands stay smooth between grid points.
// A larger grid gets fewer pixels per cell, so the image stays fast to build and encode, and within the canvas limits of
// browsers. A grid of more cells is reduced first.
const MAX_IMAGE_SIZE = 1024
export const MAX_LATITUDE = 85.0511287798 // L.Projection.SphericalMercator clamps to it, so Web Mercator stays square.

export type HeatmapImage = {
  url: string
  bounds: L.LatLngBoundsExpression
}

// The color of one band, as [red, green, blue, alpha], with red, green and blue from 0 to 255 and alpha from 0 to 1.
export type BandColor = [number, number, number, number]

export type HeatmapOptions<T> = {
  geoJson: FeatureCollection<Point, T>
  /**
   * A numeric string counts as its number. Any other value that is not a finite number, such as null, NaN or Infinity,
   * counts as empty.
   */
  getProperty: (properties: T) => number | string | null | undefined
  /**
   * A count of thresholds, evenly spaced between the min and the max of the features, or the thresholds, ascending.
   * When every value is the same, a count gives one band, at that value.
   */
  thresholds: number | number[]
  bandColor: (threshold: number) => BandColor
  /**
   * Without it, the axes are the coordinates of the features. Coordinates at most 0.00001° above a grid point are on
   * it, and a feature takes the grid point nearest to it.
   */
  grid?: { latitudes: number[]; longitudes: number[] }
  /**
   * The value of an empty grid point: one with no feature, or with a value that getProperty gives as empty. Without it,
   * such a point stays empty, and the image fades out half a cell before it. The thresholds come from the features
   * only, not from this value.
   */
  emptyValue?: number
  /**
   * The width, in grid cells, of the fade towards the edges of the grid. Without it, the image stops in a straight line
   * at the edges.
   */
  edgeFade?: number
  /**
   * Empties the first row and column of the grid and the last two of each, before the thresholds, so the image lines up
   * with contours of a grid whose border was emptied that way, on a grid of at most 1024 cells on each axis. Without it,
   * every grid point counts.
   */
  emptyBorder?: boolean
}

type HeatmapPixels = { pixels: Uint8ClampedArray; width: number; height: number; bounds: L.LatLngBoundsExpression }

/** One image is cheap for the GPU to draw, unlike hundreds of stacked contour polygons. */
export function createHeatmapImage<T>(options: HeatmapOptions<T>): HeatmapImage | null {
  const image = heatmapPixels(options)
  if (!image) return null
  const url = encodePng(image.pixels, image.width, image.height)
  return url ? { url, bounds: image.bounds } : null
}

export function heatmapPixels<T>({
  geoJson,
  getProperty,
  thresholds,
  bandColor,
  grid,
  emptyValue,
  edgeFade = 0,
  emptyBorder = false,
}: HeatmapOptions<T>): HeatmapPixels | null {
  const longitudeAxis = axisOfCoordinates(grid?.longitudes ?? geoJson.features.map(f => f.geometry.coordinates[0]))
  const latitudeAxis = axisOfCoordinates(grid?.latitudes ?? geoJson.features.map(f => f.geometry.coordinates[1]))
  const gridLongitudes = longitudeAxis.points
  const gridLatitudes = latitudeAxis.points
  if (gridLongitudes.length < 2 || gridLatitudes.length < 2) return null
  if (gridLatitudes[0] >= MAX_LATITUDE || gridLatitudes[gridLatitudes.length - 1] <= -MAX_LATITUDE) return null

  const gridValuesOfPoints = gridValues({ geoJson, getProperty, latitudes: latitudeAxis, longitudes: longitudeAxis })
  if (emptyBorder) emptyGridBorder(gridValuesOfPoints, gridLatitudes.length, gridLongitudes.length)
  const { min, max } = valueRange(gridValuesOfPoints)
  if (!(max >= min)) return null
  if (emptyValue !== undefined) fillEmpty(gridValuesOfPoints, emptyValue)
  const { latitudes, longitudes, values } = reduceGrid(gridValuesOfPoints, gridLatitudes, gridLongitudes)

  const bandThresholds = typeof thresholds === 'number' ? countedThresholds(min, max, thresholds) : thresholds
  const scale = pixelsPerCell(longitudes.length, latitudes.length)
  const width = (longitudes.length - 1) * scale
  const height = (latitudes.length - 1) * scale
  const pixels = renderPixels({
    latitudes,
    longitudes,
    values,
    width,
    height,
    thresholds: bandThresholds,
    colors: stackBands(bandThresholds, bandColor),
    // edgeFade counts cells of the grid as given, so on a reduced grid it spans fewer, larger cells.
    edgeFade: (edgeFade * (longitudes.length - 1)) / (gridLongitudes.length - 1),
    rowEdgeFade: (edgeFade * (latitudes.length - 1)) / (gridLatitudes.length - 1),
  })
  return {
    pixels,
    width,
    height,
    bounds: [
      [latitudes[0], longitudes[0]],
      [latitudes[latitudes.length - 1], longitudes[longitudes.length - 1]],
    ],
  }
}

/** NaN where the grid has no finite value. Row i is latitudes[i], and column j is longitudes[j]. */
export function gridValues<T>({
  geoJson,
  getProperty,
  latitudes,
  longitudes,
}: {
  geoJson: FeatureCollection<Point, T>
  getProperty: (properties: T) => number | string | null | undefined
  latitudes: GridAxis
  longitudes: GridAxis
}): Float64Array {
  const columns = longitudes.points.length
  const distances = new Float64Array(latitudes.points.length * columns).fill(Infinity)
  const values = new Float64Array(latitudes.points.length * columns).fill(NaN)
  for (const feature of geoJson.features) {
    const [lon, lat] = feature.geometry.coordinates
    const row = nearestIndex(latitudes, lat)
    const column = nearestIndex(longitudes, lon)
    if (row === undefined || column === undefined) continue
    const value = finiteValue(getProperty(feature.properties))
    if (Number.isNaN(value)) continue
    const cell = row * columns + column
    const distance = gapToRun(latitudes, row, lat) + gapToRun(longitudes, column, lon)
    // On a tie, the later feature wins, so a finite value can replace an earlier one at the same place.
    if (distance <= distances[cell]) {
      distances[cell] = distance
      values[cell] = value
    }
  }
  return values
}

export function emptyGridBorder(values: Float64Array, rows: number, columns: number): void {
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < columns; j++) {
      if (i === 0 || i > rows - 3 || j === 0 || j > columns - 3) values[i * columns + j] = NaN
    }
  }
}

export function valueRange(values: Float64Array): { min: number; max: number } {
  let min = Infinity
  let max = -Infinity
  for (const value of values) {
    if (Number.isNaN(value)) continue
    if (value < min) min = value
    if (value > max) max = value
  }
  return { min, max }
}

function fillEmpty(values: Float64Array, emptyValue: number): void {
  for (let k = 0; k < values.length; k++) if (Number.isNaN(values[k])) values[k] = emptyValue
}

export function pixelsPerCell(columns: number, rows: number): number {
  return Math.max(1, Math.min(MAX_SCALE, Math.floor(MAX_IMAGE_SIZE / Math.max(columns - 1, rows - 1))))
}

/** The indices of an axis that stay, evenly spread, with the first and the last, so at most MAX_IMAGE_SIZE cells stay. */
export function keptIndices(points: number): number[] {
  const cells = points - 1
  if (cells <= MAX_IMAGE_SIZE) return Array.from({ length: points }, (_, index) => index)
  return Array.from({ length: MAX_IMAGE_SIZE + 1 }, (_, k) => Math.round((k * cells) / MAX_IMAGE_SIZE))
}

/**
 * For each index of the axis, the position in kept of the nearest kept index. The first and last kept indices take only
 * themselves, so the edge of the grid, and an emptied border, stay as they are.
 */
function nearestKept(points: number, kept: number[]): Int32Array {
  const owner = new Int32Array(points)
  const last = kept.length - 1
  let k = 0
  for (let index = 0; index < points; index++) {
    while (k + 1 < last && kept[k + 1] - index < index - kept[k]) k++
    owner[index] = index === 0 ? 0 : index === points - 1 ? last : Math.max(1, Math.min(last - 1, k))
  }
  return owner
}

/**
 * A grid of at most MAX_IMAGE_SIZE cells on each axis. Each kept point takes the largest value of the points nearest to
 * it, so a narrow peak still shows, where a sample between the points would step over it.
 */
export function reduceGrid(
  values: Float64Array,
  latitudes: number[],
  longitudes: number[],
): { latitudes: number[]; longitudes: number[]; values: Float64Array } {
  if (Math.max(latitudes.length, longitudes.length) - 1 <= MAX_IMAGE_SIZE) return { latitudes, longitudes, values }
  const keptRows = keptIndices(latitudes.length)
  const keptColumns = keptIndices(longitudes.length)
  const rowOwner = nearestKept(latitudes.length, keptRows)
  const columnOwner = nearestKept(longitudes.length, keptColumns)
  const reduced = new Float64Array(keptRows.length * keptColumns.length).fill(NaN)
  for (let row = 0; row < latitudes.length; row++) {
    for (let column = 0; column < longitudes.length; column++) {
      const value = values[row * longitudes.length + column]
      const at = rowOwner[row] * keptColumns.length + columnOwner[column]
      if (value > reduced[at] || Number.isNaN(reduced[at])) reduced[at] = value
    }
  }
  return {
    latitudes: keptRows.map(row => latitudes[row]),
    longitudes: keptColumns.map(column => longitudes[column]),
    values: reduced,
  }
}

/** The fractional grid column of the middle of each pixel column, evenly spaced in longitude. */
export function columnPositions(longitudes: number[], width: number): Float64Array {
  const west = longitudes[0]
  const east = longitudes[longitudes.length - 1]
  return Float64Array.from({ length: width }, (_, x) =>
    gridPosition(longitudes, west + ((x + 0.5) / width) * (east - west)),
  )
}

/**
 * The fractional grid row of the middle of each pixel row, from north to south. Leaflet stretches an image linearly in
 * Web Mercator, so the rows are evenly spaced in Mercator y, not in latitude.
 */
export function rowPositions(latitudes: number[], height: number): Float64Array {
  const northY = mercatorY(latitudes[latitudes.length - 1])
  const southY = mercatorY(latitudes[0])
  return Float64Array.from({ length: height }, (_, y) =>
    gridPosition(latitudes, latitudeOfMercatorY(northY + ((y + 0.5) / height) * (southY - northY))),
  )
}

/**
 * The alpha of a pixel from the weight of the corners of its cell that have a value: 1 at a weight of 0.75 or more, and
 * 0 at 0.25 or less. So next to an empty grid point, the image fades out around the middle of the cell, about where the
 * bands of L.contour end. L.contour counts an empty point as 0, so its higher bands end farther from that point.
 */
export function edgeAlpha(weight: number): number {
  return Math.min(1, Math.max(0, 2 * weight - 0.5))
}

/**
 * The alpha and value of a pixel that covers empty points, written to pixel as [alpha, value]. The alpha is the mean
 * edge alpha over its samples, each in the cell it falls in and weighted by rowWeights and columnWeights, or equally
 * where they are undefined. Where the pixel middle is drawn, with an edge alpha above 0, the value is the one there, as
 * for a pixel that needs no samples. Elsewhere it is the largest among the drawn samples, so a lone value whose cell
 * the middle misses, or a narrow peak, stays visible as it does through reduceGrid.
 *
 * In one pixel row the row samples are the same, so pixels with equal column weights whose column samples fall at the
 * same offsets in their cells, over cells with the same empty corners, share the coverage and the drawn samples through
 * cache, which the caller clears for each row.
 */
export function coveredPixel(
  values: Float64Array,
  rows: number,
  columns: number,
  rowSamples: Float64Array,
  columnSamples: Float64Array,
  rowMiddle: number,
  columnMiddle: number,
  pixel: Float64Array,
  cache?: Map<number, Map<number, Map<number, DrawnSamples>>>,
  masks: Uint8Array = cornerMasks(values, rows, columns),
  rowWeights?: Float64Array,
  columnWeights?: Float64Array,
): void {
  const firstRowCell = cellOf(rowSamples[0], rows)
  const lastRowCell = cellOf(rowSamples[rowSamples.length - 1], rows)
  const firstColumnCell = cellOf(columnSamples[0], columns)
  const lastColumnCell = cellOf(columnSamples[columnSamples.length - 1], columns)
  const columnSpan = lastColumnCell - firstColumnCell
  let byMasks: Map<number, DrawnSamples> | undefined
  let maskKey = 0
  if (
    cache &&
    !columnWeights &&
    columnSamples.length < 16 &&
    (lastRowCell - firstRowCell + 1) * (columnSpan + 1) <= 9
  ) {
    for (let i = firstRowCell; i <= lastRowCell; i++)
      for (let j = firstColumnCell; j <= lastColumnCell; j++) maskKey = maskKey * 16 + masks[i * (columns - 1) + j]
    const step = columnSamples.length > 1 ? columnSamples[1] - columnSamples[0] : 0
    const patternKey =
      Math.round((columnSamples[0] - firstColumnCell) * 1e6) * 256 + columnSamples.length * 16 + columnSpan
    const stepKey = Math.round(step * 1e6)
    let byPattern = cache.get(stepKey)
    if (!byPattern) cache.set(stepKey, (byPattern = new Map()))
    byMasks = byPattern.get(patternKey)
    if (!byMasks) byPattern.set(patternKey, (byMasks = new Map()))
    const known = byMasks.get(maskKey)
    if (known) {
      finishPixel(
        values,
        rows,
        columns,
        masks,
        rowMiddle,
        columnMiddle,
        firstRowCell * columns + firstColumnCell,
        known,
        pixel,
      )
      return
    }
  }
  let alphaSum = 0
  const rowShare = 1 / rowSamples.length
  const columnShare = 1 / columnSamples.length
  const drawn: number[] = []
  for (let sy = 0; sy < rowSamples.length; sy++) {
    const row = rowSamples[sy]
    const rowCell = cellOf(row, rows)
    const ti = row - rowCell
    const maskRow = rowCell * (columns - 1)
    for (let sx = 0; sx < columnSamples.length; sx++) {
      const column = columnSamples[sx]
      const columnCell = cellOf(column, columns)
      const tj = column - columnCell
      const mask = masks[maskRow + columnCell]
      const weight = maskWeight(mask, ti, tj)
      const alpha = edgeAlpha(weight)
      if (alpha === 0) continue
      alphaSum += alpha * (rowWeights ? rowWeights[sy] : rowShare) * (columnWeights ? columnWeights[sx] : columnShare)
      if (!isEndOfDrawnRun(masks, maskRow, ti, columnSamples, sx, columnCell, columns)) continue
      cornerWeights(mask, ti, tj, weight, scratchWeights)
      drawn.push((rowCell - firstRowCell) * columns + columnCell - firstColumnCell, ...scratchWeights)
    }
  }
  const samples = { coverage: alphaSum, drawn: Float64Array.from(drawn) }
  byMasks?.set(maskKey, samples)
  finishPixel(
    values,
    rows,
    columns,
    masks,
    rowMiddle,
    columnMiddle,
    firstRowCell * columns + firstColumnCell,
    samples,
    pixel,
  )
}

/**
 * The coverage of a pixel, and for each of its samples with an edge alpha above 0, five numbers: the index of the first
 * corner of its cell from the first corner of the pixel, then the weights of the four corners that give its value.
 */
type DrawnSamples = { coverage: number; drawn: Float64Array }

/**
 * In one cell and one sample row, the weight and the value both change monotonically from west to east, so the drawn
 * samples form one run and the largest value is at one of its ends.
 */
function isEndOfDrawnRun(
  masks: Uint8Array,
  maskRow: number,
  ti: number,
  columnSamples: Float64Array,
  sx: number,
  columnCell: number,
  columns: number,
): boolean {
  const drawnInCell = (s: number) => {
    if (s < 0 || s >= columnSamples.length) return false
    const column = columnSamples[s]
    if (cellOf(column, columns) !== columnCell) return false
    return edgeAlpha(maskWeight(masks[maskRow + columnCell], ti, column - columnCell)) > 0
  }
  return !drawnInCell(sx - 1) || !drawnInCell(sx + 1)
}

function finishPixel(
  values: Float64Array,
  rows: number,
  columns: number,
  masks: Uint8Array,
  rowMiddle: number,
  columnMiddle: number,
  firstCorner: number,
  { coverage, drawn }: DrawnSamples,
  pixel: Float64Array,
) {
  pixel[0] = coverage
  const i = cellOf(rowMiddle, rows)
  const j = cellOf(columnMiddle, columns)
  const mask = masks[i * (columns - 1) + j]
  const weight = maskWeight(mask, rowMiddle - i, columnMiddle - j)
  if (edgeAlpha(weight) > 0) {
    cornerWeights(mask, rowMiddle - i, columnMiddle - j, weight, scratchWeights)
    pixel[1] = sampleValue(values, i * columns + j, columns, scratchWeights, 0)
    return
  }
  let largest = -Infinity
  for (let k = 0; k < drawn.length; k += 5) {
    const value = sampleValue(values, firstCorner + drawn[k], columns, drawn, k + 1)
    if (value > largest) largest = value
  }
  pixel[1] = largest
}

const scratchWeights = new Float64Array(4)

/** The weights of the corners of a cell with a value at ti and tj in it, out of their sum, weight. */
function cornerWeights(mask: number, ti: number, tj: number, weight: number, out: Float64Array) {
  out[0] = mask & 1 ? ((1 - ti) * (1 - tj)) / weight : 0
  out[1] = mask & 2 ? ((1 - ti) * tj) / weight : 0
  out[2] = mask & 4 ? (ti * (1 - tj)) / weight : 0
  out[3] = mask & 8 ? (ti * tj) / weight : 0
}

/**
 * The value at a sample from the corners of its cell and their weights, drawn[w] to drawn[w + 3]. It blends offsets
 * from the first corner with weight, so equal corners give exactly their value, not 1 ulp below a threshold that
 * equals it.
 */
export function sampleValue(values: Float64Array, at: number, columns: number, drawn: Float64Array, w: number): number {
  const w00 = drawn[w]
  const w01 = drawn[w + 1]
  const w10 = drawn[w + 2]
  const w11 = drawn[w + 3]
  const v00 = w00 ? values[at] : 0
  const v01 = w01 ? values[at + 1] : 0
  const v10 = w10 ? values[at + columns] : 0
  const v11 = w11 ? values[at + columns + 1] : 0
  const base = w00 ? v00 : w01 ? v01 : w10 ? v10 : v11
  return base + (v00 - base) * w00 + (v01 - base) * w01 + (v10 - base) * w10 + (v11 - base) * w11
}

function cellOf(position: number, points: number): number {
  return Math.min(Math.floor(position), points - 2)
}

function maskWeight(mask: number, ti: number, tj: number): number {
  return (
    (mask & 1 ? (1 - ti) * (1 - tj) : 0) +
    (mask & 2 ? (1 - ti) * tj : 0) +
    (mask & 4 ? ti * (1 - tj) : 0) +
    (mask & 8 ? ti * tj : 0)
  )
}

/**
 * Per cell, the bits 1, 2, 4 and 8 for its corners with a value: first row first column, first row second column, then
 * the second row.
 */
export function cornerMasks(values: Float64Array, rows: number, columns: number): Uint8Array {
  const masks = new Uint8Array((rows - 1) * (columns - 1))
  for (let i = 0; i < rows - 1; i++) {
    for (let j = 0; j < columns - 1; j++) {
      const at = i * columns + j
      masks[i * (columns - 1) + j] =
        (Number.isNaN(values[at]) ? 0 : 1) |
        (Number.isNaN(values[at + 1]) ? 0 : 2) |
        (Number.isNaN(values[at + columns]) ? 0 : 4) |
        (Number.isNaN(values[at + columns + 1]) ? 0 : 8)
    }
  }
  return masks
}

/**
 * For each pixel on an axis, from the fractional grid positions of its edges: the first and last grid points its area
 * touches, where its samples fall, one for each 1/MAX_SCALE cell, and their weights. Neighbor pixels share an edge, so
 * every grid position is in the area of a pixel. The weight of a sample is the share of the map width of the pixel that
 * it stands for, with mapCoordinate giving the map coordinate at a grid position, so a narrow cell of an uneven axis
 * counts for its width, not for its share of the samples. It is undefined where the samples stand for equal widths.
 */
export function pixelFootprints(
  edges: Float64Array,
  points: number,
  mapCoordinate: (position: number) => number,
): { first: Int32Array; last: Int32Array; samples: Float64Array[]; weights: (Float64Array | undefined)[] } {
  const pixels = edges.length - 1
  const first = new Int32Array(pixels)
  const last = new Int32Array(pixels)
  const samples: Float64Array[] = []
  const weights: (Float64Array | undefined)[] = []
  for (let k = 0; k < pixels; k++) {
    const start = Math.max(0, Math.min(edges[k], edges[k + 1]))
    const end = Math.min(points - 1, Math.max(edges[k], edges[k + 1]))
    const cells = end - start
    // A quarter sample of slack, so a pixel row at 4 per cell that Web Mercator stretches a little keeps 1 sample.
    const count = Math.max(1, Math.ceil(cells * MAX_SCALE - 0.25))
    // A small margin, so a pixel whose edges fall on grid points does not reach into the cells beyond them.
    first[k] = Math.max(0, Math.floor(start + 1e-9))
    last[k] = Math.min(points - 1, Math.max(first[k], Math.ceil(end - 1e-9)))
    samples.push(Float64Array.from({ length: count }, (_, s) => start + ((s + 0.5) / count) * cells))
    weights.push(sampleWidths(start, cells, count, mapCoordinate))
  }
  return { first, last, samples, weights }
}

function sampleWidths(
  start: number,
  cells: number,
  count: number,
  mapCoordinate: (position: number) => number,
): Float64Array | undefined {
  const width = Math.abs(mapCoordinate(start + cells) - mapCoordinate(start))
  if (count === 1 || !(width > 0)) return undefined
  const shares = Float64Array.from(
    { length: count },
    (_, s) =>
      Math.abs(mapCoordinate(start + ((s + 1) / count) * cells) - mapCoordinate(start + (s / count) * cells)) / width,
  )
  return shares.every(share => Math.abs(share * count - 1) < 1e-9) ? undefined : shares
}

/** The map coordinate at a fractional grid position, between the coordinates of the axis. */
export function axisCoordinate(axis: number[], position: number): number {
  const low = Math.min(Math.floor(position), axis.length - 2)
  return axis[low] + (position - low) * (axis[low + 1] - axis[low])
}

/** The fractional grid column of each edge between pixel columns, from the west edge to the east edge. */
export function columnEdges(longitudes: number[], width: number): Float64Array {
  const west = longitudes[0]
  const east = longitudes[longitudes.length - 1]
  return Float64Array.from({ length: width + 1 }, (_, x) =>
    gridPosition(longitudes, west + (x / width) * (east - west)),
  )
}

/** The fractional grid row of each edge between pixel rows, from the north edge to the south edge, in Mercator y. */
export function rowEdges(latitudes: number[], height: number): Float64Array {
  const northY = mercatorY(latitudes[latitudes.length - 1])
  const southY = mercatorY(latitudes[0])
  return Float64Array.from({ length: height + 1 }, (_, y) =>
    gridPosition(latitudes, latitudeOfMercatorY(northY + (y / height) * (southY - northY))),
  )
}

/** A smoothstep, so the fade has no visible start. */
export function edgeFadeAlpha(cells: number, width: number): number {
  if (!(width > 0)) return 1
  const t = Math.min(1, Math.max(0, cells / width))
  return t * t * (3 - 2 * t)
}

function edgeFadeAlphas(positions: Float64Array, first: number, last: number, width: number): Float64Array {
  return positions.map(position => edgeFadeAlpha(Math.min(position - first, last - position), width))
}

/** RGBA rows from north to south. */
export function renderPixels({
  latitudes,
  longitudes,
  values,
  width,
  height,
  thresholds,
  colors,
  edgeFade = 0,
  rowEdgeFade = edgeFade,
}: {
  latitudes: number[]
  longitudes: number[]
  values: Float64Array
  width: number
  height: number
  thresholds: number[]
  colors: Uint8ClampedArray
  edgeFade?: number
  rowEdgeFade?: number
}): Uint8ClampedArray {
  const pixels = new Uint8ClampedArray(width * height * 4)
  // A pixel at full alpha takes the four bytes of its band color as they are, so it can copy them in one write.
  const pixelWords = new Uint32Array(pixels.buffer)
  const colorWords = new Uint32Array(Uint8ClampedArray.from(colors).buffer)
  const columns = longitudes.length
  const columnOfPixel = columnPositions(longitudes, width)
  const rowOfPixel = rowPositions(latitudes, height)
  const columnFade = edgeFadeAlphas(columnOfPixel, 0, columns - 1, edgeFade)
  // Leaflet cuts the image off at MAX_LATITUDE, so the fade runs to there, not to the grid edge.
  const rowFade = edgeFadeAlphas(
    rowOfPixel,
    gridPosition(latitudes, -MAX_LATITUDE),
    gridPosition(latitudes, MAX_LATITUDE),
    rowEdgeFade,
  )
  const columnOfCell = new Int32Array(width)
  const columnWeight = new Float64Array(width)
  for (let x = 0; x < width; x++) {
    columnOfCell[x] = Math.min(Math.floor(columnOfPixel[x]), columns - 2)
    columnWeight[x] = columnOfPixel[x] - columnOfCell[x]
  }
  const rows = latitudes.length
  const hasGaps = values.some(Number.isNaN)
  const columnFootprint = hasGaps
    ? pixelFootprints(columnEdges(longitudes, width), columns, position => axisCoordinate(longitudes, position))
    : undefined
  const rowFootprint = hasGaps
    ? pixelFootprints(rowEdges(latitudes, height), rows, position => mercatorY(axisCoordinate(latitudes, position)))
    : undefined
  const rowCache = new Map<number, Map<number, Map<number, DrawnSamples>>>()
  const masks = hasGaps ? cornerMasks(values, rows, columns) : new Uint8Array(0)
  const blend = new Float64Array(2)
  for (let y = 0; y < height; y++) {
    const i0 = Math.min(Math.floor(rowOfPixel[y]), rows - 2)
    const ti = rowOfPixel[y] - i0
    rowCache.clear()
    for (let x = 0; x < width; x++) {
      let filledInEveryCell = 15
      let filledInSomeCell = 0
      if (rowFootprint && columnFootprint) {
        const firstRow = rowFootprint.first[y]
        const lastRow = rowFootprint.last[y]
        const firstColumn = columnFootprint.first[x]
        const lastColumn = columnFootprint.last[x]
        for (let i = firstRow; i < Math.max(lastRow, firstRow + 1); i++) {
          for (let j = firstColumn; j < Math.max(lastColumn, firstColumn + 1); j++) {
            const mask = masks[Math.min(i, rows - 2) * (columns - 1) + Math.min(j, columns - 2)]
            filledInEveryCell &= mask
            filledInSomeCell |= mask
          }
        }
      }
      let value: number
      let coverage = 1
      if (filledInEveryCell === 15) {
        const j0 = columnOfCell[x]
        const tj = columnWeight[x]
        const v00 = values[i0 * columns + j0]
        const v01 = values[i0 * columns + j0 + 1]
        const v10 = values[(i0 + 1) * columns + j0]
        const v11 = values[(i0 + 1) * columns + j0 + 1]
        const w01 = (1 - ti) * tj
        const w10 = ti * (1 - tj)
        const w11 = ti * tj
        // A blend of the values themselves can round 1 ulp below equal corners, under a threshold that equals them. A
        // blend of their offsets from one corner is exact there.
        const offsetSum = (v01 - v00) * w01 + (v10 - v00) * w10 + (v11 - v00) * w11
        value = v00 + offsetSum / ((1 - ti) * (1 - tj) + w01 + w10 + w11)
      } else {
        if (filledInSomeCell === 0 || !rowFootprint || !columnFootprint) continue
        const rowSamples = rowFootprint.samples[y]
        const columnSamples = columnFootprint.samples[x]
        coveredPixel(
          values,
          rows,
          columns,
          rowSamples,
          columnSamples,
          rowOfPixel[y],
          columnOfPixel[x],
          blend,
          rowCache,
          masks,
          rowFootprint.weights[y],
          columnFootprint.weights[x],
        )
        coverage = blend[0]
        value = blend[1]
      }
      const alpha = coverage * rowFade[y] * columnFade[x]
      if (alpha === 0) continue
      const colorOffset = countThresholdsAtOrBelow(thresholds, value) * 4
      if (colors[colorOffset + 3] === 0) continue
      if (alpha === 1) {
        pixelWords[y * width + x] = colorWords[colorOffset >> 2]
        continue
      }
      const pixel = (y * width + x) * 4
      pixels[pixel] = colors[colorOffset]
      pixels[pixel + 1] = colors[colorOffset + 1]
      pixels[pixel + 2] = colors[colorOffset + 2]
      pixels[pixel + 3] = colors[colorOffset + 3] * alpha
    }
  }
  return pixels
}

function encodePng(pixels: Uint8ClampedArray, width: number, height: number): string | null {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) return null
  let image: ImageData
  try {
    image = context.createImageData(width, height)
  } catch (error) {
    // A browser that cannot give a canvas this large throws here.
    if (error instanceof RangeError) return null
    throw error
  }
  image.data.set(pixels)
  context.putImageData(image, 0, 0)
  const url = canvas.toDataURL('image/png')
  // iOS Safari counts every canvas against one memory limit until it is collected, so a long animation would run out.
  canvas.width = 0
  canvas.height = 0
  // A browser that cannot encode a canvas this large gives an empty data URL.
  return url === 'data:,' ? null : url
}

export function countedThresholds(min: number, max: number, count: number): number[] {
  if (max > min) return linearThresholds(min, max, count)
  return count >= 1 ? [min] : []
}

/** The thresholds of L.contour: d3.range(min, max, (max - min) / count). */
export function linearThresholds(min: number, max: number, count: number): number[] {
  const step = (max - min) / count
  return Array.from({ length: count }, (_, k) => min + k * step).filter(t => t < max)
}

export function countThresholdsAtOrBelow(thresholds: number[], value: number): number {
  if (!(value >= thresholds[0])) return 0
  let low = 0
  let high = thresholds.length
  while (high - low > 1) {
    const middle = (low + high) >> 1
    if (thresholds[middle] <= value) low = middle
    else high = middle
  }
  return high
}

/**
 * Entry k is the color of a value at or above the first k thresholds, after source-over blending of those k bands from
 * low to high, as the stacked polygons of L.contour.
 */
export function stackBands(thresholds: number[], bandColor: (threshold: number) => BandColor): Uint8ClampedArray {
  const colors = new Uint8ClampedArray((thresholds.length + 1) * 4)
  let alpha = 0
  let red = 0
  let green = 0
  let blue = 0 // premultiplied
  thresholds.forEach((threshold, k) => {
    const [r, g, b, a] = bandColor(threshold)
    const bandAlpha = Number.isFinite(a) ? Math.min(1, Math.max(0, a)) : 0
    red = r * bandAlpha + red * (1 - bandAlpha)
    green = g * bandAlpha + green * (1 - bandAlpha)
    blue = b * bandAlpha + blue * (1 - bandAlpha)
    alpha = bandAlpha + alpha * (1 - bandAlpha)
    if (alpha > 0) {
      colors[(k + 1) * 4] = red / alpha
      colors[(k + 1) * 4 + 1] = green / alpha
      colors[(k + 1) * 4 + 2] = blue / alpha
      colors[(k + 1) * 4 + 3] = alpha * 255
    }
  })
  return colors
}

export function parseColor(color: string): [number, number, number] {
  const match = /^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/.exec(color)
  if (match) return [Number(match[1]), Number(match[2]), Number(match[3])]
  if (/^#[0-9a-f]{6}$/i.test(color)) {
    return [parseInt(color.slice(1, 3), 16), parseInt(color.slice(3, 5), 16), parseInt(color.slice(5, 7), 16)]
  }
  throw new Error(`Unsupported color: ${color}`)
}

/** The fractional index of `value` in the ascending `axis`, clamped to the axis. */
export function gridPosition(axis: number[], value: number): number {
  if (value <= axis[0]) return 0
  const last = axis.length - 1
  if (value >= axis[last]) return last
  let low = 0
  let high = last
  while (high - low > 1) {
    const middle = (low + high) >> 1
    if (axis[middle] <= value) low = middle
    else high = middle
  }
  return low + (value - axis[low]) / (axis[high] - axis[low])
}

function mercatorY(lat: number): number {
  const clamped = Math.max(-MAX_LATITUDE, Math.min(MAX_LATITUDE, lat))
  return Math.log(Math.tan(Math.PI / 4 + (clamped * Math.PI) / 360))
}

function latitudeOfMercatorY(y: number): number {
  return (360 / Math.PI) * Math.atan(Math.exp(y)) - 90
}
