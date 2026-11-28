// Saves 24 frames of PM2.5 over the Po Valley, 3 hours apart, from the CAMS European air quality forecast through
// Open-Meteo. The points lie on the 0.1° grid of the model, so each one is a grid cell, not an interpolation.
import { writeFile } from 'node:fs/promises'

const VARIABLE = { name: 'PM2.5', parameter: 'pm2_5' }
// The WHO 24-hour guideline for PM2.5. The demo colors only the air above it.
const COLOR_FROM = 15
const DOMAIN = 'cams_europe'
const STEP = 0.1
const LATITUDES = range(43.5, 46.5, STEP)
const LONGITUDES = range(7, 14.5, STEP)
const HOURS_BETWEEN_FRAMES = 3
const BATCH = 100
// The free API allows 600 calls a minute, and a location may count as one call.
const PAUSE_MS = 11_000
const OUTPUT = new URL('../demo/data.json', import.meta.url)

function range(first, last, step) {
  const count = Math.round((last - first) / step) + 1
  return Array.from({ length: count }, (_, k) => Number((first + k * step).toFixed(1)))
}

async function fetchBatch(points) {
  const url = new URL('https://air-quality-api.open-meteo.com/v1/air-quality')
  url.search = new URLSearchParams({
    latitude: points.map(p => p.lat).join(','),
    longitude: points.map(p => p.lon).join(','),
    hourly: VARIABLE.parameter,
    domains: DOMAIN,
    past_days: '3',
    forecast_days: '0',
    timezone: 'GMT',
  })
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Open-Meteo answered ${response.status}: ${await response.text()}`)
  const body = await response.json()
  return Array.isArray(body) ? body : [body]
}

const points = LATITUDES.flatMap(lat => LONGITUDES.map(lon => ({ lat, lon })))
const series = []
for (let k = 0; k < points.length; k += BATCH) {
  if (k > 0) await new Promise(resolve => setTimeout(resolve, PAUSE_MS))
  series.push(...(await fetchBatch(points.slice(k, k + BATCH))))
  console.log(`${Math.min(k + BATCH, points.length)} of ${points.length} points`)
}

const times = series[0].hourly.time.filter((_, h) => h % HOURS_BETWEEN_FRAMES === 0)
const frames = times.map((_, f) =>
  LATITUDES.map((_, i) =>
    LONGITUDES.map((_, j) => {
      const value = series[i * LONGITUDES.length + j].hourly[VARIABLE.parameter][f * HOURS_BETWEEN_FRAMES]
      return value === null ? null : Math.round(value * 10) / 10
    }),
  ),
)

const data = {
  variable: VARIABLE.name,
  unit: 'µg/m³',
  colorFrom: COLOR_FROM,
  source: 'CAMS European air quality forecast, through the Open-Meteo air quality API',
  license: 'CC BY 4.0',
  fetched: new Date().toISOString(),
  latitudes: LATITUDES,
  longitudes: LONGITUDES,
  times: times.map(time => `${time}Z`),
  frames,
}
await writeFile(OUTPUT, JSON.stringify(data) + '\n')
console.log(`Saved ${frames.length} frames of ${LATITUDES.length} × ${LONGITUDES.length} points to demo/data.json`)
