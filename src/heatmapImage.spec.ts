import { FeatureCollection, Point } from 'geojson'
import L from 'leaflet'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { axisOfCoordinates } from './gridAxis.js'
import {
  BandColor,
  MAX_LATITUDE,
  axisCoordinate,
  columnPositions,
  cornerMasks,
  countThresholdsAtOrBelow,
  countedThresholds,
  coveredPixel,
  createHeatmapImage,
  edgeAlpha,
  edgeFadeAlpha,
  emptyGridBorder,
  gridPosition,
  gridValues,
  heatmapPixels,
  keptIndices,
  linearThresholds,
  parseColor,
  pixelFootprints,
  pixelsPerCell,
  reduceGrid,
  renderPixels,
  rowPositions,
  sampleValue,
  stackBands,
  valueRange,
} from './heatmapImage.js'

function points(...features: [number, number, number][]): FeatureCollection<Point, { value: number }> {
  return {
    type: 'FeatureCollection',
    features: features.map(([lon, lat, value]) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [lon, lat] },
      properties: { value },
    })),
  }
}

describe('countedThresholds', () => {
  it('spreads a count of thresholds over the range of the values', () => {
    expect(countedThresholds(0, 10, 5)).toEqual([0, 2, 4, 6, 8])
  })

  it('gives one threshold, at the value, when every value is the same', () => {
    expect(countedThresholds(0, 0, 5), 'a frame of calm wind still draws its first band').toEqual([0])
  })

  it('gives no threshold for a count of 0, also when every value is the same', () => {
    expect([countedThresholds(0, 10, 0), countedThresholds(3, 3, 0)]).toEqual([[], []])
  })
})

describe('linearThresholds', () => {
  it('spaces the thresholds evenly from min, below max, as L.contour does', () => {
    expect(linearThresholds(0, 10, 5)).toEqual([0, 2, 4, 6, 8])
  })
})

describe('countThresholdsAtOrBelow', () => {
  const thresholds = [1, 2, 4, 8]

  it('counts no threshold for a value below the first one, or for NaN', () => {
    expect(countThresholdsAtOrBelow(thresholds, 0.5)).toBe(0)
    expect(countThresholdsAtOrBelow(thresholds, NaN)).toBe(0)
  })

  it('counts a threshold that equals the value, as the band covers the values at or above it', () => {
    expect(countThresholdsAtOrBelow(thresholds, 1)).toBe(1)
    expect(countThresholdsAtOrBelow(thresholds, 4)).toBe(3)
  })

  it('counts the thresholds of uneven bands, such as the bands of a log scale', () => {
    expect(countThresholdsAtOrBelow(thresholds, 3)).toBe(2)
    expect(countThresholdsAtOrBelow(thresholds, 100)).toBe(4)
  })

  it('gives a value just above a threshold that band, however close the thresholds are', () => {
    const close = linearThresholds(1e-14, 0.0094, 450)
    expect(countThresholdsAtOrBelow(close, close[1] + 1e-12)).toBe(2)
  })
})

describe('gridValues', () => {
  it('puts each feature at its row and column, and NaN where the grid has no feature', () => {
    const values = gridValues({
      geoJson: points([10, 50, 1], [12, 50, 2], [11, 51, 3], [99, 50, 4]),
      getProperty: p => p.value,
      latitudes: axisOfCoordinates([50, 51]),
      longitudes: axisOfCoordinates([10, 11, 12]),
    })
    expect(Array.from(values)).toEqual([1, NaN, 2, NaN, 3, NaN])
  })

  it('puts a feature within 0.00001° of a grid point on that point', () => {
    const values = gridValues({
      geoJson: points([10.0000001, 50, 1], [11.000004, 50.000001, 2], [11.5, 50, 3]),
      getProperty: p => p.value,
      latitudes: axisOfCoordinates([50]),
      longitudes: axisOfCoordinates([10, 11, 12]),
    })
    expect(Array.from(values), 'the feature at 11.5 is between two grid points').toEqual([1, 2, NaN])
  })

  it('keeps the feature nearest to a grid point, in any order of the features', () => {
    const near = [11, 50, 2] as [number, number, number]
    const off = [11.000005, 50, 99] as [number, number, number]
    const valueAt11 = (...features: [number, number, number][]) =>
      gridValues({
        geoJson: points(...features),
        getProperty: p => p.value,
        latitudes: axisOfCoordinates([50]),
        longitudes: axisOfCoordinates([10, 11, 12]),
      })[1]
    expect([valueAt11(near, off), valueAt11(off, near)], 'the last feature used to win').toEqual([2, 2])
  })

  it('empties a value that is not a finite number', () => {
    const values = gridValues({
      geoJson: points([10, 50, Infinity], [11, 50, -Infinity], [12, 50, NaN], [13, 50, 0]),
      getProperty: p => p.value,
      latitudes: axisOfCoordinates([50]),
      longitudes: axisOfCoordinates([10, 11, 12, 13]),
    })
    expect(Array.from(values), 'an Infinity would stretch a count of thresholds to nothing').toEqual([NaN, NaN, NaN, 0])
  })

  it('empties a null value, not counts it as 0', () => {
    const values = gridValues({
      geoJson: points([10, 50, 1]),
      getProperty: () => null,
      latitudes: axisOfCoordinates([50]),
      longitudes: axisOfCoordinates([10]),
    })
    expect(Array.from(values)).toEqual([NaN])
  })

  it('puts a feature anywhere in a run of coordinates on the grid point of the run', () => {
    const values = gridValues({
      geoJson: points([10, 51.000008, 7]),
      getProperty: p => p.value,
      latitudes: axisOfCoordinates([51, 51.000008, 52]),
      longitudes: axisOfCoordinates([10, 11]),
    })
    expect(Array.from(values)).toEqual([7, NaN, NaN, NaN])
  })

  it('keeps a feature inside a run over a nearer-looking one off the run, in any order', () => {
    const onRun = [10, 51.000008, 7] as [number, number, number]
    const offRun = [10, 50.999995, 99] as [number, number, number]
    const valueAt51 = (...features: [number, number, number][]) =>
      gridValues({
        geoJson: points(...features),
        getProperty: p => p.value,
        latitudes: axisOfCoordinates([51, 51.000008, 52]),
        longitudes: axisOfCoordinates([10, 11]),
      })[0]
    expect(
      [valueAt51(onRun, offRun), valueAt51(offRun, onRun)],
      'measured from 51, the feature off the run is the nearer one',
    ).toEqual([7, 7])
  })

  it('reads the value of a feature on the grid only', () => {
    const read: number[] = []
    gridValues({
      geoJson: points([10, 50, 1], [99, 50, 2]),
      getProperty: p => {
        read.push(p.value)
        return p.value
      },
      latitudes: axisOfCoordinates([50]),
      longitudes: axisOfCoordinates([10, 11]),
    })
    expect(read, 'a slow or strict getProperty would run for features of other grids').toEqual([1])
  })

  it('keeps the later of two features at the same place', () => {
    const values = gridValues({
      geoJson: points([10, 50, 1], [10, 50, 2]),
      getProperty: p => p.value,
      latitudes: axisOfCoordinates([50]),
      longitudes: axisOfCoordinates([10]),
    })
    expect(Array.from(values), 'a later feature can correct an earlier one').toEqual([2])
  })

  it('keeps a value when a nearer feature at the grid point has an empty value', () => {
    const values = gridValues({
      geoJson: points([11.000000001, 50, 7], [11, 50, NaN]),
      getProperty: p => p.value,
      latitudes: axisOfCoordinates([50]),
      longitudes: axisOfCoordinates([10, 11, 12]),
    })
    expect(values[1], 'the empty value would leave a hole').toBe(7)
  })
})

