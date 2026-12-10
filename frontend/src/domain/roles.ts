import type { Role } from '../api/types'

export type Screen = 'uploads' | 'review' | 'scorecards' | 'library' | 'rules'

type Access = {
  home: Screen
  screens: Screen[]
  canUpload: boolean
  canDecide: boolean
  canManageRules: boolean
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
  },
  engineer: {
    home: 'review',
    screens: ['review', 'uploads', 'scorecards', 'library', 'rules'],
    canUpload: false,
    canDecide: true,
    canManageRules: false,
  },
  owner: {
    home: 'scorecards',
    screens: ['scorecards', 'uploads', 'review', 'library', 'rules'],
    canUpload: false,
    canDecide: false,
    canManageRules: true,
  },
  admin: {
    home: 'uploads',
    screens: ['uploads', 'review', 'scorecards', 'library', 'rules'],
    canUpload: true,
    canDecide: false,
    canManageRules: true,
  },
}

export const SCREEN_PATH: Record<Screen, string> = {
  uploads: '/uploads',
  review: '/review',
  scorecards: '/scorecards',
  library: '/library',
  rules: '/rules',
}
