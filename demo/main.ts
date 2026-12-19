import L from 'leaflet'

import {
  type BandColor,
  type ThresholdContour,
  createFrameCache,
  createFrameSwitcher,
  createHeatmapImage,
  createThresholdContours,
  parseColor,
} from '../src/index.js'
import '../src/layerFade.css'
import { COLOR_FROM, FRAMES, LATITUDES, LONGITUDES, MAX, TIMES, UNIT, VALUES, VARIABLE } from './data.js'

import 'leaflet/dist/leaflet.css'

const RAINBOW = ['#0000ff', '#00ff00', '#ffff00', '#ff7f00', '#ff0000'].map(parseColor)
const BAND_ALPHA: Record<string, number> = { 12: 0.25, 150: 0.04, 450: 0.015 }

const map = L.map('mapid').fitBounds([
  [LATITUDES[0], LONGITUDES[0]],
  [LATITUDES[LATITUDES.length - 1], LONGITUDES[LONGITUDES.length - 1]],
])
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
}).addTo(map)
map.attributionControl.setPrefix(false)
map.attributionControl.addAttribution(
  `${VARIABLE}: <a href="https://atmosphere.copernicus.eu/">CAMS</a> via <a href="https://open-meteo.com/">Open-Meteo.com</a>, <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>`,
)

const LOWEST = COLOR_FROM

const playButton = document.querySelector<HTMLButtonElement>('#play')!
const stepButton = document.querySelector<HTMLButtonElement>('#step')!
const bandsSelect = document.querySelector<HTMLSelectElement>('#bands')!
const rendererSelect = document.querySelector<HTMLSelectElement>('#renderer')!
const frameReadout = document.querySelector<HTMLParagraphElement>('#frame')!
const statsReadout = document.querySelector<HTMLParagraphElement>('#stats')!

const switcher = createFrameSwitcher(map)
const getOrBuildImage = createFrameCache<L.ImageOverlay | null>()
let contours: L.GeoJSON | null = null
let current = 0
let timer: number | undefined
let lastBuildMs = 0

/** The color of a value from 0 to 1 on the palette, interpolated between its stops. */
function paletteColor(position: number): [number, number, number] {
  const scaled = Math.min(1, Math.max(0, position)) * (RAINBOW.length - 1)
  const low = Math.floor(Math.min(scaled, RAINBOW.length - 2))
  const t = scaled - low
  return [0, 1, 2].map(c => Math.round(RAINBOW[low][c] + (RAINBOW[low + 1][c] - RAINBOW[low][c]) * t)) as [
    number,
    number,
    number,
  ]
}

function thresholds(count: number): number[] {
  return Array.from({ length: count }, (_, k) => LOWEST + ((MAX - LOWEST) * k) / count)
}

function bandColor(count: number) {
  return (threshold: number): BandColor => [...paletteColor((threshold - LOWEST) / (MAX - LOWEST)), BAND_ALPHA[count]]
}

function showImage(frame: number, count: number) {
  contours?.remove()
  contours = null
  const layer = getOrBuildImage(FRAMES[frame], String(count), () => {
    const start = performance.now()
    const image = createHeatmapImage({
      geoJson: FRAMES[frame],
      getProperty: properties => properties.value,
      thresholds: thresholds(count),
      bandColor: bandColor(count),
      grid: { latitudes: LATITUDES, longitudes: LONGITUDES },
      emptyValue: 0,
      edgeFade: 5,
    })
    lastBuildMs = performance.now() - start
    return image ? L.imageOverlay(image.url, image.bounds, { interactive: false }) : null
  })
  switcher.show(layer)
}

function showContours(frame: number, count: number) {
  switcher.clear()
  const start = performance.now()
  const color = bandColor(count)
  const bands = createThresholdContours({
    latitudes: LATITUDES,
    longitudes: LONGITUDES,
    values: VALUES[frame],
    thresholds: thresholds(count),
  }).filter(band => band.coordinates.length > 0)
  const layer = L.geoJSON(bands, {
    interactive: false,
    style: feature => {
      const [r, g, b, alpha] = color((feature?.geometry as ThresholdContour).value)
      return { stroke: false, fillColor: `rgb(${r}, ${g}, ${b})`, fillOpacity: alpha }
    },
  })
  contours?.remove()
  contours = layer.addTo(map)
  lastBuildMs = performance.now() - start
}

function show() {
  const count = Number(bandsSelect.value)
  if (rendererSelect.value === 'svg') showContours(current, count)
  else showImage(current, count)
  frameReadout.textContent = `${TIMES[current].replace('T', ' ').replace('Z', ' UTC')} · frame ${current + 1} of ${FRAMES.length} · max ${MAX} ${UNIT} · colors from ${COLOR_FROM} ${UNIT}`
}

function step() {
  current = (current + 1) % FRAMES.length
  show()
}

playButton.addEventListener('click', () => {
  if (timer === undefined) {
    timer = window.setInterval(step, 700)
    playButton.textContent = 'Pause'
  } else {
    window.clearInterval(timer)
    timer = undefined
    playButton.textContent = 'Play'
  }
})
stepButton.addEventListener('click', step)
bandsSelect.addEventListener('change', show)
rendererSelect.addEventListener('change', show)

let frameCount = 0
let lastSecond = performance.now()
function countFrames(now: number) {
  frameCount++
  if (now - lastSecond >= 1000) {
    statsReadout.textContent = `${Math.round((frameCount * 1000) / (now - lastSecond))} fps · last build ${lastBuildMs.toFixed(0)} ms`
    frameCount = 0
    lastSecond = now
  }
  requestAnimationFrame(countFrames)
}
requestAnimationFrame(countFrames)

show()
