import type { Feature, FeatureCollection, Point } from 'geojson'

import data from './data.json' with { type: 'json' }

export type Frame = FeatureCollection<Point, { value: number }>

export const {
  latitudes: LATITUDES,
  longitudes: LONGITUDES,
  times: TIMES,
  unit: UNIT,
  variable: VARIABLE,
  colorFrom: COLOR_FROM,
} = data

/** One frame as the GeoJSON points that createHeatmapImage() takes. */
function toFeatures(values: (number | null)[][]): Frame {
  const features: Feature<Point, { value: number }>[] = []
  values.forEach((row, i) =>
    row.forEach((value, j) => {
      if (value === null) return
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [LONGITUDES[j], LATITUDES[i]] },
        properties: { value },
      })
    }),
  )
  return { type: 'FeatureCollection', features }
}

export const VALUES: (number | null)[][][] = data.frames
export const FRAMES: Frame[] = VALUES.map(toFeatures)
export const MAX = Math.max(...VALUES.map(frame => Math.max(...frame.flat().map(value => value ?? 0))))
