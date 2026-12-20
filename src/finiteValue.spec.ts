import { describe, expect, it } from 'vitest'

import { finiteValue } from './finiteValue.js'

describe('finiteValue', () => {
  it('keeps a finite number and reads a numeric string as its number', () => {
    expect([finiteValue(7.2), finiteValue(-3), finiteValue(' 7.2 '), finiteValue('1e3')]).toEqual([7.2, -3, 7.2, 1000])
  })

  it('gives NaN for any other value, not the 0 of Number()', () => {
    const others = [null, undefined, '', '  ', 'abc', true, Infinity, -Infinity, NaN, {}]
    expect(others.map(finiteValue), 'Number(null), Number("") and Number(false) are 0').toEqual(others.map(() => NaN))
  })
})