describe('emptyGridBorder', () => {
  it('empties the first row and column and the last two of each', () => {
    const values = new Float64Array(5 * 4).fill(1)
    emptyGridBorder(values, 5, 4)
    const kept = Array.from(values, (value, k) => (Number.isNaN(value) ? null : k))
    expect(kept.filter(k => k !== null)).toEqual([5, 9])
  })
})

describe('valueRange', () => {
  it('skips the empty values', () => {
    expect(valueRange(new Float64Array([NaN, 3, -1, NaN, 2]))).toEqual({ min: -1, max: 3 })
  })

  it('gives an empty range when every value is empty', () => {
    const { min, max } = valueRange(new Float64Array([NaN]))
    expect(max > min).toBe(false)
  })
})

describe('pixelsPerCell', () => {
  it('gives a small grid 4 pixels per cell', () => {
    expect(pixelsPerCell(129, 111)).toBe(4)
  })

  it('gives a large grid fewer pixels per cell, but at least 1', () => {
    expect(pixelsPerCell(401, 100)).toBe(2)
    expect(pixelsPerCell(1025, 100)).toBe(1)
  })
})

describe('keptIndices', () => {
  it('keeps every point of an axis of at most 1024 cells', () => {
    expect(keptIndices(1025)).toEqual(Array.from({ length: 1025 }, (_, k) => k))
  })

  it('keeps 1024 cells of a longer axis, evenly spread, with the first and last points', () => {
    expect(keptIndices(2049), 'every second of 2048 cells').toEqual(Array.from({ length: 1025 }, (_, k) => 2 * k))
    const kept = keptIndices(2050)
    expect(kept.length - 1, 'a whole-number step of 3 would keep only 683 cells').toBe(1024)
    expect([kept[0], kept[1], kept.at(-2), kept.at(-1)]).toEqual([0, 2, 2047, 2049])
    expect(keptIndices(1026).length - 1, 'just past the limit, the grid keeps 1024 cells, not 513').toBe(1024)
  })
})

describe('reduceGrid', () => {
  const axis = (points: number) => Array.from({ length: points }, (_, k) => k)

  it('gives a grid of at most 1024 cells as it is', () => {
    const values = new Float64Array([1, 2, 3, 4])
    expect(reduceGrid(values, [0, 1], [0, 1]).values).toBe(values)
  })

  it('gives each kept point the largest value of the points nearest to it', () => {
    const longitudes = axis(2049)
    const values = new Float64Array(2 * 2049).fill(NaN)
    values[3] = 7
    values[2049 + 3] = 2
    values[2049 + 4] = 9

    const reduced = reduceGrid(values, [0, 1], longitudes)

    expect(reduced.longitudes.slice(0, 3)).toEqual([0, 2, 4])
    expect(Array.from(reduced.values.slice(0, 3)), 'point 3 is nearest to kept point 2').toEqual([NaN, 7, NaN])
    expect(Array.from(reduced.values.slice(1025, 1028)), 'a tie goes to the lower kept point').toEqual([NaN, 2, 9])
  })

  it('gives the first and last points of an axis only their own values, so an emptied border stays empty', () => {
    const values = new Float64Array(2 * 2049).fill(5)
    values[0] = NaN
    values[2048] = NaN

    const reduced = reduceGrid(values, [0, 1], axis(2049))

    expect([reduced.values[0], reduced.values[1024]], 'a point next to the edge would fill it').toEqual([NaN, NaN])
    expect(reduced.values[1]).toBe(5)
  })

  it('keeps the first and last points of each axis, so the bounds stay', () => {
    const reduced = reduceGrid(new Float64Array(3000 * 2), [10, 20], axis(3000))
    expect([reduced.longitudes[0], reduced.longitudes.at(-1)]).toEqual([0, 2999])
    expect(reduced.latitudes).toEqual([10, 20])
  })
})

describe('gridPosition', () => {
  it('interpolates between uneven axis points', () => {
    expect(gridPosition([0, 1, 3], 2)).toBe(1.5)
  })

  it('clamps a value outside the axis to its ends', () => {
    expect(gridPosition([0, 1, 3], -5)).toBe(0)
    expect(gridPosition([0, 1, 3], 5)).toBe(2)
  })
})

describe('columnPositions', () => {
  it('places each pixel column at its middle, evenly in longitude', () => {
    expect(Array.from(columnPositions([10, 11, 12], 4))).toEqual([0.25, 0.75, 1.25, 1.75])
  })
})

