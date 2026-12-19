import { describe, expect, it } from 'vitest'
import { retryUrl } from '../chunkRetry'

// Where a chunk is imported from on each try: its own address first, then its file, fetched anew.

describe('retryUrl', () => {
  const imports = { '/assets/TradesView-Key00001.js': '/assets/TradesView-Real0001.js' }
  const url = 'https://ff.example.test/assets/TradesView-Key00001.js'

  it('asks for the chunk by its own address the first time', () => {
    expect(retryUrl(url, 0, imports)).toBe(url)
  })

  it('asks for the file the import map names, with a new query, after a failure', () => {
    expect(retryUrl(url, 1, imports)).toBe('https://ff.example.test/assets/TradesView-Real0001.js?retry=1')
    expect(retryUrl(url, 2, imports)).toBe('https://ff.example.test/assets/TradesView-Real0001.js?retry=2')
  })

  it('keeps the address when the import map does not name it', () => {
    expect(retryUrl('https://ff.example.test/assets/Other-Abc.js', 1, imports)).toBe('https://ff.example.test/assets/Other-Abc.js?retry=1')
  })
})
