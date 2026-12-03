// J-F69: what the lesson popup needs about the opened lesson (hubLesson.view.ts).
import { describe, expect, it } from 'vitest'
import { makeWorkspace } from '../learn.fixtures'
import { isReachable, workspaceItemOf } from './hubLesson.view'

describe('workspaceItemOf and isReachable', () => {
  it('finds the lesson’s row in any level of the workspace, or nothing', () => {
    const workspace = makeWorkspace()
    expect(workspaceItemOf(workspace, 'i3')?.kind).toBe('pdf')
    expect(workspaceItemOf(workspace, 'missing')).toBeNull()
    expect(workspaceItemOf(null, 'i1')).toBeNull()
  })

  it('steps toward a lesson that can be opened only', () => {
    expect(isReachable(null)).toBe(false)
    expect(isReachable({ id: 'i2', title: { ar: 'x' }, available: true })).toBe(true)
    expect(isReachable({ id: 'i3', title: { ar: 'x' }, available: false })).toBe(false)
  })
})