describe('rowPositions', () => {
  it('starts the rows at 85.05°, where Leaflet clamps the north edge of the image', () => {
    const [northRow] = rowPositions([-80, 89.9], 10000)
    expect(-80 + northRow * 169.9, 'the row at 89.8° would sit where Leaflet draws 82°').toBeCloseTo(85.05, 2)
  })

  it('clamps at the latitude where Leaflet clamps', () => {
    const projection = L.Projection.SphericalMercator as L.Projection & { MAX_LATITUDE: number }
    expect(MAX_LATITUDE, '@types/leaflet leaves the constant out, so the code copies it').toBe(projection.MAX_LATITUDE)
  })

  it('gives distinct rows for a grid that reaches a pole', () => {
    const rows = rowPositions([-90, 0, 90], 8)
    expect(new Set(rows).size, 'the Mercator y of -90° is -Infinity, so every row read the south row').toBe(8)
  })

  it('goes from north to south', () => {
    const rows = rowPositions([0, 30, 60], 6)
    expect(rows[0]).toBeGreaterThan(rows[5])
  })

  it('spaces the rows evenly in Web Mercator, so the middle of the north row is at 49.1°, not 45°', () => {
    const latitudeOfNorthRow = 30 + (rowPositions([0, 30, 60], 2)[0] - 1) * 30
    expect(latitudeOfNorthRow).toBeCloseTo(49.1, 1)
  })
})

describe('lone values', () => {
  const colors = stackBands([0], () => [255, 0, 0, 1])
  const loneValueImage = (pixelsPerCell: number) => {
    const axis = [0, 1, 2, 3, 4]
    const values = new Float64Array(25).fill(NaN)
    values[12] = 1
    const size = 4 * pixelsPerCell
    const pixels = renderPixels({
      latitudes: axis,
      longitudes: axis,
      values,
      width: size,
      height: size,
      thresholds: [0],
      colors,
    })
    const alphas = Array.from({ length: size * size }, (_, k) => pixels[k * 4 + 3] / 255)
    return { alphas, pixelArea: 1 / pixelsPerCell ** 2 }
  }
  const coveredCells = ({ alphas, pixelArea }: { alphas: number[]; pixelArea: number }) =>
    alphas.reduce((sum, alpha) => sum + alpha, 0) * pixelArea

  it.each([1, 2, 3, 4])('draws a value with empty neighbors at %i pixels per cell', pixelsPerCell => {
    const image = loneValueImage(pixelsPerCell)
    expect(Math.max(...image.alphas), 'a station reading must not vanish from the map').toBeGreaterThan(0)
  })

  it.each([1, 2, 3])('covers about as much of the map at %i pixels per cell as at 4', pixelsPerCell => {
    expect(
      coveredCells(loneValueImage(pixelsPerCell)) / coveredCells(loneValueImage(4)),
      'a coarse image only spreads it more thinly',
    ).toBeCloseTo(1, 1)
  })
})

describe('coveredPixel', () => {
  type Cache = NonNullable<Parameters<typeof coveredPixel>[8]>

  it('colors a pixel whose middle is on an empty point by a value it draws', () => {
    const values = new Float64Array([9, NaN, 1, 9, NaN, NaN])
    const pixel = new Float64Array(2)

    coveredPixel(values, 2, 3, Float64Array.from([0.5]), Float64Array.from([0.25, 1, 1.75]), 0.5, 1, pixel)

    expect(pixel[1], 'the pixel draws the 9 and the 1 beside its empty middle, and 9 is the largest').toBe(9)
    expect(pixel[0]).toBeGreaterThan(0)
  })

  it('keeps a narrow peak that a lower value with more weight would hide', () => {
    const values = new Float64Array(15).fill(NaN)
    values[1 * 3 + 1] = 100
    values[3 * 3 + 1] = 1
    const rowSamples = Float64Array.from({ length: 8 }, (_, s) => 1.2 + (s + 0.5) * 0.25)
    const pixel = new Float64Array(2)

    coveredPixel(values, 5, 3, rowSamples, Float64Array.from([1]), 2.2, 1, pixel)

    expect(pixel[1], 'the samples near row 3 have more weight, but the 100 near row 1 is drawn too').toBe(100)
    expect(pixel[0]).toBeGreaterThan(0)
  })

  it('colors a pixel whose middle is drawn by the value there, as a pixel that needs no samples, not by a higher value nearby', () => {
    const values = new Float64Array([NaN, NaN, NaN, 0, 10, 20])
    const samples = Float64Array.from([0.125, 0.375, 0.625, 0.875])
    const pixel = new Float64Array(2)

    coveredPixel(
      values,
      2,
      3,
      samples,
      Float64Array.from(samples, s => s + 0.5),
      0.5,
      1,
      pixel,
    )

    expect(
      pixel[1],
      'the middle is half a cell from the filled row at column 1, and a sample east of it reads 13.75',
    ).toBe(10)
  })

  it('gives pixels with the same empty corners and offsets the same result from the cache', () => {
    const values = new Float64Array([1, NaN, NaN, 2, NaN, NaN])
    const samples = Float64Array.from([0.125, 0.375, 0.625, 0.875])
    const cache: Cache = new Map()
    const second = new Float64Array(2)

    coveredPixel(values, 2, 3, samples, samples, 0.5, 0.5, new Float64Array(2), cache)
    coveredPixel(
      values,
      2,
      3,
      samples,
      Float64Array.from(samples, s => s + 1),
      0.5,
      1.5,
      second,
      cache,
    )

    expect([...[...cache.values()][0].values()][0].size, 'the two pixels have different empty corners').toBe(2)
    const uncached = new Float64Array(2)
    coveredPixel(
      values,
      2,
      3,
      samples,
      Float64Array.from(samples, s => s + 1),
      0.5,
      1.5,
      uncached,
    )
    expect(Array.from(second)).toEqual(Array.from(uncached))
  })

  it('leaves pixels with 16 samples or more out of the cache, so their count cannot reach into the offset of its key', () => {
    const values = new Float64Array([1, NaN, NaN, NaN, NaN, NaN, NaN, NaN, NaN, NaN])
    const columnSamples = Float64Array.from({ length: 18 }, (_, s) => (s + 0.5) / 4)
    const cache: Cache = new Map()

    coveredPixel(values, 2, 5, Float64Array.from([0.5]), columnSamples, 0.5, 2.25, new Float64Array(2), cache)

    expect(cache.size).toBe(0)
  })

  it('gives pixels of different widths their own result, as on an uneven longitude axis', () => {
    const values = new Float64Array([1, NaN, 1, NaN, NaN, NaN, NaN, NaN])
    const rowSamples = Float64Array.from([0.125, 0.375, 0.625, 0.875])
    const narrow = Float64Array.from([0.1, 0.2, 0.3, 0.4])
    const wide = Float64Array.from([2.1, 2.3, 2.5, 2.7])
    const cache: Cache = new Map()
    const cached = new Float64Array(2)
    const uncached = new Float64Array(2)

    coveredPixel(values, 2, 4, rowSamples, narrow, 0.5, 0.25, new Float64Array(2), cache)
    coveredPixel(values, 2, 4, rowSamples, wide, 0.5, 2.4, cached, cache)
    coveredPixel(values, 2, 4, rowSamples, wide, 0.5, 2.4, uncached)

    expect(cached[0], 'both pixels start 0.1 into a cell with only its first corner filled').toBe(uncached[0])
  })
})

