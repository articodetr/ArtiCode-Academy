// The signed-in user as the menus see them (UX-02, D-R214): the user plus what the academy offers, so the side menu,
// the search and the home pages leave the side the academy does not offer out. The route guards keep reading the
// plain user (`canAccess()` ignores the offering), so a hidden page still opens by its address.
import { useMemo } from 'react'
import { useAcademyOffering } from '../academy/useAcademy'
import { useAuth } from '../auth/auth-context'
import type { AuthUser } from '../auth/auth-context'

export type MenuViewer = AuthUser & { offering: ReturnType<typeof useAcademyOffering> }

export function useNavViewer(): MenuViewer | null {
  const { user } = useAuth()
  const offering = useAcademyOffering()
  return useMemo(() => (user ? { ...user, offering } : null), [user, offering])
}
