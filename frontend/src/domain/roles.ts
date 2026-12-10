import type { Role } from '../api/types'

export type Screen = 'uploads' | 'review' | 'scorecards' | 'library' | 'rules' | 'admin'

type Access = {
  home: Screen
  screens: Screen[]
  canUpload: boolean
  canDecide: boolean
  canManageRules: boolean
  canAdminister: boolean
}

// SPEC §3: contractors upload and see their own results; engineers decide mappings; owners
// see everything and manage rules; admins manage the programme.
export const ROLE_ACCESS: Record<Role, Access> = {
  contractor: {
    home: 'uploads',
    screens: ['uploads', 'scorecards', 'library'],
    canUpload: true,
    canDecide: false,
    canManageRules: false,
    canAdminister: false,
  },
  engineer: {
    home: 'review',
    screens: ['review', 'uploads', 'scorecards', 'library', 'rules'],
    canUpload: false,
    canDecide: true,
    canManageRules: false,
    canAdminister: false,
  },
  owner: {
    home: 'scorecards',
    screens: ['scorecards', 'uploads', 'review', 'library', 'rules'],
    canUpload: false,
    canDecide: false,
    canManageRules: true,
    canAdminister: false,
  },
  admin: {
    home: 'uploads',
    screens: ['uploads', 'review', 'scorecards', 'library', 'rules', 'admin'],
    canUpload: true,
    canDecide: false,
    canManageRules: true,
    canAdminister: true,
  },
}

export const SCREEN_PATH: Record<Screen, string> = {
  uploads: '/uploads',
  review: '/review',
  scorecards: '/scorecards',
  library: '/library',
  rules: '/rules',
  admin: '/admin',
}