describe('sampleValue', () => {
  it('gives equal corners exactly their value', () => {
    const value = 0.1 + 0.2
    const weights = Float64Array.from([0.3, 0.7 / 3, 0.7 / 3, 0.7 / 3])

    expect(sampleValue(new Float64Array([value, value, value, value]), 0, 2, weights, 0)).toBe(value)
  })

  it('skips corners without weight, which may be empty', () => {
    expect(sampleValue(new Float64Array([NaN, 4, NaN, 8]), 0, 2, Float64Array.from([0, 0.25, 0, 0.75]), 0)).toBe(7)
  })
})

describe('cornerMasks', () => {
  it('marks the corners of each cell that have a value', () => {
    expect(Array.from(cornerMasks(new Float64Array([1, NaN, 1, NaN, 1, NaN]), 2, 3))).toEqual([1 | 8, 4 | 2])
  })
})

describe('lone values on an uneven axis', () => {
  it('draws a lone value in a dense cluster over its map area, not its share of the samples', () => {
    const values = new Float64Array(18).fill(NaN)
    values[6 + 3] = 5
    const pixels = renderPixels({
      latitudes: [0, 1, 2],
      longitudes: [0, 10, 10.01, 10.02, 10.03, 20],
      values,
      width: 20,
      height: 8,
      thresholds: [0],
      colors: stackBands([0], () => [255, 0, 0, 1]),
    })

    let area = 0
    for (let k = 3; k < pixels.length; k += 4) area += pixels[k] / 255
    expect(
      area,
      'about 0.7 square cells of 0.01° by 4 pixel rows, or 0.028 pixels, where 1 pixel is 1°',
    ).toBeGreaterThan(0)
    expect(area).toBeLessThan(0.04)
  })

  it('draws a lone value at every column of an axis of feature coordinates', () => {
    let seed = 3
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    const longitudes = [...new Set(Array.from({ length: 400 }, () => Math.round(random() * 4e6) / 1e5))].sort(
      (a, b) => a - b,
    )
    const latitudes = [0, 1, 2]
    const colors = stackBands([0], () => [255, 0, 0, 1])
    const missing: number[] = []
    for (let j = 1; j < longitudes.length - 1; j++) {
      const values = new Float64Array(3 * longitudes.length).fill(NaN)
      values[longitudes.length + j] = 5
      const pixels = renderPixels({
        latitudes,
        longitudes,
        values,
        width: longitudes.length - 1,
        height: 8,
        thresholds: [0],
        colors,
      })
      if (!pixels.some((byte, k) => k % 4 === 3 && byte > 0)) missing.push(j)
    }
    expect(missing, 'pixels that share an edge leave no column between their areas').toEqual([])
  })
})

describe('lone values through heatmapPixels', () => {
  const global = (points: number) => Array.from({ length: points }, (_, k) => -85 + (170 * k) / (points - 1))

  it.each([
    ['more than 256 cells, at 1 pixel per cell', 681],
    ['more than 1024 cells, after the grid is reduced', 2049],
  ])('draws a lone value at the equator of a global grid of %s', (_, size) => {
    const latitudes = global(size)
    const longitudes = [0, 1, 2, 3, 4]
    const equator = latitudes.reduce(
      (best, latitude, k) => (Math.abs(latitude) < Math.abs(latitudes[best]) ? k : best),
      0,
    )
    const image = heatmapPixels({
      geoJson: points([longitudes[2], latitudes[equator], 1]),
      getProperty: properties => properties.value,
      thresholds: [0],
      bandColor: () => [255, 0, 0, 1],
      grid: { latitudes, longitudes },
    })!
    const alphas = Array.from({ length: image.width * image.height }, (_, k) => image.pixels[k * 4 + 3])
    expect(Math.max(...alphas), 'a pixel row near the equator spans about 2 grid rows').toBeGreaterThan(0)
  })
})

