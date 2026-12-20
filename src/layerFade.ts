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
  const pendingRemovals = new Map<L.ImageOverlay, ReturnType<typeof setTimeout>>()
  const paneName = freePaneName(map)
  const pane = map.createPane(paneName)
  // The frames blend only with each other here, not with the layers below the pane.
  pane.style.isolation = 'isolate'
  pane.style.zIndex = FRAME_PANE_Z_INDEX
  const restoreFrames = new Map<L.ImageOverlay, () => void>()

  function addFrame(layer: L.ImageOverlay) {
    // A frame removed outside the switcher before the map had a view is still moved, with no remove event to undo it.
    restoreFrames.get(layer)?.()
    const paneBefore = layer.options.pane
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
      layer.off('add', blend)
      layer.off('remove', restore)
      const element = layer.getElement()
      if (element) element.style.mixBlendMode = blendBefore
      layer.options.pane = paneBefore
    }
    restoreFrames.set(layer, restore)
    layer.options.pane = paneName
    layer.on('add', blend)
    layer.on('remove', restore)
    layer.addTo(map)
  }

  function removeFrame(layer: L.ImageOverlay) {
    map.removeLayer(layer)
    // Leaflet fires no remove event before the map has a view.
    restoreFrames.get(layer)?.()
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
