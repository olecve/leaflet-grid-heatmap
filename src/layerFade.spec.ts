import L from 'leaflet'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { FADE_MS, FADING_FRAME_CLASS, createFrameSwitcher } from './layerFade.js'

function createMap() {
  const layers = new Set<L.Layer>()
  const panes = new Map<string, HTMLElement>()
  return {
    panes,
    createPane: vi.fn((name: string) => {
      const pane = document.createElement('div')
      panes.set(name, pane)
      return pane
    }),
    hasLayer: vi.fn((layer: L.Layer) => layers.has(layer)),
    addLayer: vi.fn((layer: L.Layer) => layers.add(layer)),
    removeLayer: vi.fn((layer: L.Layer) => layers.delete(layer)),
  }
}

function createLayer() {
  const element = document.createElement('img')
  const layer = {
    options: {} as L.ImageOverlayOptions,
    opacity: 1,
    fadingWhenOpacitySet: [] as boolean[],
    setOpacity: vi.fn((opacity: number) => {
      layer.opacity = opacity
      layer.fadingWhenOpacitySet.push(element.classList.contains(FADING_FRAME_CLASS))
      element.style.opacity = String(opacity)
    }),
    addTo: vi.fn((map: ReturnType<typeof createMap>) => map.addLayer(layer as unknown as L.Layer)),
    getElement: () => element,
  }
  return layer
}

const asMap = (map: ReturnType<typeof createMap>) => map as unknown as L.Map
const asLayer = (layer: ReturnType<typeof createLayer>) => layer as unknown as L.ImageOverlay

