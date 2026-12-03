// What the lesson popup of «دوراتي» and «مدرستي» needs about the opened lesson (J-F69): its row in the course's
// workspace (its exams) and which neighbour the side arrows may open. Pure — no React, no i18next instance; every value
// comes from the server's answers (API-230 the workspace, API-231 the lesson). The helpers of the card of
// «المادة / المعلم / نوع المحاضرة / الموعد» left with that card (CH-0403). Unit-tested in hubLesson.view.test.ts.
import type { LearningNeighbor, LearningWorkspace, WorkspaceItem } from '../../api/learning'

/** The lesson's row in its course's workspace (API-230): it carries the lesson's exams and whether each was taken. */
export function workspaceItemOf(workspace: LearningWorkspace | null, itemId: string): WorkspaceItem | null {
  if (!workspace) return null
  for (const section of workspace.sections) {
    const found = section.items.find((item) => item.id === itemId)
    if (found) return found
  }
  return null
}

/** A step of the side arrows is possible toward a lesson that can be opened (D-R145 — a body without the field reads as open). */
export function isReachable(neighbor: LearningNeighbor | null): neighbor is LearningNeighbor {
  return neighbor !== null && neighbor.available !== false
}
