import L from 'leaflet'

export const FADE_MS = 500

function prefersReducedMotion() {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export const FADING_FRAME_CLASS = 'fading-frame'

// Without this, the browser applies opacity 0 and 1 in the same frame and shows the layer at once, with no fade.
function flushPendingStyles(element: HTMLElement) {
  void getComputedStyle(element).opacity
}

let switcherCount = 0

/**
 * The frames go into the pane of this switcher, above the overlay pane, while it shows them. The first frame, and any
 * frame after an empty one, show at once. clear() removes every frame of this switcher at once, the ones that still fade
 * out too.
 */
export function createFrameSwitcher(map: L.Map) {
  let shown: L.ImageOverlay | null = null
  const pendingRemovals = new Map<L.ImageOverlay, ReturnType<typeof setTimeout>>()
  const paneName = `grid-heatmap-frames-${++switcherCount}`
  // The frames blend only with each other here, not with the layers below the pane.
  const pane = map.createPane(paneName)
  pane.style.isolation = 'isolate'
  const panesBefore = new Map<L.ImageOverlay, string | undefined>()

  function addFrame(layer: L.ImageOverlay) {
    panesBefore.set(layer, layer.options.pane)
    layer.options.pane = paneName
    // Before the map has a view, Leaflet creates the image only later, so the blend mode waits for it.
    layer.once('add', () => {
      // Two frames add up: at opacities that sum to 1 they give one whole frame. With normal blending, two opaque
      // frames at 0.5 cover only 75%, so the map goes pale halfway through each fade.
      const element = layer.getElement()
      if (element) element.style.mixBlendMode = 'plus-lighter'
    })
    layer.addTo(map)
  }

  function removeFrame(layer: L.ImageOverlay) {
    map.removeLayer(layer)
    // The pane exists only on this map, so the overlay could not be added anywhere else.
    layer.options.pane = panesBefore.get(layer)
    panesBefore.delete(layer)
  }

  function removeFadingFrames() {
    for (const layer of pendingRemovals.keys()) {
      cancelPendingRemoval(layer)
      removeFrame(layer)
    }
  }

  function cancelPendingRemoval(layer: L.ImageOverlay) {
    clearTimeout(pendingRemovals.get(layer))
    pendingRemovals.delete(layer)
  }

  function fadeIn(layer: L.ImageOverlay) {
    cancelPendingRemoval(layer)
    if (!map.hasLayer(layer)) {
      layer.setOpacity(0)
      addFrame(layer)
    }
    const element = layer.getElement()
    if (element) {
      element.classList.add(FADING_FRAME_CLASS)
      flushPendingStyles(element)
    }
    layer.setOpacity(1)
  }

  function fadeOut(layer: L.ImageOverlay) {
    layer.setOpacity(0)
    pendingRemovals.set(
      layer,
      setTimeout(
        () => {
          pendingRemovals.delete(layer)
          removeFrame(layer)
        },
        prefersReducedMotion() ? 0 : FADE_MS,
      ),
    )
  }

  function showAtOnce(layer: L.ImageOverlay) {
    cancelPendingRemoval(layer)
    // Added up with a frame at full opacity, a frame still fading out would make the map too bright.
    removeFadingFrames()
    const element = layer.getElement()
    const onMap = map.hasLayer(layer)
    if (element && onMap) {
      element.classList.remove(FADING_FRAME_CLASS)
      flushPendingStyles(element)
    }
    layer.setOpacity(1)
    if (element && onMap) flushPendingStyles(element)
    if (!onMap) addFrame(layer)
    layer.getElement()?.classList.add(FADING_FRAME_CLASS)
  }

  return {
    pane,
    show(layer: L.ImageOverlay | null) {
      if (layer === shown) return
      if (layer && shown) {
        fadeIn(layer)
        fadeOut(shown)
      } else if (layer) {
        showAtOnce(layer)
      } else if (shown) {
        fadeOut(shown)
      }
      shown = layer
    },
    clear() {
      removeFadingFrames()
      if (shown) removeFrame(shown)
      shown = null
    },
  }
}