describe('createFrameSwitcher', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  function setUp() {
    const map = createMap()
    return { map, switcher: createFrameSwitcher(asMap(map)), first: createLayer(), second: createLayer() }
  }

  it('shows the first frame at once, with no fade', () => {
    const { map, switcher, first } = setUp()

    switcher.show(asLayer(first))

    expect(first.setOpacity.mock.calls, 'a fade-in would leave the map without a heatmap for a moment').toEqual([[1]])
    expect(map.hasLayer(asLayer(first))).toBe(true)
  })

  it('crossfades to the next frame and removes the old one after the fade', () => {
    const { map, switcher, first, second } = setUp()
    switcher.show(asLayer(first))

    switcher.show(asLayer(second))
    expect(second.setOpacity.mock.calls).toEqual([[0], [1]])
    expect(first.opacity).toBe(0)
    expect(map.hasLayer(asLayer(first)), 'the old frame stays on the map while it fades out').toBe(true)

    vi.advanceTimersByTime(FADE_MS)
    expect(map.hasLayer(asLayer(first))).toBe(false)
  })

  it('gives every frame the fade class, the first one too, so that it fades out on the next step', () => {
    const { switcher, first, second } = setUp()
    switcher.show(asLayer(first))
    expect(first.getElement().classList.contains(FADING_FRAME_CLASS)).toBe(true)

    switcher.show(asLayer(second))
    expect(second.getElement().classList.contains(FADING_FRAME_CLASS)).toBe(true)
  })

  it('sets no inline transition, so that Leaflet moves the image at once after a zoom', () => {
    const { switcher, first, second } = setUp()
    switcher.show(asLayer(first))
    switcher.show(asLayer(second))

    expect(
      [first.getElement().style.transition, second.getElement().style.transition],
      'an inline transform transition makes the image ease back after the zoom has ended',
    ).toEqual(['', ''])
  })

  it('keeps a frame that comes back before its fade-out ends', () => {
    const { map, switcher, first, second } = setUp()
    switcher.show(asLayer(first))
    switcher.show(asLayer(second))

    vi.advanceTimersByTime(FADE_MS / 2)
    switcher.show(asLayer(first))
    vi.advanceTimersByTime(FADE_MS)

    expect(map.hasLayer(asLayer(first)), 'a fast step or a step back shows the same frame again').toBe(true)
    expect(first.opacity).toBe(1)
    expect(first.addTo, 'the frame was still on the map, so it is not added again').toHaveBeenCalledTimes(1)
  })

  it('removes the shown frame at once when cleared', () => {
    const { map, switcher, first } = setUp()
    switcher.show(asLayer(first))

    switcher.clear()

    expect(map.hasLayer(asLayer(first)), 'the contours replace the image at once when the player stops').toBe(false)
  })

  it('fades a new frame in, with the fade class on before its opacity goes to 1', () => {
    const { switcher, first, second } = setUp()
    switcher.show(asLayer(first))
    switcher.show(asLayer(second))

    expect(second.fadingWhenOpacitySet, 'without the class at that moment, the frame shows at once').toEqual([
      false,
      true,
    ])
  })

  it('shows a fading-out frame that comes back after an empty frame at once', () => {
    const { switcher, first } = setUp()
    switcher.show(asLayer(first))
    switcher.show(null)

    vi.advanceTimersByTime(FADE_MS / 2)
    switcher.show(asLayer(first))

    expect(first.opacity).toBe(1)
    expect(first.fadingWhenOpacitySet.at(-1), 'with the class on, the frame would fade up from 0').toBe(false)
    expect(first.getElement().classList.contains(FADING_FRAME_CLASS), 'it fades out on the next step').toBe(true)
  })

  it('applies opacity 1 to a fading-out frame that comes back before the fade class goes back on', () => {
    const { switcher, first } = setUp()
    switcher.show(asLayer(first))
    switcher.show(null)
    const flush = vi.spyOn(window, 'getComputedStyle')
    const addClass = vi.spyOn(first.getElement().classList, 'add')

    switcher.show(asLayer(first))

    const opacityAt = first.setOpacity.mock.invocationCallOrder.at(-1)!
    const classAt = addClass.mock.invocationCallOrder.at(-1)!
    expect(
      flush.mock.invocationCallOrder.some(order => order > opacityAt && order < classAt),
      'without a style flush between them, the browser fades the frame up from 0',
    ).toBe(true)
  })

  it('removes the frames that still fade out when cleared', () => {
    const { map, switcher, first, second } = setUp()
    const third = createLayer()
    switcher.show(asLayer(first))
    switcher.show(asLayer(second))
    switcher.show(asLayer(third))

    switcher.clear()

    expect(
      [first, second, third].map(layer => map.hasLayer(asLayer(layer))),
      'the old frames would stay on the map until their fade ends',
    ).toEqual([false, false, false])
  })

  it('leaves only the last frame after fast steps', () => {
    const { map, switcher, first, second } = setUp()
    const third = createLayer()
    switcher.show(asLayer(first))
    switcher.show(asLayer(second))
    switcher.show(asLayer(third))

    vi.advanceTimersByTime(FADE_MS)

    expect([first, second, third].map(layer => map.hasLayer(asLayer(layer)))).toEqual([false, false, true])
  })

  it('does nothing when an empty frame follows nothing', () => {
    const { map, switcher } = setUp()

    switcher.show(null)

    expect(map.addLayer).not.toHaveBeenCalled()
    expect(map.removeLayer).not.toHaveBeenCalled()
  })

  it('removes the old frame at once while the system asks for reduced motion', () => {
    const { map, switcher, first, second } = setUp()
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(prefers-reduced-motion: reduce)' }))
    switcher.show(asLayer(first))

    switcher.show(asLayer(second))
    vi.advanceTimersByTime(0)

    expect(map.hasLayer(asLayer(first)), 'the setting is read at each step, not once at page load').toBe(false)
  })

  it('adds the frames up in an isolated pane of its own, so a crossfade does not go pale', () => {
    const { map, switcher, first, second } = setUp()

    switcher.show(asLayer(first))
    switcher.show(asLayer(second))

    const [[paneName, pane]] = map.panes
    expect(pane.style.isolation, 'the frames would add up with the layers below the pane').toBe('isolate')
    for (const layer of [first, second]) {
      expect(layer.options.pane).toBe(paneName)
      expect(layer.getElement().style.mixBlendMode).toBe('plus-lighter')
    }
  })

  it('gives each switcher a pane of its own', () => {
    const map = createMap()
    createFrameSwitcher(asMap(map))
    createFrameSwitcher(asMap(map))
    expect(map.panes.size).toBe(2)
  })

  it('removes the frames still fading out when a frame shows at once after an empty one', () => {
    const { map, switcher, first, second } = setUp()

    switcher.show(asLayer(first))
    switcher.show(null)
    switcher.show(asLayer(second))

    expect(map.hasLayer(asLayer(first)), 'added up with the new frame, it would make the map too bright').toBe(false)
    expect(map.hasLayer(asLayer(second))).toBe(true)
  })
})
