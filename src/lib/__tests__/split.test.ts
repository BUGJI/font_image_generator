import { describe, expect, it } from 'vitest'
import { isDuplicateText, partitionNewTexts, splitText } from '../split'

describe('splitText', () => {
  it('keeps grapheme clusters intact', () => {
    expect(splitText('A👨‍👩‍👧B', 'char', 'en')).toEqual(['A', '👨‍👩‍👧', 'B'])
  })

  it('drops whitespace in char mode', () => {
    expect(splitText('a b\nc', 'char', 'en')).toEqual(['a', 'b', 'c'])
  })

  it('splits words without punctuation', () => {
    expect(splitText('Hello, world!', 'word', 'en')).toEqual(['Hello', 'world'])
  })

  it('splits CJK text with a word segmenter', () => {
    const parts = splitText('你好世界', 'word', 'zh-CN')
    expect(parts.length).toBeGreaterThan(0)
    expect(parts.join('')).toBe('你好世界')
  })

  it('trims and drops empty lines without deduping', () => {
    expect(splitText(' a \n\n a \n b ', 'line', 'en')).toEqual(['a', 'a', 'b'])
  })

  it('can ignore punctuation', () => {
    expect(splitText('a,b.', 'char', 'en', { ignorePunctuation: true })).toEqual(['a', 'b'])
  })

  it('returns an empty list for whitespace only', () => {
    expect(splitText('   \n  ', 'char', 'en')).toEqual([])
  })
})

describe('partitionNewTexts', () => {
  it('dedupes input and existing items in strict mode', () => {
    expect(partitionNewTexts(['a', 'A', ' a ', 'b'], [], 'strict', 'en')).toEqual({
      newTags: ['a', 'A', 'b'],
      skipped: 1
    })
    expect(partitionNewTexts(['a', 'b'], ['b'], 'strict', 'en')).toEqual({
      newTags: ['a'],
      skipped: 1
    })
  })

  it('dedupes case-insensitively when requested', () => {
    expect(partitionNewTexts(['Hello', 'hello', 'HELLO'], [], 'ignoreCase', 'en')).toEqual({
      newTags: ['Hello'],
      skipped: 2
    })
  })

  it('keeps duplicates when dedupe mode is none', () => {
    expect(partitionNewTexts(['a', 'a'], ['a'], 'none', 'en')).toEqual({
      newTags: ['a', 'a'],
      skipped: 0
    })
  })
})

describe('isDuplicateText', () => {
  it('can exclude the current item when editing', () => {
    const items = ['Hello', 'world']
    expect(isDuplicateText('hello', items, 'ignoreCase', 'en', 0)).toBe(false)
    expect(isDuplicateText('hello', items, 'ignoreCase', 'en', 1)).toBe(true)
  })

  it('never reports duplicates when dedupe mode is none', () => {
    expect(isDuplicateText('hello', ['hello'], 'none', 'en')).toBe(false)
  })
})
