import L from 'leaflet'

export const FADE_MS = 500
// Each fast step keeps a share of every frame that fades out, so without a limit the frames would pile up.
const MAX_FRAMES = 3
const MAX_DECODE_WAIT_MS = FADE_MS / 2

function prefersReducedMotion() {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function canFade(element: HTMLElement): boolean {
  // A hidden tab runs no animation frames, so a fade there would not end, and the old frames would stay on the map.
  return typeof element.animate === 'function' && !document.hidden && !prefersReducedMotion()
}

// Above the tile pane at 200 and below the overlay pane at 400, so borders and other vectors draw over the data.
const FRAME_PANE_Z_INDEX = '350'

// A counter of the module would start again after a hot reload, and Leaflet would replace a pane of the same name.
function freePaneName(map: L.Map): string {
  let number = 1
  while (map.getPane(`grid-heatmap-frames-${number}`)) number++
  return `grid-heatmap-frames-${number}`
}

/**
 * The frames go into the pane of this switcher, below the overlay pane, while it shows them. The first frame, and any
 * frame after an empty one, show at once. clear() removes every frame of this switcher at once, the ones that still fade
 * out too.
 */
export function createFrameSwitcher(map: L.Map) {
  let shown: L.ImageOverlay | null = null
  // The shown frame and the frames that still fade out.
  const frames = new Set<L.ImageOverlay>()
  // The new frame that waits at opacity 0 for its image to decode, and the timer that ends the wait.
  let waiting: L.ImageOverlay | null = null
  let waitLimit: ReturnType<typeof setTimeout> | undefined
  const fades = new Map<
    L.ImageOverlay,
    { animation: Animation; from: number; to: number; fallback: ReturnType<typeof setTimeout> }
  >()
  const paneName = freePaneName(map)
  const pane = map.createPane(paneName)
  // The frames blend only with each other here, not with the layers below the pane.
  pane.style.isolation = 'isolate'
  pane.style.zIndex = FRAME_PANE_Z_INDEX
  const restoreFrames = new Map<L.ImageOverlay, () => void>()
  // The opacity each overlay had when the switcher took it, which it fades in to and gets back when it goes.
  const ownOpacities = new Map<L.ImageOverlay, number>()

  function shownOpacity(layer: L.ImageOverlay): number {
    return ownOpacities.get(layer) ?? layer.options.opacity ?? 1
  }

  function addFrame(layer: L.ImageOverlay, opacity: number) {
    // A frame removed outside the switcher before the map had a view is still moved, with no remove event to undo it.
    restoreFrames.get(layer)?.()
    const paneBefore = layer.options.pane
    const opacityBefore = layer.options.opacity
    ownOpacities.set(layer, opacityBefore ?? 1)
    let blendBefore = ''
    // Before the map has a view, Leaflet creates the image only later, so the blend mode waits for it.
    const blend = () => {
      layer.off('add', blend)
      // Two frames add up: at opacities that sum to 1 they give one whole frame. With normal blending, two opaque
      // frames at 0.5 cover only 75%, so the map goes pale halfway through each fade.
      const element = layer.getElement()
      if (!element) return
      blendBefore = element.style.mixBlendMode
      element.style.mixBlendMode = 'plus-lighter'
    }
    // Leaflet reuses the image, and the pane exists only on this map, so the overlay must be as it was to go elsewhere.
    const restore = () => {
      restoreFrames.delete(layer)
      // Removed outside the switcher, the frame must not fade from an old opacity when it is shown again.
      stopFade(layer)
      frames.delete(layer)
      layer.off('add', blend)
      layer.off('remove', restore)
      const element = layer.getElement()
      if (element) element.style.mixBlendMode = blendBefore
      layer.options.pane = paneBefore
      // A frame that faded out is at opacity 0, so elsewhere it could not be seen.
      ownOpacities.delete(layer)
      layer.setOpacity(opacityBefore ?? 1)
    }
    restoreFrames.set(layer, restore)
    layer.setOpacity(opacity)
    layer.options.pane = paneName
    layer.on('add', blend)
    layer.on('remove', restore)
    layer.addTo(map)
  }

  function removeFrame(layer: L.ImageOverlay) {
    stopFade(layer)
    frames.delete(layer)
    map.removeLayer(layer)
    // Leaflet fires no remove event before the map has a view.
    restoreFrames.get(layer)?.()
  }

  function stopFade(layer: L.ImageOverlay) {
    const fade = fades.get(layer)
    if (!fade) return
    fade.animation.cancel()
    clearTimeout(fade.fallback)
    fades.delete(layer)
  }

  function opacityNow(layer: L.ImageOverlay): number {
    const fade = fades.get(layer)
    if (!fade) return layer.options.opacity ?? 1
    if (fade.animation.playState === 'finished') return fade.to
    const progress = fade.animation.effect?.getComputedTiming().progress ?? 0
    return fade.from + (fade.to - fade.from) * progress
  }

  function fadeIn(layer: L.ImageOverlay, from: number) {
    fade(layer, from, shownOpacity(layer), () => {})
  }

  function fadeOut(layer: L.ImageOverlay, from: number) {
    fade(layer, from, 0, () => removeFrame(layer))
  }

  function fade(layer: L.ImageOverlay, from: number, to: number, onEnd: () => void) {
    stopFade(layer)
    layer.setOpacity(to)
    const element = layer.getElement()
    if (!element || !canFade(element) || from === to) {
      onEnd()
      return
    }
    // The fades of one step start together, last as long, and each starts where its frame is now. So the opacities of
    // the frames add up to 1 all through the step, however many frames still fade out. A CSS transition that reverses
    // halfway takes half the time, and the map goes pale.
    const animation = element.animate([{ opacity: from }, { opacity: to }], { duration: FADE_MS, easing: 'linear' })
    const end = () => {
      // A finish event can come after the fade was stopped and the frame was shown again.
      if (fades.get(layer)?.animation !== animation) return
      stopFade(layer)
      onEnd()
    }
    animation.onfinish = end
    // A page that is not hidden can still run no animation frames, for example an iframe off screen. There no fade
    // ends, and each step would leave one more frame on the map.
    let waitedForLateStart = false
    const fallback = () => {
      const elapsed = animation.currentTime
      // An animation starts at the next rendered frame, which a long task can delay, so a running fade gets its time.
      // Before that frame, its start time is null and its current time 0.
      if (!waitedForLateStart && animation.startTime !== null && typeof elapsed === 'number' && elapsed < FADE_MS) {
        waitedForLateStart = true
        const fade = fades.get(layer)
        if (fade?.animation === animation) fade.fallback = setTimeout(fallback, FADE_MS - elapsed + FADE_MS / 2)
        return
      }
      end()
    }
    fades.set(layer, { animation, from, to, fallback: setTimeout(fallback, 2 * FADE_MS) })
  }

  function isOwnFrameOnMap(layer: L.ImageOverlay): boolean {
    return restoreFrames.has(layer) && map.hasLayer(layer)
  }

  function takeFrame(layer: L.ImageOverlay, opacity: number) {
    // An overlay on the map that the switcher did not add is in its own pane, with normal blending.
    if (map.hasLayer(layer)) map.removeLayer(layer)
    addFrame(layer, opacity)
  }

  function showAtOnce(layer: L.ImageOverlay) {
    stopWaiting()
    // Added up with a frame at full opacity, a frame still fading out would make the map too bright.
    for (const frame of [...frames]) if (frame !== layer) removeFrame(frame)
    stopFade(layer)
    if (isOwnFrameOnMap(layer)) layer.setOpacity(shownOpacity(layer))
    else takeFrame(layer, shownOpacity(layer))
    frames.add(layer)
  }

  function stopWaiting() {
    clearTimeout(waitLimit)
    waitLimit = undefined
    waiting = null
  }

  function crossfadeTo(layer: L.ImageOverlay | null) {
    // The frame that waited before this step never showed, so it is still at 0.
    const replaced = waiting
    waiting = null
    if (replaced && isOwnFrameOnMap(replaced)) removeFrame(replaced)
    const isNewFrame = layer !== null && !isOwnFrameOnMap(layer)
    if (layer) {
      if (isNewFrame) takeFrame(layer, 0)
      // Last in the set is the frame shown last, so the frames that fade out are in the order they were shown.
      frames.delete(layer)
      frames.add(layer)
    }
    const image = layer?.getElement()
    // A hidden tab fades nothing, and it would stretch the time limit of the wait.
    if (!isNewFrame || !(image instanceof HTMLImageElement) || typeof image.decode !== 'function' || document.hidden) {
      stopWaiting()
      startCrossfade(layer)
      return
    }
    // A new image draws nothing until the browser decodes it, so a fade before that would dim the map.
    waiting = layer
    // Steps that come faster than the images decode would each replace the wait, and playback would stop on the old
    // frame. So the wait ends in time, counted from its start, and a later step does not move that.
    waitLimit ??= setTimeout(startWaitingCrossfade, MAX_DECODE_WAIT_MS)
    const onDecoded = () => {
      if (waiting === layer) startWaitingCrossfade()
    }
    // A broken image is complete, and shows as nothing anyway. One that loads a new URL is not, so it waits on.
    const onFailed = () => {
      if (image.complete) onDecoded()
    }
    image.decode().then(onDecoded, onFailed)
  }

  function startWaitingCrossfade() {
    const layer = waiting
    stopWaiting()
    // Other code may have removed the frame while its image decoded.
    if (layer && isOwnFrameOnMap(layer)) startCrossfade(layer)
  }

  function startCrossfade(layer: L.ImageOverlay | null) {
    const opacities = new Map([...frames].map(frame => [frame, opacityNow(frame)]))
    const fadingOut = [...frames].filter(frame => frame !== layer && opacities.get(frame)! > 0)
    // A frame whose image never decoded, before a later step, is still at 0.
    for (const frame of [...frames]) if (frame !== layer && !fadingOut.includes(frame)) removeFrame(frame)
    while (fadingOut.length > MAX_FRAMES - 1) {
      // The next oldest frame takes over the opacity of the oldest, so the opacities still add up to 1.
      const oldest = fadingOut.shift()!
      opacities.set(fadingOut[0], opacities.get(fadingOut[0])! + opacities.get(oldest)!)
      removeFrame(oldest)
    }
    for (const frame of [...frames]) {
      if (frame === layer) fadeIn(frame, opacities.get(frame)!)
      else fadeOut(frame, opacities.get(frame)!)
    }
  }

  return {
    pane,
    show(layer: L.ImageOverlay | null) {
      const shownOnMap = shown !== null && frames.has(shown) && map.hasLayer(shown)
      if (layer === shown && (layer === null || shownOnMap)) return
      if (layer && !shownOnMap) showAtOnce(layer)
      else crossfadeTo(layer)
      shown = layer
    },
    clear() {
      stopWaiting()
      for (const frame of [...frames]) removeFrame(frame)
      shown = null
    },
  }
}
