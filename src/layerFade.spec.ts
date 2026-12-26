import L from 'leaflet'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { FADE_MS, createFrameSwitcher } from './layerFade.js'

type FakeLayer = ReturnType<typeof createLayer>

function createMap({ hasView = true } = {}) {
  const layers = new Set<L.Layer>()
  const panes = new Map<string, HTMLElement>()
  const waiting: FakeLayer[] = []
  return {
    panes,
    setView: () => waiting.splice(0).forEach(layer => layer.fire('add')),
    getPane: (name: string) => panes.get(name),
    createPane: vi.fn((name: string) => {
      const pane = document.createElement('div')
      panes.set(name, pane)
      return pane
    }),
    hasLayer: vi.fn((layer: L.Layer) => layers.has(layer)),
    addLayer: vi.fn((layer: L.Layer) => {
      layers.add(layer)
      if (hasView) (layer as unknown as FakeLayer).fire('add')
      else waiting.push(layer as unknown as FakeLayer)
    }),
    removeLayer: vi.fn((layer: L.Layer) => {
      if (layers.delete(layer) && hasView) (layer as unknown as FakeLayer).fire('remove')
    }),
  }
}

function createAnimation(keyframes: Keyframe[], options: KeyframeAnimationOptions) {
  const animation = {
    keyframes: keyframes.map(keyframe => keyframe.opacity),
    duration: options.duration,
    progress: 0 as number | null,
    currentTime: 0 as number | null,
    startTime: null as number | null,
    playState: 'running' as AnimationPlayState,
    effect: { getComputedTiming: () => ({ progress: animation.progress }) },
    onfinish: null as (() => void) | null,
    cancel: vi.fn(() => {
      animation.playState = 'idle'
    }),
    finish: () => {
      animation.playState = 'finished'
      animation.onfinish?.()
    },
  }
  return animation
}

function createLayer() {
  const element = document.createElement('img')
  const animations: ReturnType<typeof createAnimation>[] = []
  element.animate = vi.fn((keyframes: Keyframe[], options: KeyframeAnimationOptions) => {
    const animation = createAnimation(keyframes, options)
    animations.push(animation)
    return animation as unknown as Animation
  }) as unknown as typeof element.animate
  const handlers = new Map<string, (() => void)[]>()
  let added = false
  const layer = {
    // An L.ImageOverlay has opacity 1 unless it was made with another.
    options: { opacity: 1 } as L.ImageOverlayOptions,
    on: (event: string, handler: () => void) => {
      handlers.set(event, [...(handlers.get(event) ?? []), handler])
    },
    off: (event: string, handler: () => void) => {
      handlers.set(
        event,
        (handlers.get(event) ?? []).filter(other => other !== handler),
      )
    },
    handlerCount: (event: string) => (handlers.get(event) ?? []).length,
    fire: (event: string) => {
      if (event === 'add') added = true
      ;[...(handlers.get(event) ?? [])].forEach(handler => handler())
    },
    animations,
    lastFade: () => animations.at(-1)!,
    setOpacity: vi.fn((opacity: number) => {
      layer.options.opacity = opacity
      element.style.opacity = String(opacity)
    }),
    addTo: vi.fn((map: ReturnType<typeof createMap>) => map.addLayer(layer as unknown as L.Layer)),
    getElement: () => (added ? element : undefined),
    image: element,
  }
  return layer
}

function decodeLater(layer: FakeLayer) {
  let resolve!: () => void
  let reject!: () => void
  layer.image.decode = vi.fn(
    () =>
      new Promise<void>((onResolve, onReject) => {
        resolve = onResolve
        reject = onReject
      }),
  )
  return { decoded: () => resolve(), failed: () => reject() }
}

async function settle() {
  for (let k = 0; k < 5; k++) await Promise.resolve()
}

