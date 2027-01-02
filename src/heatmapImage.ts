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
 * The mean edge alpha over a pixel in a cell with an empty corner, from rowSamples × columnSamples samples. ti and tj
 * place the middle of the pixel in the cell, and rowCells and columnCells give its size in cells. So a coarse image
 * covers as much as one at MAX_SCALE pixels per cell, and a lone value shows where no pixel middle comes near it.
 */
export function coveredEdgeAlpha(
  corners: [boolean, boolean, boolean, boolean],
  ti: number,
  tj: number,
  rowCells: number,
  columnCells: number,
  rowSamples: number,
  columnSamples: number,
): number {
  let sum = 0
  for (let sy = 0; sy < rowSamples; sy++) {
    const si = Math.min(1, Math.max(0, ti + ((sy + 0.5) / rowSamples - 0.5) * rowCells))
    for (let sx = 0; sx < columnSamples; sx++) {
      const sj = Math.min(1, Math.max(0, tj + ((sx + 0.5) / columnSamples - 0.5) * columnCells))
      let weight = 0
      if (corners[0]) weight += (1 - si) * (1 - sj)
      if (corners[1]) weight += (1 - si) * sj
      if (corners[2]) weight += si * (1 - sj)
      if (corners[3]) weight += si * sj
      sum += edgeAlpha(weight)
    }
  }
  return sum / (rowSamples * columnSamples)
}

/** The size in cells of each pixel on an axis, and its samples for coveredEdgeAlpha: one for each 1/MAX_SCALE cell. */
function pixelSizesAndSamples(positions: Float64Array): { cells: Float64Array; samples: Int32Array } {
  const cells = new Float64Array(positions.length)
  const samples = new Int32Array(positions.length)
  for (let k = 0; k < positions.length; k++) {
    const before = Math.max(0, k - 1)
    const after = Math.min(positions.length - 1, k + 1)
    cells[k] = after > before ? Math.abs(positions[after] - positions[before]) / (after - before) : 1
    samples[k] = Math.max(1, Math.round(cells[k] * MAX_SCALE))
  }
  return { cells, samples }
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
  const columnPixel = pixelSizesAndSamples(columnOfPixel)
  const rowPixel = pixelSizesAndSamples(rowOfPixel)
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
  for (let y = 0; y < height; y++) {
    const i0 = Math.min(Math.floor(rowOfPixel[y]), latitudes.length - 2)
    const ti = rowOfPixel[y] - i0
    for (let x = 0; x < width; x++) {
      const j0 = columnOfCell[x]
      const tj = columnWeight[x]
      const v00 = values[i0 * columns + j0]
      const v01 = values[i0 * columns + j0 + 1]
      const v10 = values[(i0 + 1) * columns + j0]
      const v11 = values[(i0 + 1) * columns + j0 + 1]
      const w00 = (1 - ti) * (1 - tj)
      const w01 = (1 - ti) * tj
      const w10 = ti * (1 - tj)
      const w11 = ti * tj
      let base: number
      let validWeight: number
      let offsetSum: number
      let coverage = 1
      // NaN in any corner makes the sum NaN, so one check finds the common cell with four values.
      if (!Number.isNaN(v00 + v01 + v10 + v11)) {
        base = v00
        validWeight = w00 + w01 + w10 + w11
        offsetSum = (v01 - v00) * w01 + (v10 - v00) * w10 + (v11 - v00) * w11
      } else {
        base = !Number.isNaN(v00) ? v00 : !Number.isNaN(v01) ? v01 : !Number.isNaN(v10) ? v10 : v11
        validWeight = 0
        offsetSum = 0
        if (!Number.isNaN(v00)) {
          validWeight += w00
          offsetSum += (v00 - base) * w00
        }
        if (!Number.isNaN(v01)) {
          validWeight += w01
          offsetSum += (v01 - base) * w01
        }
        if (!Number.isNaN(v10)) {
          validWeight += w10
          offsetSum += (v10 - base) * w10
        }
        if (!Number.isNaN(v11)) {
          validWeight += w11
          offsetSum += (v11 - base) * w11
        }
        coverage =
          rowPixel.samples[y] * columnPixel.samples[x] === 1
            ? edgeAlpha(validWeight)
            : coveredEdgeAlpha(
                [!Number.isNaN(v00), !Number.isNaN(v01), !Number.isNaN(v10), !Number.isNaN(v11)],
                ti,
                tj,
                rowPixel.cells[y],
                columnPixel.cells[x],
                rowPixel.samples[y],
                columnPixel.samples[x],
              )
      }
      const alpha = coverage * rowFade[y] * columnFade[x]
      if (alpha === 0) continue
      // A blend of the values themselves can round 1 ulp below equal corners, under a threshold that equals them. A blend
      // of their offsets from one corner is exact there.
      // A pixel whose middle is on an empty point can still cover a value, which then gives its color.
      const value = validWeight > 0 ? base + offsetSum / validWeight : base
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