describe('pixelFootprints', () => {
  const even = (position: number) => position
  const edgesEvery = (step: number, count: number) => Float64Array.from({ length: count + 1 }, (_, k) => k * step)

  it('gives a pixel at 4 per cell one sample, at its middle, within its own cell', () => {
    const { first, last, samples } = pixelFootprints(edgesEvery(0.25, 4), 2, even)
    expect([first[1], last[1]]).toEqual([0, 1])
    expect(Array.from(samples[1])).toEqual([0.375])
  })

  it('gives a pixel row that Web Mercator stretches a little past 4 per cell 1 sample, as a pixel at 4 per cell', () => {
    expect(pixelFootprints(edgesEvery(0.27, 4), 3, even).samples[1].length, 'ceil(0.27 × 4) would give 2').toBe(1)
  })

  it('gives a pixel at 3 per cell 2 samples, so it takes its share of the coverage', () => {
    expect(pixelFootprints(edgesEvery(1 / 3, 6), 3, even).samples[1].length, 'round(4 / 3) would give 1').toBe(2)
  })

  it('gives a pixel that spans 2 cells the grid points and samples of both', () => {
    const { first, last, samples } = pixelFootprints(edgesEvery(2, 3), 7, even)
    expect([first[1], last[1]], 'the pixel spans rows 2 to 4').toEqual([2, 4])
    expect(Array.from(samples[1]), 'one for each quarter of a cell').toEqual([
      2.125, 2.375, 2.625, 2.875, 3.125, 3.375, 3.625, 3.875,
    ])
  })

  it('weighs each sample by the map width it stands for, on an uneven axis', () => {
    const longitudes = [0, 10, 10.01, 20]
    const { weights } = pixelFootprints(Float64Array.from([0, 3]), 4, position => axisCoordinate(longitudes, position))
    const shares = weights[0]!
    expect(shares.length).toBe(12)
    expect(
      shares[4] / shares[0],
      'a sample in the cell 0.01° wide stands for 1/1000 of one in the cell 10° wide',
    ).toBeCloseTo(0.001, 9)
    expect(shares.reduce((sum, share) => sum + share, 0)).toBeCloseTo(1, 12)
  })

  it('leaves the weights out where the samples stand for equal widths', () => {
    expect(pixelFootprints(edgesEvery(2, 3), 7, even).weights[1]).toBeUndefined()
  })
})

describe('edgeAlpha', () => {
  it('fades from 0 at a weight of 0.25 to 1 at a weight of 0.75', () => {
    expect([0, 0.25, 0.5, 0.75, 1].map(edgeAlpha)).toEqual([0, 0, 0.5, 1, 1])
  })
})

describe('edgeFadeAlpha', () => {
  it('rises from 0 at the edge to 1 at the fade width, half way at half the width', () => {
    expect(edgeFadeAlpha(0, 4)).toBe(0)
    expect(edgeFadeAlpha(2, 4)).toBe(0.5)
    expect(edgeFadeAlpha(4, 4)).toBe(1)
    expect(edgeFadeAlpha(9, 4), 'past the fade width').toBe(1)
  })

  it('leaves every pixel opaque without a fade width', () => {
    expect(edgeFadeAlpha(0, 0)).toBe(1)
  })
})

describe('stackBands', () => {
  it('blends each band over the bands below it', () => {
    const bandColor = (threshold: number): BandColor => (threshold === 0 ? [255, 0, 0, 0.5] : [0, 0, 255, 0.5])
    const colors = stackBands([0, 1], bandColor)
    expect(Array.from(colors.slice(4, 8))).toEqual([255, 0, 0, 128])
    expect(Array.from(colors.slice(8, 12))).toEqual([85, 0, 170, 191])
  })

  it('counts a band without a finite alpha as transparent', () => {
    expect(Array.from(stackBands([0], () => [255, 0, 0, NaN]).slice(4, 8))).toEqual([0, 0, 0, 0])
  })

  it('clamps an alpha above 1 to opaque and below 0 to transparent, before the next band blends over it', () => {
    const over = (alpha: number) =>
      Array.from(
        stackBands([0, 1], threshold => (threshold === 0 ? [255, 0, 0, alpha] : [0, 0, 255, 0.5])).slice(8, 12),
      )
    expect(over(3), 'an alpha of 3 would outweigh the blue band').toEqual([128, 0, 128, 255])
    expect(over(-1), 'an alpha of -1 would cancel the blue band').toEqual([0, 0, 255, 128])
  })

  it('gives only the transparent color of no band for no thresholds', () => {
    expect(Array.from(stackBands([], () => [255, 0, 0, 1]))).toEqual([0, 0, 0, 0])
  })
})

describe('renderPixels', () => {
  const colors = stackBands([0, 5], threshold => (threshold === 0 ? [255, 0, 0, 1] : [0, 0, 255, 1]))
  const render = (values: number[]) =>
    renderPixels({
      latitudes: [0, 1],
      longitudes: [0, 1],
      values: new Float64Array(values),
      width: 2,
      height: 2,
      thresholds: [0, 5],
      colors,
    })
  const pixel = (pixels: Uint8ClampedArray, x: number, y: number) =>
    Array.from(pixels.slice((y * 2 + x) * 4, (y * 2 + x) * 4 + 4))

  it('colors each pixel by the band of the interpolated value', () => {
    const pixels = render([0, 0, 10, 10])
    expect(pixel(pixels, 0, 0), 'the north row is near the values of 10').toEqual([0, 0, 255, 255])
    expect(pixel(pixels, 0, 1), 'the south row is near the values of 0').toEqual([255, 0, 0, 255])
  })

  it('fades out the pixels next to an empty grid point', () => {
    const pixels = render([1, 1, 1, NaN])
    expect(pixel(pixels, 1, 0)[3], 'the pixel nearest the empty point').toBeGreaterThan(0)
    expect(pixel(pixels, 1, 0)[3], 'the pixel nearest the empty point').toBeLessThan(255)
    expect(pixel(pixels, 0, 1)[3], 'the pixel farthest from the empty point').toBe(255)
  })

  it('hides a pixel far from the only corner with a value', () => {
    expect(pixel(render([1, NaN, NaN, NaN]), 1, 0)).toEqual([0, 0, 0, 0])
  })

  it('fades the pixels out towards the edges of the grid with an edge fade', () => {
    const axis = [0, 1, 2, 3, 4, 5, 6, 7, 8]
    const fading = (edgeFade: number) =>
      renderPixels({
        latitudes: axis,
        longitudes: axis,
        values: new Float64Array(81).fill(10),
        width: 32,
        height: 32,
        thresholds: [0, 5],
        colors,
        edgeFade,
      })
    const alphaAt = (pixels: Uint8ClampedArray, x: number, y: number) => pixels[(y * 32 + x) * 4 + 3]

    const faded = fading(2)
    expect(alphaAt(faded, 0, 16), 'the west edge').toBeLessThan(10)
    expect(alphaAt(faded, 4, 16), 'one cell in, half way through the fade').toBeGreaterThan(100)
    expect(alphaAt(faded, 4, 16), 'one cell in, half way through the fade').toBeLessThan(200)
    expect(alphaAt(faded, 16, 16), 'the middle, past the fade').toBe(255)
    expect(alphaAt(faded, 0, 0), 'the corner fades on both axes').toBeLessThan(alphaAt(faded, 0, 16))
    expect(alphaAt(fading(0), 0, 16), 'without an edge fade').toBe(255)
  })

  it('paints every pixel of a field of one value with that value as its threshold', () => {
    const axis = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8]
    for (const value of [5, 7.2, 0.1]) {
      const pixels = renderPixels({
        latitudes: axis,
        longitudes: axis,
        values: new Float64Array(81).fill(value),
        width: 32,
        height: 32,
        thresholds: [value],
        colors: stackBands([value], () => [255, 0, 0, 1]),
      })
      expect(
        pixels.filter((_, k) => k % 4 === 3).every(alpha => alpha === 255),
        `the blend of four corners of ${value} can round 1 ulp below ${value}`,
      ).toBe(true)
    }
  })

  it('fades out towards 85.05°, where Leaflet cuts off a grid that reaches a pole', () => {
    const latitudes = Array.from({ length: 181 }, (_, k) => k - 90)
    const pixels = renderPixels({
      latitudes,
      longitudes: [0, 1, 2, 3, 4, 5, 6, 7, 8],
      values: new Float64Array(181 * 9).fill(10),
      width: 32,
      height: 400,
      thresholds: [0, 5],
      colors,
      edgeFade: 2,
    })
    const alphaAt = (y: number) => pixels[(y * 32 + 16) * 4 + 3]
    expect([alphaAt(0), alphaAt(399)], 'a fade at ±90° is cut off, so the edges would be straight').toEqual([0, 0])
    expect(alphaAt(200)).toBe(255)
  })

  it('takes colors that are a view at any offset of a larger buffer', () => {
    const shifted = new Uint8ClampedArray(colors.length + 1)
    shifted.set(colors, 1)
    const pixels = renderPixels({
      latitudes: [0, 1],
      longitudes: [0, 1],
      values: new Float64Array([10, 10, 10, 10]),
      width: 2,
      height: 2,
      thresholds: [0, 5],
      colors: shifted.subarray(1),
    })
    expect(pixel(pixels, 0, 0), 'a view at an odd offset has no 4-byte words of its own').toEqual([0, 0, 255, 255])
  })

  it('leaves the pixels below every threshold transparent', () => {
    expect(Array.from(render([-1, -1, -1, -1]))).toEqual(new Array(16).fill(0))
  })
})

