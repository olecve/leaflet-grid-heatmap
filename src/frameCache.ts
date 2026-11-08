/**
 * An entry lives as long as its frame object stays referenced, so the cache does not grow without limit. Keep the frame
 * objects in your own cache, and drop them there.
 */
export function createFrameCache<T>() {
  const valuesByFrame = new WeakMap<object, Map<string, T>>()

  return function getOrBuild(frame: object, key: string, build: () => T): T {
    let values = valuesByFrame.get(frame)
    if (!values) {
      values = new Map()
      valuesByFrame.set(frame, values)
    }

    if (!values.has(key)) values.set(key, build())
    return values.get(key) as T
  }
}
