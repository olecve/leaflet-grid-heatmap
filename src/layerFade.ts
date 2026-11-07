import L from 'leaflet'

export const FADE_MS = 500

function prefersReducedMotion() {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export const FADING_FRAME_CLASS = 'fading-frame'

const pendingRemovals = new WeakMap<L.ImageOverlay, ReturnType<typeof setTimeout>>()

// Without this, the browser applies opacity 0 and 1 in the same frame and shows the layer at once, with no fade.
function flushPendingStyles(element: HTMLElement) {
  void getComputedStyle(element).opacity
}

function cancelPendingRemoval(layer: L.ImageOverlay) {
  clearTimeout(pendingRemovals.get(layer))
  pendingRemovals.delete(layer)
}

function fadeIn(map: L.Map, layer: L.ImageOverlay) {
  cancelPendingRemoval(layer)
  if (!map.hasLayer(layer)) {
    layer.setOpacity(0)
    layer.addTo(map)
  }
  const element = layer.getElement()
  if (element) {
    element.classList.add(FADING_FRAME_CLASS)
    flushPendingStyles(element)
  }
  layer.setOpacity(1)
}

function fadeOut(map: L.Map, layer: L.ImageOverlay) {
  layer.setOpacity(0)
  pendingRemovals.set(
    layer,
    setTimeout(
      () => {
        pendingRemovals.delete(layer)
        map.removeLayer(layer)
      },
      prefersReducedMotion() ? 0 : FADE_MS,
    ),
  )
}

function showAtOnce(map: L.Map, layer: L.ImageOverlay) {
  cancelPendingRemoval(layer)
  const element = layer.getElement()
  if (element && map.hasLayer(layer)) {
    element.classList.remove(FADING_FRAME_CLASS)
    flushPendingStyles(element)
  }
  layer.setOpacity(1)
  if (!map.hasLayer(layer)) layer.addTo(map)
  layer.getElement()?.classList.add(FADING_FRAME_CLASS)
}

/** Crossfades from one frame to the next. The first frame shows at once, and clear() removes the shown frame at once. */
export function createFrameSwitcher(map: L.Map) {
  let shown: L.ImageOverlay | null = null

  return {
    show(layer: L.ImageOverlay | null) {
      if (layer === shown) return
      if (layer && shown) {
        fadeIn(map, layer)
        fadeOut(map, shown)
      } else if (layer) {
        showAtOnce(map, layer)
      } else if (shown) {
        fadeOut(map, shown)
      }
      shown = layer
    },
    clear() {
      if (shown) {
        cancelPendingRemoval(shown)
        map.removeLayer(shown)
      }
      shown = null
    },
  }
}