describe('heatmapPixels', () => {
  const options = {
    geoJson: points([1, 51, 5], [2, 51, 6], [1, 52, 9], [2, 52, 10]),
    getProperty: (p: { value: number }) => p.value,
    thresholds: 5,
    bandColor: (threshold: number): BandColor => [threshold * 10, 0, 0, 1],
    grid: { latitudes: [50, 51, 52, 53, 54], longitudes: [0, 1, 2, 3, 4, 5] },
  }
  const redOf = ({ pixels }: { pixels: Uint8ClampedArray }) => pixels.filter((_, k) => k % 4 === 0)
  const redNorthEastOfTen = ({ pixels, width }: { pixels: Uint8ClampedArray; width: number }) =>
    pixels[(7 * width + 8) * 4]

  it('adds no row for a coordinate with float noise, without a grid', () => {
    const withoutGrid = { ...options, grid: undefined }
    const noisy = heatmapPixels({
      ...withoutGrid,
      geoJson: points([1, 51, 5], [2, 51.0000000001, 6], [1, 52, 9], [2, 52, 10]),
    })!
    expect(noisy.height, 'one cell of 4 pixels between 51 and 52, not a third row').toBe(4)
  })

  it('gives no image for one real row that float noise split in two', () => {
    const image = heatmapPixels({
      ...options,
      grid: undefined,
      geoJson: points([1, 50, 5], [2, 50.0000000001, 6]),
    })
    expect(image, 'the image would be 1e-10° high').toBeNull()
  })

  it('still draws when one feature has a coordinate that is not a finite number', () => {
    const image = heatmapPixels({
      ...options,
      grid: undefined,
      geoJson: points([1, 51, 5], [2, 51, 6], [1, 52, 9], [2, 52, 10], [1, NaN, 7]),
    })
    expect(image?.height, 'a coordinate that is not a finite number must not break the axis').toBe(4)
  })

  it('merges near-equal values of a given grid into one grid point', () => {
    const merged = heatmapPixels({
      ...options,
      grid: { ...options.grid, latitudes: [50, 50.0000000001, 51, 52, 53, 54] },
    })!
    expect(merged.height, 'the same 4 cells as the grid without the noisy latitude').toBe(
      heatmapPixels(options)!.height,
    )
  })

  it('spans the grid, from south-west to north-east, at 4 pixels per cell', () => {
    const image = heatmapPixels(options)!
    expect(image.bounds).toEqual([
      [50, 0],
      [54, 5],
    ])
    expect([image.width, image.height]).toEqual([20, 16])
  })

  it('takes the thresholds from the features only, not from the empty value', () => {
    const image = heatmapPixels({ ...options, emptyValue: 0 })!
    expect(Math.max(...redOf(image)), 'the top band is 9, of the thresholds 5 to 9, not 8, of 0 to 8').toBe(90)
    expect(image.pixels[3], 'the north-west corner is 0, below the first threshold of 5').toBe(0)
  })

  it('interpolates towards the empty value next to an empty grid point', () => {
    expect(redNorthEastOfTen(heatmapPixels(options)!), 'without it, only the 10 counts').toBe(90)
    expect(
      redNorthEastOfTen(heatmapPixels({ ...options, emptyValue: 0 })!),
      'with it, the 10 and three 0 give about 7.7',
    ).toBe(70)
  })

  it('draws the values on the border of the grid, unless the border is emptied', () => {
    const withBorderValue = {
      ...options,
      geoJson: points([0, 51, 20], [1, 51, 5], [2, 51, 6], [1, 52, 9], [2, 52, 10]),
      thresholds: [15],
    }
    const alphas = ({ pixels }: { pixels: Uint8ClampedArray }) => pixels.filter((_, k) => k % 4 === 3)
    expect(Math.max(...alphas(heatmapPixels(withBorderValue)!)), 'the 20 on the west edge is above 15').toBe(255)
    expect(
      Math.max(...alphas(heatmapPixels({ ...withBorderValue, emptyBorder: true })!)),
      'without the 20, every value is below 15',
    ).toBe(0)
  })

  it('draws nothing, and does not throw, for no thresholds', () => {
    const image = heatmapPixels({ ...options, thresholds: [] })!
    expect(image.pixels.every(byte => byte === 0)).toBe(true)
  })

  it('draws one band, at the minimum, for a count of 1', () => {
    const image = heatmapPixels({ ...options, thresholds: 1 })!
    expect(Math.max(...redOf(image)), 'the one threshold is the minimum, 5').toBe(50)
  })

  it('gives the same pixels and bounds for axes in descending order', () => {
    const descending = heatmapPixels({
      ...options,
      grid: { latitudes: [...options.grid.latitudes].reverse(), longitudes: [...options.grid.longitudes].reverse() },
    })!
    const ascending = heatmapPixels(options)!
    expect(descending.bounds).toEqual(ascending.bounds)
    expect(descending.pixels).toEqual(ascending.pixels)
  })

  it('gives no image for fewer than 2 points on an axis, for no value, or for a grid beyond 85.05°', () => {
    expect(heatmapPixels({ ...options, grid: { ...options.grid, latitudes: [50] } })).toBeNull()
    expect(
      heatmapPixels({
        ...options,
        geoJson: points([1, 86, 5], [2, 86, 6], [1, 87, 9], [2, 87, 10]),
        grid: { ...options.grid, latitudes: [86, 87, 88] },
      }),
      'Leaflet draws a grid north of 85.05° with no height',
    ).toBeNull()
    expect(heatmapPixels({ ...options, geoJson: points([1, 51, NaN]), thresholds: [1] })).toBeNull()
  })

  it('draws one distinct value with a count of thresholds in the band of that value', () => {
    const image = heatmapPixels({ ...options, geoJson: points([1, 51, 5], [2, 51, 5], [1, 52, 5], [2, 52, 5]) })
    expect(image, 'a frame of one value would leave the map blank during playback').not.toBeNull()
    expect(Math.max(...redOf(image!)), 'the one threshold is 5').toBe(50)
  })

  it('draws numeric strings as their numbers, as plain JavaScript reads them from JSON', () => {
    const asStrings = heatmapPixels({ ...options, getProperty: p => String(p.value) })
    expect(asStrings!.pixels).toEqual(heatmapPixels(options)!.pixels)
  })

  it('draws one distinct value with thresholds that are given', () => {
    const image = heatmapPixels({
      ...options,
      geoJson: points([1, 51, 20], [2, 51, 20], [1, 52, 20], [2, 52, 20]),
      thresholds: [15],
    })
    expect(image, 'every value is above 15, so the field has one band').not.toBeNull()
    expect(Math.max(...image!.pixels.filter((_, k) => k % 4 === 3))).toBe(255)
  })

  it('keeps a count of thresholds over the finite values when one value is Infinity', () => {
    const image = heatmapPixels({
      ...options,
      geoJson: points([1, 51, 5], [2, 51, Infinity], [1, 52, 9], [2, 52, 10]),
    })!
    expect(Math.max(...redOf(image)), 'the thresholds still spread from 5 to 10').toBe(90)
  })
})

