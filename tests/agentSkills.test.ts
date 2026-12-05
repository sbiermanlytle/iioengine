import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// The iio-dev skill is kept in two folders, since no one folder is read by every agent:
// .claude/skills for Claude Code, .agents/skills for Codex and others. Plain copies rather than a
// symlink, which checkouts without symlink support turn into a text file.
const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

describe('iio-dev skill', () => {
  it('is the same in .claude/skills and .agents/skills', () => {
    expect(read('.agents/skills/iio-dev/SKILL.md')).toBe(read('.claude/skills/iio-dev/SKILL.md'))
  })
})
