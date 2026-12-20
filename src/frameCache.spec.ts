import { describe, expect, it, vi } from 'vitest'

import { createFrameCache } from './frameCache.js'

describe('createFrameCache', () => {
  it('builds a value once for each frame and key', () => {
    const getOrBuild = createFrameCache<string>()
    const build = vi.fn(() => 'layer')
    const frame = {}

    expect(getOrBuild(frame, 'a', build)).toBe('layer')
    expect(getOrBuild(frame, 'a', build)).toBe('layer')
    expect(build, 'a revisited frame reuses its value').toHaveBeenCalledTimes(1)
  })

  it('builds again for another key or another frame', () => {
    const getOrBuild = createFrameCache<number>()
    const frame = {}

    expect(getOrBuild(frame, 'a', () => 1)).toBe(1)
    expect(
      getOrBuild(frame, 'b', () => 2),
      'a new color key builds a new value',
    ).toBe(2)
    expect(
      getOrBuild({}, 'a', () => 3),
      'an equal but different frame object builds a new value',
    ).toBe(3)
  })

  it('caches an undefined value too', () => {
    const getOrBuild = createFrameCache<undefined>()
    const build = vi.fn(() => undefined)
    const frame = {}

    getOrBuild(frame, 'a', build)
    getOrBuild(frame, 'a', build)
    expect(build).toHaveBeenCalledTimes(1)
  })

  it('does not cache a build that throws, so the next call builds again', () => {
    const getOrBuild = createFrameCache<string>()
    const frame = {}
    const failing = () => {
      throw new Error('no data yet')
    }

    expect(() => getOrBuild(frame, 'a', failing)).toThrow('no data yet')
    expect(
      getOrBuild(frame, 'a', () => 'layer'),
      'a failed build would leave nothing to show',
    ).toBe('layer')
  })
})