describe('parseColor', () => {
  it('reads rgb() and hex colors', () => {
    expect(parseColor('rgb(1, 2, 3)')).toEqual([1, 2, 3])
    expect(parseColor('#0a0B0c')).toEqual([10, 11, 12])
  })

  it('throws on any other color', () => {
    expect(() => parseColor('red')).toThrow('Unsupported color: red')
  })
})

describe('createHeatmapImage', () => {
  const options = {
    geoJson: points([1, 51, 5], [2, 51, 6], [3, 51, 7], [1, 52, 9], [2, 52, 10], [3, 52, 11]),
    getProperty: (p: { value: number }) => p.value,
    thresholds: 5,
    bandColor: (threshold: number): BandColor => [threshold * 10, 0, 0, 1],
  }

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('encodes the pixels as a PNG data URL over the bounds of the grid', () => {
    const putImageData = vi.fn()
    const createImageData = vi.fn((width: number, height: number) => ({
      data: new Uint8ClampedArray(width * height * 4),
    }))
    const context = { createImageData, putImageData }
    const getContext = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue(context as unknown as CanvasRenderingContext2D)
    let encodedSize: number[] = []
    const toDataURL = vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(function (
      this: HTMLCanvasElement,
    ) {
      encodedSize = [this.width, this.height]
      return 'data:image/png;base64,AAAA'
    })

    const image = createHeatmapImage(options)

    expect(image).toEqual({ url: 'data:image/png;base64,AAAA', bounds: heatmapPixels(options)!.bounds })
    expect(toDataURL).toHaveBeenCalledWith('image/png')
    expect(putImageData.mock.calls[0][0].data, 'the canvas gets the pixels of the image').toEqual(
      heatmapPixels(options)!.pixels,
    )
    const { width, height } = heatmapPixels(options)!
    const canvas = getContext.mock.contexts[0] as HTMLCanvasElement
    expect([width, height], 'a grid of 3 by 2 points gives an image wider than high').toEqual([8, 4])
    expect(encodedSize, 'swapped, the image would be drawn on its side').toEqual([width, height])
    expect([canvas.width, canvas.height], 'iOS Safari keeps the memory of a canvas until it is collected').toEqual([
      0, 0,
    ])
    expect(createImageData).toHaveBeenCalledWith(width, height)
  })

  it('keeps the image of a grid of 2000 by 1000 points within 1024 pixels on each axis, with its values drawn', () => {
    // A block of 4 by 4 grid points, not one lone point, which fades out within its first cell.
    const corner = (west: number, south: number, value: number) =>
      Array.from({ length: 16 }, (_, k): [number, number, number] => [
        Math.round((west + (k % 4) * 0.01) * 100) / 100,
        Math.round((south + Math.floor(k / 4) * 0.01) * 100) / 100,
        value,
      ])
    const longitudes = Array.from({ length: 2000 }, (_, k) => k * 0.01)
    const latitudes = Array.from({ length: 1000 }, (_, k) => 40 + k * 0.01)
    const image = heatmapPixels({
      ...options,
      geoJson: points(...corner(0, 40, 1), ...corner(19.96, 49.96, 5)),
      grid: { latitudes, longitudes },
    })!
    const alphaAt = (x: number, y: number) => image.pixels[(y * image.width + x) * 4 + 3]

    expect([image.width, image.height], 'at 1 pixel per cell, the canvas would be 1999 by 999 pixels').toEqual([
      1024, 999,
    ])
    expect(
      [alphaAt(0, image.height - 1), alphaAt(image.width - 1, 0)],
      'the values at the south-west and north-east corners',
    ).not.toContain(0)
  })

  it('keeps a peak one grid column wide on a grid of more than 1024 cells', () => {
    const longitudes = Array.from({ length: 2049 }, (_, k) => k / 100)
    const latitudes = [50, 51, 52]
    const features = latitudes.flatMap(latitude =>
      longitudes.map((longitude, column): [number, number, number] => [longitude, latitude, column === 1001 ? 9 : 1]),
    )
    const image = heatmapPixels({
      ...options,
      geoJson: points(...features),
      grid: { latitudes, longitudes },
      thresholds: [1, 5],
      bandColor: threshold => (threshold === 5 ? [255, 0, 0, 1] : [0, 0, 255, 1]),
    })!
    const row = Math.floor(image.height / 2)
    const reds = Array.from({ length: image.width }, (_, x) => image.pixels[(row * image.width + x) * 4])

    expect(
      reds.some(red => red === 255),
      'column 1001 is not kept, so only the largest value of the points nearest to a kept one shows it',
    ).toBe(true)
  })

  describe('on a grid of more than 1024 cells', () => {
    const longitudes = Array.from({ length: 2049 }, (_, k) => k / 100)
    const latitudes = [50, 51, 52]
    const everyPoint = (valueAt: (column: number) => number | null) =>
      points(
        ...latitudes.flatMap(latitude =>
          longitudes.flatMap((longitude, column): [number, number, number][] => {
            const value = valueAt(column)
            return value === null ? [] : [[longitude, latitude, value]]
          }),
        ),
      )

    it('fills empty points with emptyValue before it reduces the grid', () => {
      const image = heatmapPixels({
        ...options,
        geoJson: everyPoint(column => (column % 2 === 1 ? -5 : null)),
        grid: { latitudes, longitudes },
        emptyValue: 0,
        thresholds: [-10, -1],
        bandColor: threshold => (threshold === -1 ? [255, 0, 0, 1] : [0, 0, 255, 1]),
      })!
      const row = Math.floor(image.height / 2)

      expect(
        image.pixels[(row * image.width + Math.floor(image.width / 2)) * 4],
        'each kept point holds an empty point, which counts as 0, so the -1 band covers it',
      ).toBe(255)
    })

    it('counts edgeFade in cells of the grid as given, on each axis', () => {
      const fadeWidthsOf = (columns: number, rows: number, edgeFade: number) => {
        const longitudes = Array.from({ length: columns }, (_, k) => (k * 20) / (columns - 1))
        const latitudes = Array.from({ length: rows }, (_, k) => (k * 20) / (rows - 1))
        const image = heatmapPixels({
          ...options,
          geoJson: points([0, 0, 1], [20, 20, 1]),
          grid: { latitudes, longitudes },
          thresholds: [0],
          bandColor: () => [255, 0, 0, 1],
          emptyValue: 1,
          edgeFade,
        })!
        const alphaAt = (x: number, y: number) => image.pixels[(y * image.width + x) * 4 + 3]
        const across = Array.from({ length: image.width }, (_, x) => alphaAt(x, Math.floor(image.height / 2)))
        const down = Array.from({ length: image.height }, (_, y) => alphaAt(Math.floor(image.width / 2), y))
        const full = Math.max(...across)
        return [across.indexOf(full) / image.width, down.indexOf(full) / image.height]
      }

      const [columnFade, rowFade] = fadeWidthsOf(1025, 2049, 32)
      const [unreducedColumnFade, unreducedRowFade] = fadeWidthsOf(1025, 1025, 32)
      expect(columnFade, 'the columns are not reduced').toBeCloseTo(unreducedColumnFade, 2)
      expect(rowFade, 'a fade of 32 of 2048 grid rows spans half as much of the image as 32 of 1024').toBeCloseTo(
        unreducedRowFade / 2,
        2,
      )
    })
  })

  it('gives no image when the browser cannot encode a canvas this large', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      createImageData: (width: number, height: number) => ({ data: new Uint8ClampedArray(width * height * 4) }),
      putImageData: () => {},
    } as unknown as CanvasRenderingContext2D)
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:,')

    expect(
      createHeatmapImage(options),
      '"data:," is a valid URL of an empty image, so the overlay would be blank',
    ).toBeNull()
  })

  it('gives no image when the browser cannot give a canvas this large', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      createImageData: () => {
        throw new RangeError('Out of memory at ImageData creation')
      },
    } as unknown as CanvasRenderingContext2D)

    expect(createHeatmapImage(options)).toBeNull()
  })

  it('passes on any other error of the canvas', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      createImageData: () => {
        throw new TypeError('not a canvas error of size')
      },
    } as unknown as CanvasRenderingContext2D)

    expect(() => createHeatmapImage(options), 'a bug must not look like a grid that is too large').toThrow(TypeError)
  })

  it('gives no image when the browser gives no 2D canvas context', () => {
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    expect(createHeatmapImage(options)).toBeNull()
    expect(getContext, 'the null comes from the missing context, not from an earlier exit').toHaveBeenCalledWith('2d')
  })

  it('gives no image, and draws no canvas, when the grid gives no pixels', () => {
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext')
    expect(createHeatmapImage({ ...options, geoJson: points([1, 51, 5]) })).toBeNull()
    expect(getContext).not.toHaveBeenCalled()
  })
})
