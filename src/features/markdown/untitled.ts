import { content as copy, formatContent } from '../../content.js'

// Compare generated names rather than parsing an English-specific prefix.
export const nextUntitledName = (names: string[]): string => {
  const used = new Set(names.map((name) => name.trim().toLocaleLowerCase(copy.locale)))
  let number = 1
  let candidate = formatContent(copy.untitled.untitledValue, { value0: number })
  while (used.has(candidate.toLocaleLowerCase(copy.locale))) {
    candidate = formatContent(copy.untitled.untitledValue, { value0: ++number })
  }
  return candidate
}

/** "Plan" becomes "Plan (2)", or the next number that is free, cut short if needed so the result still fits. */
export const nextCopyName = (name: string, names: string[], maxLength: number): string => {
  const used = new Set(names.map((existing) => existing.trim().toLocaleLowerCase(copy.locale)))
  for (let number = 2; ; number += 1) {
    const ending = ` (${number})`
    const candidate = `${name.trim().slice(0, maxLength - ending.length)}${ending}`
    if (!used.has(candidate.toLocaleLowerCase(copy.locale))) return candidate
  }
}
