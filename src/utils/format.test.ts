import { describe, expect, it } from 'vitest'

import { formatDateTime, formatFileSize, formatLocalizedDateTime } from './format'

describe('format helpers', () => {
  it('handles null and invalid dates safely without throwing', () => {
    expect(formatDateTime(null)).toBe('-')
    expect(formatDateTime('not-a-date')).toBe('not-a-date')
    expect(formatLocalizedDateTime(null, 'en-US')).toBeNull()
    expect(formatLocalizedDateTime('not-a-date', 'en-US')).toBe('not-a-date')
    expect(formatLocalizedDateTime('2026-12-06T08:30:00Z', 'en-US')).toBeTruthy()
  })

  it('formats file sizes across units and rejects invalid numbers', () => {
    expect(formatFileSize(null, 'en-US')).toBeNull()
    expect(formatFileSize(-1, 'en-US')).toBeNull()
    expect(formatFileSize(Number.NaN, 'en-US')).toBeNull()
    expect(formatFileSize(512, 'en-US')).toBe('512 B')
    expect(formatFileSize(1536, 'en-US')).toBe('1.5 KB')
    expect(formatFileSize(12_345_678, 'en-US')).toBe('11.8 MB')
  })
})
