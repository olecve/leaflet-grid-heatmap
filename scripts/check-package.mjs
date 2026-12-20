// Packs the package and type-checks it from a new TypeScript project, as a user installs it. The tests of the source
// cannot catch a type that the tarball leaves out, or a file that a build left in dist.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const project = mkdtempSync(join(tmpdir(), 'leaflet-grid-heatmap-'))
const run = (command, args) => execFileSync(command, args, { cwd: project, stdio: ['ignore', 'pipe', 'inherit'] })

try {
  execFileSync('npm', ['pack', '--pack-destination', project, '--silent'], { cwd: root, stdio: 'ignore' })
  const tarball = readdirSync(project).find(file => file.endsWith('.tgz'))
  const files = run('tar', ['-tzf', tarball]).toString().split('\n')
  const maps = files.filter(file => file.endsWith('.d.ts.map'))
  if (maps.length > 0)
    throw new Error(`The tarball ships declaration maps to sources it leaves out: ${maps.join(', ')}`)

  writeFileSync(join(project, 'package.json'), JSON.stringify({ name: 'check', private: true, type: 'module' }))
  writeFileSync(
    join(project, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: { module: 'NodeNext', strict: true, noEmit: true, skipLibCheck: false, types: [] },
      include: ['main.ts'],
    }),
  )
  writeFileSync(
    join(project, 'main.ts'),
    `import {
  type BandColor,
  type HeatmapImage,
  type HeatmapOptions,
  type ThresholdContour,
  createFrameCache,
  createFrameSwitcher,
  createHeatmapImage,
  createThresholdContours,
  parseColor,
} from '@olecve/leaflet-grid-heatmap'
import L from 'leaflet'

const switcher = createFrameSwitcher(L.map('map'))
const color: BandColor = [...parseColor('#ff7f00'), 0.5]
const options: HeatmapOptions<{ value: number }> = {
  geoJson: { type: 'FeatureCollection', features: [] },
  getProperty: properties => properties.value,
  thresholds: 5,
  bandColor: () => color,
}
const image: HeatmapImage | null = createFrameCache<HeatmapImage | null>()(
  options,
  'key',
  () => createHeatmapImage(options),
)
if (image) switcher.show(L.imageOverlay(image.url, image.bounds))
const contours: ThresholdContour[] = createThresholdContours({ latitudes: [0, 1], longitudes: [0, 1], values: [[0, 1], [1, 0]], thresholds: [0.5] })
console.log(contours.length)
`,
  )
  run('npm', ['install', '--silent', '--no-audit', '--no-fund', tarball, 'leaflet@^1.9', '@types/leaflet@^1.9'])
  execFileSync(join(root, 'node_modules', '.bin', 'tsc'), ['-p', 'tsconfig.json'], { cwd: project, stdio: 'inherit' })
  console.log(`The packed ${tarball} type-checks from a new TypeScript project.`)
} finally {
  rmSync(project, { recursive: true, force: true })
}
