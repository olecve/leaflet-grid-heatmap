# @olecve/leaflet-grid-heatmap

[![CI](https://github.com/olecve/leaflet-grid-heatmap/actions/workflows/ci.yml/badge.svg)](https://github.com/olecve/leaflet-grid-heatmap/actions/workflows/ci.yml)
[![Deploy demo](https://github.com/olecve/leaflet-grid-heatmap/actions/workflows/deploy-demo.yml/badge.svg)](https://github.com/olecve/leaflet-grid-heatmap/actions/workflows/deploy-demo.yml)

Colors gridded data on a Leaflet map, for example a forecast of wind speed or air pollution. The package draws each
frame of the grid as one PNG image of stacked color bands, and crossfades from one frame to the next during playback.

One image is cheap for the browser to draw. Hundreds of stacked SVG contour polygons are not, and they slow down an
animation that plays on top of them.

Requires Leaflet 1.9, on the default Web Mercator map (`L.CRS.EPSG3857`). The image rows are spaced for Web Mercator, so
on another CRS the image is out of place. Like Leaflet, the image stops at 85.05° north and south.

[Live demo](https://olecve.github.io/leaflet-grid-heatmap/)

## Demo

Run `npm install`, then `npm run demo`. The demo plays 3 days of PM2.5 over the Po Valley in northern Italy, every 3
hours, and compares the image with SVG contours of the same bands.

The data is a snapshot in `demo/data.json`, from the
[CAMS European air quality forecast](https://atmosphere.copernicus.eu/) through the
[Open-Meteo air quality API](https://open-meteo.com/en/docs/air-quality-api), under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Run `npm run refresh-demo-data` to replace it with the last 3
days. It takes about 3 minutes, to stay within the rate limit of the free API.

## Install

```sh
npm install @olecve/leaflet-grid-heatmap leaflet@^1.9
```

With TypeScript, also install the Leaflet types, which the types of this package use:

```sh
npm install --save-dev @types/leaflet@^1.9
```

## Example

```js
import { createFrameCache, createFrameSwitcher, createHeatmapImage, parseColor } from '@olecve/leaflet-grid-heatmap'
import L from 'leaflet'

const map = L.map('map').setView([60, 30], 6)
map.attributionControl.setPrefix(false)
const switcher = createFrameSwitcher(map)
const getOrBuild = createFrameCache()
const [r, g, b] = parseColor('#ff7f00')

// frame: a GeoJSON FeatureCollection of points, one for each grid point, with a numeric property.
function showFrame(frame) {
  const layer = getOrBuild(frame, 'speed', () => {
    const image = createHeatmapImage({
      geoJson: frame,
      getProperty: properties => properties.speed,
      thresholds: 50,
      bandColor: () => [r, g, b, 0.05],
    })
    return image ? L.imageOverlay(image.url, image.bounds, { interactive: false }) : null
  })
  switcher.show(layer)
}
```

## How the bands work

The thresholds split the range of the values into bands. A pixel takes the color of every band whose threshold is at or
below its value, stacked from low to high with source-over blending. Many bands at a low alpha give a smooth gradient. A
few bands at a high alpha give distinct steps. This is the look of stacked contour polygons, as drawn by `L.contour`.

## API

- `createHeatmapImage(options)` builds the image of one frame. It returns `{ url, bounds }`. It returns `null` when the
  grid has fewer than two points on an axis, when no grid point has a value, or when the browser gives no 2D canvas
  context or cannot draw or encode the canvas. The image is at most 1024 pixels on each axis, and the grid gets 1 to 4
  pixels per cell. A grid of more than 1024 cells on an axis is reduced first to 1024 cells, with points kept evenly
  across it. Each kept point takes the largest value of the points nearest to it, after `emptyValue` fills the empty
  ones, so a peak one point wide still shows, but the image reads higher than the grid between peaks. The first and last
  points keep only their own values, so an emptied border stays empty. `edgeFade` still counts cells of the grid as
  given, while the fade next to an empty point spans half a cell of the reduced grid. An empty point next to a value
  takes that value there, so a gap one point wide closes, and the image and the contours of the same grid line up only
  on a grid of at most 1024 cells on each axis. Rows are spaced evenly in Web Mercator, not in latitude, so on a grid
  that spans many latitudes, a cell near the equator gets fewer pixels than one near a pole. The options are:
  - `geoJson`: a `FeatureCollection` of points.
  - `getProperty(properties)`: the value of a feature. A numeric string counts as its number. Any other value that is
    not a finite number, such as `null`, `NaN` or `Infinity`, counts as empty.
  - `thresholds`: a count of thresholds, evenly spaced between the minimum and the maximum of the values, or the
    thresholds in ascending order. When every value is the same, a count gives one band, at that value.
  - `bandColor(threshold)`: the color of the band, as `[r, g, b, alpha]`, with `r`, `g` and `b` from 0 to 255 and
    `alpha` from 0 to 1.
  - `grid`: the axes, as `{ latitudes, longitudes }`. Without it, the axes are the coordinates of the features.
    Coordinates at most 0.00001° (about 1 m) above a grid point are on that point, so float noise, or coordinates
    written with 6 decimals, add no rows. A grid step must be more than that. A feature takes the grid point nearest to
    it, and a feature farther than 0.00001° from the coordinates of every grid point is left out. When two features land
    on one grid point, the nearer one wins, and on a tie the later one. A feature with an empty value does not replace
    the value of another feature.
  - `emptyValue`: the value of an empty grid point: one with no feature, or with a value that counts as empty. Without
    it, such a point stays empty, and the image fades out half a cell before it. A value with empty neighbors on all
    sides still shows: it reaches a quarter of a cell at full alpha and fades out by three quarters of a cell along each
    axis, an area of about 0.7 square cells in all. At fewer than 4 pixels per cell, each pixel takes the share of this
    that falls within it, so a lone value covers the same area at any size, spread more thinly: at 1 pixel per cell,
    over 4 pixels at about 17% alpha. Such a pixel takes the value at its middle, as any other pixel does, or where its
    middle is not drawn, the largest value it draws, so a narrow peak stays visible. The area counts in map units, so on
    an uneven axis a value in a cluster of narrow cells covers its own narrow share of a pixel.
  - `edgeFade`: the width, in grid cells, over which the image fades out towards the edges of the grid. Without it, the
    image stops at the edges, which shows as a straight line where the values there are high.
  - `emptyBorder`: when `true`, empties the first row and column of the grid and the last two of each, before the
    thresholds. Use it to line the image up with contours of a grid whose border was emptied that way, on a grid of at
    most 1024 cells on each axis. Without it, every grid point counts.
- `createFrameSwitcher(map)` gives `show(layer)` and `clear()`. `show` crossfades from the shown image overlay to a new
  one over 500 ms. A frame fades in to the opacity that its overlay has when the switcher takes it: 1 unless the overlay
  was made with another, for example `L.imageOverlay(url, bounds, { opacity: 0.7 })`. A later `setOpacity` on an overlay
  the switcher holds is not kept: it goes when the frame fades. The first frame shows at once. When the user prefers
  reduced motion, the tab is hidden, or the browser has no Web Animations API, the frames switch without a fade. The
  switcher shows the overlays in a pane of its own, `switcher.pane`, and blends them with `plus-lighter`. Each fade
  starts where its frame is, so the frames of the switcher add up to one frame all through a fade, and its strength
  moves straight from its value at the step to the opacity of the new overlay, also when the steps come faster than the
  fade. The pane has a z-index of 350, between the tiles and the overlay pane, so vectors draw over the data. To change
  that, set `switcher.pane.style.zIndex`. A frame that the switcher added gets its own pane, blending and opacity back
  when it goes. A frame that other code removes is no longer the switcher's. On steps faster than the fade, at most 3
  frames are on the map: the oldest goes, and the next oldest takes over its opacity. A new frame waits at opacity 0
  until the browser has decoded its image, for at most 250 ms, and only then fades in, so for that moment it comes on
  top of the 3. A later step replaces a frame that still waits. An overlay that is already on the map moves into the
  pane when it is shown. With `preferCanvas: true`, the canvas of the overlay pane covers the frames, so for interactive
  frames raise `switcher.pane.style.zIndex` above 400.
- `createFrameCache()` gives `getOrBuild(frame, key, build)`. It builds a value once for each frame object and key, and
  forgets it when the frame object is garbage collected.
- `createThresholdContours({ latitudes, longitudes, values, thresholds })` gives the same bands as GeoJSON
  `MultiPolygon`s, one for each threshold, for example for an SVG layer on a still map. `values` is row by row, rows
  from `latitudes`, with `null` for an empty grid point. An empty grid point, or a value that is not a finite number,
  counts as 0 here, while the image fades out around it. Pass `emptyValue: 0` to `createHeatmapImage` for an image that
  matches the polygons, on a grid of at most 1024 cells on each axis, which the image does not reduce. The polygons use
  the axes as given, so give both the same grid, without coordinates 0.00001° or less apart. Polygons have no edge fade,
  so they stop at the edges of the grid. Exterior rings run counterclockwise and holes clockwise, as RFC 7946 asks, for
  any order of the axes. d3-geo expects the opposite order, so reverse each ring before you draw the polygons with it.
  `values` must have one row for each latitude and one value in each row for each longitude, or the function throws a
  `RangeError` that names the first row that does not match. Once it matches, an axis with fewer than 2 points gives no
  polygons.
- `parseColor(color)` turns `#rrggbb` or `rgb(r, g, b)` into `[r, g, b]`.

## License

MIT