const paneOf = (map: ReturnType<typeof createMap>) => [...map.panes.keys()][0]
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

    expect(first.animations, 'a fade-in would leave the map without a heatmap for a moment').toEqual([])
    expect(first.options.opacity).toBe(1)
    expect(map.hasLayer(asLayer(first))).toBe(true)
  })

  it('crossfades to the next frame and removes the old one when its fade ends', () => {
    const { map, switcher, first, second } = setUp()
    switcher.show(asLayer(first))

    switcher.show(asLayer(second))
    expect([first.lastFade().keyframes, second.lastFade().keyframes]).toEqual([
      [1, 0],
      [0, 1],
    ])
    expect([first.lastFade().duration, second.lastFade().duration]).toEqual([FADE_MS, FADE_MS])
    expect([first.options.opacity, second.options.opacity], 'the opacity each frame keeps after its fade').toEqual([
      0, 1,
    ])
    expect(map.hasLayer(asLayer(first)), 'the old frame stays on the map while it fades out').toBe(true)

    first.lastFade().finish()
    expect(map.hasLayer(asLayer(first))).toBe(false)
  })

  it('starts every fade of a fast step where its frame is, so the opacities still add up to 1', () => {
    const { map, switcher, first, second } = setUp()
    const third = createLayer()
    switcher.show(asLayer(first))
    switcher.show(asLayer(second))
    first.lastFade().progress = 0.3
    second.lastFade().progress = 0.3

    switcher.show(asLayer(third))

    const fades = [first, second, third].map(layer => layer.lastFade())
    expect(fades.map(fade => fade.keyframes)).toEqual([
      [0.7, 0],
      [0.3, 0],
      [0, 1],
    ])
    expect(
      fades.map(fade => fade.duration),
      'with one duration for all, the opacities stay at a sum of 1 all through the fade',
    ).toEqual([FADE_MS, FADE_MS, FADE_MS])

    fades.forEach(fade => fade.finish())
    expect([first, second, third].map(layer => map.hasLayer(asLayer(layer)))).toEqual([false, false, true])
  })

  it('keeps a frame that comes back before its fade-out ends, and fades it up from where it is', () => {
    const { map, switcher, first, second } = setUp()
    switcher.show(asLayer(first))
    switcher.show(asLayer(second))
    const fadeOut = first.lastFade()
    fadeOut.progress = 0.5
    second.lastFade().progress = 0.5

    switcher.show(asLayer(first))

    expect(fadeOut.cancel, 'the old fade-out would remove the frame when it ends').toHaveBeenCalled()
    expect(first.lastFade().keyframes).toEqual([0.5, 1])
    expect(second.lastFade().keyframes).toEqual([0.5, 0])
    expect(first.addTo, 'the frame was still on the map, so it is not added again').toHaveBeenCalledTimes(1)
    first.lastFade().finish()
    expect(map.hasLayer(asLayer(first))).toBe(true)
  })

  it('takes a fade that has not drawn its first frame yet as still at its start', () => {
    const { map, switcher, first, second } = setUp()
    switcher.show(asLayer(first))
    switcher.show(asLayer(second))

    switcher.show(asLayer(first))

    expect(first.lastFade().cancel).toHaveBeenCalled()
    expect(first.animations, 'still at opacity 1, the frame needs no fade').toHaveLength(1)
    expect(map.hasLayer(asLayer(second)), 'still at opacity 0, the frame goes at once').toBe(false)
  })

  it('sets no inline transition, so that Leaflet moves the image at once after a zoom', () => {
    const { switcher, first, second } = setUp()
    switcher.show(asLayer(first))
    switcher.show(asLayer(second))

    expect(
      [first.image.style.transition, second.image.style.transition],
      'an inline transform transition makes the image ease back after the zoom has ended',
    ).toEqual(['', ''])
  })

  it('removes the shown frame at once when cleared', () => {
    const { map, switcher, first } = setUp()
    switcher.show(asLayer(first))

    switcher.clear()

    expect(map.hasLayer(asLayer(first)), 'the contours replace the image at once when the player stops').toBe(false)
  })

  it('removes the frames that still fade out when cleared, and stops their fades', () => {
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
    expect(
      [first, second, third].map(layer => layer.lastFade().cancel.mock.calls.length),
      'a fade that runs on would remove its frame later',
    ).toEqual([1, 1, 1])
  })

  it('fades the shown frame out after an empty frame', () => {
    const { switcher, first } = setUp()
    switcher.show(asLayer(first))

    switcher.show(null)

    expect(first.lastFade().keyframes).toEqual([1, 0])
  })

  it('shows a fading-out frame that comes back after an empty frame at once', () => {
    const { map, switcher, first } = setUp()
    switcher.show(asLayer(first))
    switcher.show(null)
    const fadeOut = first.lastFade()
    fadeOut.progress = 0.5

    switcher.show(asLayer(first))

    expect(fadeOut.cancel, 'the frame would keep fading out').toHaveBeenCalled()
    expect(first.animations).toHaveLength(1)
    expect(first.options.opacity).toBe(1)
    expect(map.hasLayer(asLayer(first))).toBe(true)
  })

  it('does nothing when an empty frame follows nothing', () => {
    const { map, switcher } = setUp()

    switcher.show(null)

    expect(map.addLayer).not.toHaveBeenCalled()
    expect(map.removeLayer).not.toHaveBeenCalled()
  })

  it('switches at once while the system asks for reduced motion', () => {
    const { map, switcher, first, second } = setUp()
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(prefers-reduced-motion: reduce)' }))
    switcher.show(asLayer(first))

    switcher.show(asLayer(second))

    expect(map.hasLayer(asLayer(first)), 'the setting is read at each step, not once at page load').toBe(false)
    expect(second.animations).toEqual([])
    expect(second.options.opacity).toBe(1)
  })

  it('switches at once in a browser without the Web Animations API', () => {
    const { map, switcher, first, second } = setUp()
    for (const layer of [first, second]) layer.image.animate = undefined as unknown as typeof layer.image.animate
    switcher.show(asLayer(first))

    switcher.show(asLayer(second))

    expect(map.hasLayer(asLayer(first)), 'with no animation to end, the old frame would never go').toBe(false)
    expect(second.options.opacity).toBe(1)
  })

  it('adds the frames up in an isolated pane of its own, so a crossfade does not go pale', () => {
    const { map, switcher, first, second } = setUp()

    switcher.show(asLayer(first))
    switcher.show(asLayer(second))

    const [[paneName, pane]] = map.panes
    expect(pane.style.isolation, 'the frames would add up with the layers below the pane').toBe('isolate')
    for (const layer of [first, second]) {
      expect(layer.options.pane).toBe(paneName)
      expect(layer.image.style.mixBlendMode).toBe('plus-lighter')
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

  it('blends a frame shown before the map has a view, once Leaflet adds its image', () => {
    const map = createMap({ hasView: false })
    const switcher = createFrameSwitcher(asMap(map))
    const first = createLayer()

    switcher.show(asLayer(first))
    map.setView()

    expect(first.image.style.mixBlendMode, 'its crossfades would go pale').toBe('plus-lighter')
  })

  it('gives each frame its own pane back when it removes the frame', () => {
    const { switcher, first, second } = setUp()
    first.options.pane = 'myPane'
    second.options.pane = 'otherPane'

    switcher.show(asLayer(first))
    switcher.show(asLayer(second))
    first.lastFade().finish()
    expect(first.options.pane, 'the pane of the switcher exists only on its map').toBe('myPane')

    switcher.clear()
    expect(second.options.pane).toBe('otherPane')
  })

  it('gives its pane, so the frames can go below other layers', () => {
    const { map, switcher } = setUp()
    expect(switcher.pane).toBe([...map.panes.values()][0])
  })

  it('draws the frames below the overlay pane and above the tiles', () => {
    const { switcher } = setUp()
    expect(switcher.pane.style.zIndex, 'borders drawn over the data would go under it').toBe('350')
  })

  it('takes a free pane name when one is already on the map', () => {
    const map = createMap()
    map.createPane('grid-heatmap-frames-1')
    createFrameSwitcher(asMap(map))
    expect([...map.panes.keys()], 'Leaflet would replace the pane of the same name').toEqual([
      'grid-heatmap-frames-1',
      'grid-heatmap-frames-2',
    ])
  })

  it('leaves the pane of an overlay that was on the map before it showed it', () => {
    const { map, switcher, first, second } = setUp()
    first.options.pane = 'overlayPane'
    map.addLayer(asLayer(first))

    switcher.show(asLayer(first))
    switcher.show(asLayer(second))
    first.lastFade().finish()

    expect(first.options.pane, 'Leaflet throws when it adds a layer with no pane').toBe('overlayPane')
  })

  it('gives a removed frame normal blending back, so it does not add up with the tiles elsewhere', () => {
    const { switcher, first } = setUp()

    switcher.show(asLayer(first))
    switcher.clear()

    expect(first.image.style.mixBlendMode).toBe('')
  })

  it('drops the blend of a frame removed before the map has a view', () => {
    const switcher = createFrameSwitcher(asMap(createMap({ hasView: false })))
    const first = createLayer()

    switcher.show(asLayer(first))
    switcher.clear()
    first.fire('add')

    expect(first.image.style.mixBlendMode, 'added to another map, it would add up with the tiles').toBe('')
    expect(first.handlerCount('add')).toBe(0)
  })

  it('gives a frame removed outside the switcher its own pane and normal blending back', () => {
    const { map, switcher, first } = setUp()
    first.options.pane = 'myPane'

    switcher.show(asLayer(first))
    map.removeLayer(asLayer(first))

    expect(first.options.pane, 'added to another map, Leaflet would find no pane').toBe('myPane')
    expect(first.image.style.mixBlendMode).toBe('')
  })

  it('keeps the own pane of a frame removed outside the switcher before the map has a view, and shown again', () => {
    const map = createMap({ hasView: false })
    const switcher = createFrameSwitcher(asMap(map))
    const first = createLayer()
    const second = createLayer()
    first.options.pane = 'myPane'

    switcher.show(asLayer(first))
    map.removeLayer(asLayer(first))
    switcher.show(asLayer(second))
    switcher.show(asLayer(first))
    switcher.clear()

    expect(first.options.pane, 'the pane of the switcher would become its own pane').toBe('myPane')
  })

  it('gives a removed frame the blend mode it had before', () => {
    const { switcher, first } = setUp()
    first.image.style.mixBlendMode = 'multiply'

    switcher.show(asLayer(first))
    switcher.clear()

    expect(first.image.style.mixBlendMode).toBe('multiply')
  })

  it('switches at once in a hidden tab, so the old frames do not stay on the map', () => {
    const { map, switcher, first, second } = setUp()
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    switcher.show(asLayer(first))

    switcher.show(asLayer(second))

    expect(second.animations, 'a hidden tab runs no animation frames, so the fade would not end').toEqual([])
    expect(map.hasLayer(asLayer(first))).toBe(false)
    expect(second.options.opacity).toBe(1)
  })

  it('fades a frame removed outside the switcher in from 0 when it is shown again', () => {
    const { map, switcher, first, second } = setUp()
    switcher.show(asLayer(first))
    switcher.show(asLayer(second))
    const oldFade = first.lastFade()
    oldFade.progress = 0.4

    map.removeLayer(asLayer(first))
    expect(oldFade.cancel).toHaveBeenCalled()

    switcher.show(asLayer(first))
    expect(first.lastFade().keyframes, 'from the old opacity, 0.6, the map would go too bright').toEqual([0, 1])
  })

  it('keeps a frame shown again when the finish event of its stopped fade-out still comes', () => {
    const { map, switcher, first, second } = setUp()
    switcher.show(asLayer(first))
    switcher.show(asLayer(second))
    const fadeOut = first.lastFade()
    fadeOut.progress = 0.5

    switcher.show(asLayer(first))
    fadeOut.finish()

    expect(map.hasLayer(asLayer(first)), 'the old fade-out would remove the shown frame').toBe(true)
    first.lastFade().progress = 0.5
    switcher.show(asLayer(second))
    expect(first.lastFade().keyframes, 'the fade-in is still the current fade of the frame').toEqual([0.75, 0])
  })

  it('removes a frame whose fade-out never ends, as in an iframe off screen', () => {
    const { map, switcher, first, second } = setUp()
    switcher.show(asLayer(first))
    switcher.show(asLayer(second))

    vi.advanceTimersByTime(2 * FADE_MS)

    expect(map.hasLayer(asLayer(first)), 'each step would leave one more frame on the map').toBe(false)
    expect(map.hasLayer(asLayer(second))).toBe(true)
  })

  it('does not remove a frame shown again when the fallback of its stopped fade-out comes', () => {
    const { map, switcher, first, second } = setUp()
    switcher.show(asLayer(first))
    switcher.show(asLayer(second))
    first.lastFade().progress = 0.5
    second.lastFade().progress = 0.5

    switcher.show(asLayer(first))
    first.lastFade().finish()
    vi.advanceTimersByTime(2 * FADE_MS)

    expect(map.hasLayer(asLayer(first))).toBe(true)
  })

  it('gives a removed frame the opacity it had before', () => {
    const { switcher, first, second } = setUp()
    first.options.opacity = 0.7

    switcher.show(asLayer(first))
    switcher.show(asLayer(second))
    first.lastFade().finish()

    expect(first.options.opacity, 'faded out to 0, the overlay could not be seen elsewhere').toBe(0.7)
  })

  it('shows the shown frame again after other code removed it', () => {
    const { map, switcher, first } = setUp()
    switcher.show(asLayer(first))
    map.removeLayer(asLayer(first))

    switcher.show(asLayer(first))

    expect(map.hasLayer(asLayer(first)), 'the map would stay empty').toBe(true)
    expect(first.options.opacity).toBe(1)
  })

  it('keeps at most 3 frames on fast steps, with opacities that still add up to 1', () => {
    const { map, switcher } = setUp()
    const layers = Array.from({ length: 8 }, () => createLayer())
    switcher.show(asLayer(layers[0]))

    for (const layer of layers.slice(1)) {
      for (const frame of layers) if (frame.animations.length > 0) frame.lastFade().progress = 0.5
      switcher.show(asLayer(layer))

      const onMap = layers.filter(frame => map.hasLayer(asLayer(frame)))
      expect(onMap.length, 'each step keeps a share of every old frame, so they would pile up').toBeLessThanOrEqual(3)
      const starts = onMap.map(frame => Number(frame.lastFade().keyframes[0]))
      expect(starts.reduce((sum, start) => sum + start, 0)).toBeCloseTo(1, 10)
    }
    expect(map.hasLayer(asLayer(layers[0])), 'the oldest frames go first').toBe(false)
  })

  it('gives a fade that started late, after a long task, the time it has left', () => {
    const { map, switcher, first, second } = setUp()
    switcher.show(asLayer(first))
    switcher.show(asLayer(second))
    first.lastFade().startTime = 0.2 * FADE_MS
    first.lastFade().currentTime = 0.8 * FADE_MS

    vi.advanceTimersByTime(2 * FADE_MS)
    expect(map.hasLayer(asLayer(first)), 'cut short, the old frame would go at once at opacity 0.2').toBe(true)

    vi.advanceTimersByTime(FADE_MS)
    expect(map.hasLayer(asLayer(first)), 'a fade that never ends still goes in the end').toBe(false)
  })

  it('leaves a frame that other code removed and added back to that code', () => {
    const { map, switcher, first, second } = setUp()
    switcher.show(asLayer(first))
    map.removeLayer(asLayer(first))
    map.addLayer(asLayer(first))

    switcher.show(asLayer(second))

    expect(map.hasLayer(asLayer(first)), 'the switcher let the frame go when other code removed it').toBe(true)
    expect(first.animations).toEqual([])
    expect(second.options.opacity, 'with no frame of the switcher on the map, the new one shows at once').toBe(1)
  })

  it('shows the shown frame again after other code removed it before the map had a view', () => {
    const map = createMap({ hasView: false })
    const switcher = createFrameSwitcher(asMap(map))
    const first = createLayer()
    switcher.show(asLayer(first))
    map.removeLayer(asLayer(first))

    switcher.show(asLayer(first))

    expect(map.hasLayer(asLayer(first)), 'the map would stay empty').toBe(true)
  })

  it('moves an overlay that is on the map into its pane when it shows it', () => {
    const { map, switcher, first, second } = setUp()
    switcher.show(asLayer(first))
    map.removeLayer(asLayer(first))
    map.addLayer(asLayer(first))
    first.options.opacity = 1
    switcher.show(asLayer(second))

    switcher.show(asLayer(first))

    expect(first.options.pane, 'in its own pane, it would not add up with the other frames').toBe(paneOf(map))
    expect(first.image.style.mixBlendMode).toBe('plus-lighter')
    expect(first.lastFade().keyframes, 'from its own opacity, 1, the map would go too bright').toEqual([0, 1])
    first.lastFade().finish()
    switcher.show(asLayer(second))
    first.lastFade().finish()
    expect(first.options.opacity, 'it gets its own opacity back when it goes').toBe(1)
  })

  describe('waits for the image of a new frame to decode', () => {
    it('before the crossfade starts, and keeps the old frame as it is meanwhile', async () => {
      const { map, switcher, first, second } = setUp()
      switcher.show(asLayer(first))
      const decode = decodeLater(second)

      switcher.show(asLayer(second))
      await settle()
      expect(first.animations, 'fading out next to a blank image, the map would dim').toEqual([])
      expect(map.hasLayer(asLayer(second)), 'the browser decodes an image on the map').toBe(true)
      expect(second.options.opacity).toBe(0)

      decode.decoded()
      await settle()
      expect([first.lastFade().keyframes, second.lastFade().keyframes]).toEqual([
        [1, 0],
        [0, 1],
      ])
    })

    it('and starts the crossfade anyway when the image fails to decode', async () => {
      const { switcher, first, second } = setUp()
      switcher.show(asLayer(first))
      const decode = decodeLater(second)
      vi.spyOn(second.image, 'complete', 'get').mockReturnValue(true)

      switcher.show(asLayer(second))
      decode.failed()
      await settle()

      expect(second.lastFade().keyframes, 'the frame would never show').toEqual([0, 1])
    })

    it('and starts nothing for a step that a later step replaced', async () => {
      const { map, switcher, first, second } = setUp()
      const third = createLayer()
      switcher.show(asLayer(first))
      const secondDecode = decodeLater(second)
      const thirdDecode = decodeLater(third)

      switcher.show(asLayer(second))
      switcher.show(asLayer(third))
      secondDecode.decoded()
      await settle()
      expect(second.animations, 'the old step would fade in a frame that is no longer shown').toEqual([])

      thirdDecode.decoded()
      await settle()
      expect(map.hasLayer(asLayer(second)), 'at opacity 0, the frame that never showed goes at once').toBe(false)
      expect([first.lastFade().keyframes, third.lastFade().keyframes]).toEqual([
        [1, 0],
        [0, 1],
      ])
    })

    it('and starts nothing after clear()', async () => {
      const { map, switcher, first, second } = setUp()
      switcher.show(asLayer(first))
      const decode = decodeLater(second)

      switcher.show(asLayer(second))
      switcher.clear()
      decode.decoded()
      await settle()

      expect([first, second].map(layer => map.hasLayer(asLayer(layer)))).toEqual([false, false])
      expect(second.animations).toEqual([])
    })

    it('but not for a frame that is still on the map', () => {
      const { switcher, first, second } = setUp()
      switcher.show(asLayer(first))
      switcher.show(asLayer(second))
      first.lastFade().progress = 0.5
      second.lastFade().progress = 0.5
      const decode = vi.fn()
      first.image.decode = decode

      switcher.show(asLayer(first))

      expect(decode, 'its image is decoded already').not.toHaveBeenCalled()
      expect(first.lastFade().keyframes).toEqual([0.5, 1])
    })

    it('and keeps waiting when the waiting frame is shown again', async () => {
      const { switcher, first, second } = setUp()
      switcher.show(asLayer(first))
      const decode = decodeLater(second)

      switcher.show(asLayer(second))
      switcher.show(asLayer(second))
      await settle()
      expect(second.animations, 'a fade next to a blank image would dim the map').toEqual([])

      decode.decoded()
      await settle()
      expect(second.lastFade().keyframes).toEqual([0, 1])
    })

    it('and waits again for a frame that a later step replaced, when it is shown again', async () => {
      const { map, switcher, first, second } = setUp()
      const third = createLayer()
      switcher.show(asLayer(first))
      decodeLater(second)
      decodeLater(third)

      switcher.show(asLayer(second))
      switcher.show(asLayer(third))
      expect(map.hasLayer(asLayer(second)), 'a frame that waited and never showed goes at once').toBe(false)
      const decode = decodeLater(second)
      switcher.show(asLayer(second))
      await settle()

      expect(map.hasLayer(asLayer(third))).toBe(false)
      expect(second.animations).toEqual([])
      decode.decoded()
      await settle()
      expect(second.lastFade().keyframes).toEqual([0, 1])
    })

    it('but at most half the fade, so steps faster than the decoding do not stop playback', async () => {
      const { map, switcher, first } = setUp()
      const layers = [createLayer(), createLayer(), createLayer()]
      layers.forEach(layer => decodeLater(layer))
      switcher.show(asLayer(first))

      for (const layer of layers) {
        switcher.show(asLayer(layer))
        vi.advanceTimersByTime(FADE_MS / 10)
      }
      expect(first.animations, 'the wait still runs after 3 steps 50 ms apart').toEqual([])
      vi.advanceTimersByTime(FADE_MS / 5)
      await settle()

      const last = layers.at(-1)!
      expect([first.lastFade().keyframes, last.lastFade().keyframes]).toEqual([
        [1, 0],
        [0, 1],
      ])
      expect(
        [first, ...layers].map(layer => map.hasLayer(asLayer(layer))),
        'only the last of the frames that waited stays',
      ).toEqual([true, false, false, true])
    })

    it('and waits on when the decode fails because the image loads a new URL', async () => {
      const { switcher, first, second } = setUp()
      switcher.show(asLayer(first))
      const decode = decodeLater(second)
      vi.spyOn(second.image, 'complete', 'get').mockReturnValue(false)

      switcher.show(asLayer(second))
      decode.failed()
      await settle()
      expect(second.animations, 'the image of the new URL has not loaded yet').toEqual([])

      vi.advanceTimersByTime(FADE_MS / 2)
      await settle()
      expect(second.lastFade().keyframes, 'the time limit still ends the wait').toEqual([0, 1])
    })

    it('but not in a hidden tab', () => {
      const { map, switcher, first, second } = setUp()
      vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
      decodeLater(second)
      switcher.show(asLayer(first))

      switcher.show(asLayer(second))

      expect(
        second.image.decode,
        'nothing fades there, and the tab would stretch the time limit',
      ).not.toHaveBeenCalled()
      expect(map.hasLayer(asLayer(first))).toBe(false)
      expect(second.options.opacity).toBe(1)
    })
  })

  describe("shows a frame at its overlay's own opacity", () => {
    it('at once for the first frame', () => {
      const { switcher, first } = setUp()
      first.options.opacity = 0.6

      switcher.show(asLayer(first))

      expect(first.options.opacity, 'an overlay made with { opacity: 0.6 } would show at full strength').toBe(0.6)
    })

    it('as the target of its fade-in, while the old frame fades out from its own', () => {
      const { switcher, first, second } = setUp()
      first.options.opacity = 0.6
      second.options.opacity = 0.8
      switcher.show(asLayer(first))

      switcher.show(asLayer(second))

      expect([first.lastFade().keyframes, second.lastFade().keyframes]).toEqual([
        [0.6, 0],
        [0, 0.8],
      ])
    })

    it('when a frame comes back before its fade-out ends', () => {
      const { switcher, first, second } = setUp()
      first.options.opacity = 0.6
      switcher.show(asLayer(first))
      switcher.show(asLayer(second))
      first.lastFade().progress = 0.5
      second.lastFade().progress = 0.5

      switcher.show(asLayer(first))

      expect(first.lastFade().keyframes, 'from 0.3, halfway from 0.6 to 0').toEqual([0.3, 0.6])
    })

    it('and keeps a frame made with opacity 0 on the map', () => {
      const { map, switcher, first, second } = setUp()
      second.options.opacity = 0
      switcher.show(asLayer(first))

      switcher.show(asLayer(second))
      first.lastFade().finish()

      expect(second.animations, 'from 0 to 0 there is nothing to fade').toEqual([])
      expect(map.hasLayer(asLayer(second)), 'a target of 0 would count as leaving').toBe(true)
    })
  })
})
