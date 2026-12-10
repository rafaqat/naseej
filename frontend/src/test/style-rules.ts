// SPEC §11 and CLAUDE.md: layout must mirror in Arabic, so only logical properties; text is at
// least 14px. These rules run over every source file in the style-rules test.
export const STYLE_RULES: { name: string; pattern: RegExp }[] = [
  {
    name: 'physical left/right utility (use ms-, me-, ps-, pe-, start-, end-)',
    pattern:
      /(?<![\w-])-?(?:m[lr]|p[lr]|left|right|border-[lr]|rounded-(?:[lr]|[tb][lr])|scroll-[mp][lr])-[\w[][\w.[\]/%-]*/g,
  },
  {
    name: 'physical text/float alignment (use text-start, text-end)',
    pattern: /(?<![\w-])(?:text|float|clear)-(?:left|right)(?![\w-])/g,
  },
  {
    name: 'physical CSS property (use margin-inline-start and friends)',
    pattern: /(?:margin|padding|border)-(?:left|right)\b|text-align:\s*(?:left|right)/g,
  },
  {
    name: 'text smaller than 14px',
    pattern: /(?<![\w-])text-(?:xs|\[(?:\d|1[0-3])px\])(?![\w-])/g,
  },
]

export function findStyleViolations(source: string): string[] {
  return STYLE_RULES.flatMap(({ name, pattern }) =>
    [...source.matchAll(pattern)].map((match) => `${name}: ${match[0]}`),
  )
}
