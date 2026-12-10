import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { isTerminal } from '../domain/pipeline'
import { api, ApiError, toFormData, unwrap } from './client'
import type {
  CompanyInput,
  ElementFilter,
  Outcome,
  ProgrammeInput,
  TargetInput,
  Upload,
  User,
  UserInput,
} from './types'

const POLL_MS = 2000

export const keys = {
  session: ['session'] as const,
  programmes: ['programmes'] as const,
  uploads: (programmeId: string) => ['uploads', programmeId] as const,
  upload: (id: string) => ['upload', id] as const,
  elements: (uploadId: string, filter: ElementFilter, page: number) =>
    ['elements', uploadId, filter, page] as const,
  element: (id: string) => ['element', id] as const,
  review: (programmeId: string) => ['review', programmeId] as const,
  concepts: (q: string, programmeId: string, ifcClass?: string) =>
    ['concepts', q, programmeId, ifcClass] as const,
  rules: (programmeId: string, q: string) => ['mapping_rules', programmeId, q] as const,
  scorecards: (programmeId: string) => ['scorecards', programmeId] as const,
  ruleSets: (programmeId: string) => ['rule_sets', programmeId] as const,
  checkResults: (uploadId: string) => ['check_results', uploadId] as const,
  admin: {
    programmes: ['admin', 'programmes'] as const,
    companies: ['admin', 'companies'] as const,
    users: ['admin', 'users'] as const,
  },
}

export function useSession() {
  return useQuery({
    queryKey: keys.session,
    queryFn: async (): Promise<User | null> => {
      try {
        return (await unwrap(api.GET('/session'))).user
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null
        throw error
      }
    },
    staleTime: Infinity,
    retry: false,
  })
}

export function useSignIn() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: { email: string; password: string }) =>
      unwrap(api.POST('/session', { body })),
    onSuccess: ({ user }) => {
      queryClient.clear()
      queryClient.setQueryData(keys.session, user)
    },
  })
}

export function useSignOut() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => unwrap(api.DELETE('/session')),
    onSettled: () => {
      queryClient.clear()
      queryClient.setQueryData(keys.session, null)
    },
  })
}

export function useProgrammes(enabled: boolean) {
  return useQuery({
    queryKey: keys.programmes,
    queryFn: async () => (await unwrap(api.GET('/programmes'))).programmes,
    enabled,
  })
}

export function useUploads(programmeId: string) {
  return useQuery({
    queryKey: keys.uploads(programmeId),
    queryFn: async () =>
      (await unwrap(api.GET('/programmes/{id}/uploads', { params: { path: { id: programmeId } } })))
        .uploads,
  })
}

export function useUpload(id: string, initialData?: Upload) {
  return useQuery({
    queryKey: keys.upload(id),
    queryFn: () => unwrap(api.GET('/uploads/{id}', { params: { path: { id } } })),
    initialData,
    refetchInterval: (query) => {
      const status = query.state.data?.status
      return status && isTerminal(status) ? false : POLL_MS
    },
  })
}

export function useCreateUpload(programmeId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ file, answerKey }: { file: File; answerKey?: File }) =>
      unwrap(
        api.POST('/programmes/{id}/uploads', {
          params: { path: { id: programmeId } },
          // The generated type models binary fields as strings; the serializer sends real files.
          body: { file: '' },
          bodySerializer: () => toFormData({ file, answer_key: answerKey }),
        }),
      ),
    onSuccess: (upload) => {
      queryClient.setQueryData(keys.upload(upload.id), upload)
      return queryClient.invalidateQueries({ queryKey: keys.uploads(programmeId) })
    },
  })
}

export function useElements(uploadId: string, filter: ElementFilter, page: number) {
  return useQuery({
    queryKey: keys.elements(uploadId, filter, page),
    queryFn: () =>
      unwrap(
        api.GET('/uploads/{id}/elements', {
          params: { path: { id: uploadId }, query: { filter, page } },
        }),
      ),
    placeholderData: keepPreviousData,
  })
}

const MAX_COLOUR_PAGES = 20

// Every element's status, for colouring the 3D model. Capped so a huge model cannot stall the page.
export function useAllElements(uploadId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['elements', uploadId, 'all-pages'],
    enabled,
    queryFn: async () => {
      const first = await unwrap(
        api.GET('/uploads/{id}/elements', {
          params: { path: { id: uploadId }, query: { filter: 'all', page: 1 } },
        }),
      )
      const pages = Math.min(Math.ceil(first.total / first.per_page), MAX_COLOUR_PAGES)
      const rest = await Promise.all(
        Array.from({ length: Math.max(pages - 1, 0) }, (_, i) =>
          unwrap(
            api.GET('/uploads/{id}/elements', {
              params: { path: { id: uploadId }, query: { filter: 'all', page: i + 2 } },
            }),
          ),
        ),
      )
      return [first, ...rest].flatMap((p) => p.elements)
    },
  })
}

export function useElement(id: string | null) {
  return useQuery({
    queryKey: keys.element(id ?? ''),
    queryFn: () => unwrap(api.GET('/elements/{id}', { params: { path: { id: id ?? '' } } })),
    enabled: id !== null,
  })
}

export function useReviewQueue(programmeId: string) {
  return useQuery({
    queryKey: keys.review(programmeId),
    queryFn: async () =>
      (await unwrap(api.GET('/review', { params: { query: { programme_id: programmeId } } })))
        .groups,
  })
}

function useReviewMutation<TArgs, TResult>(
  programmeId: string,
  mutationFn: (args: TArgs) => Promise<TResult>,
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn,
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: keys.review(programmeId) }),
        queryClient.invalidateQueries({ queryKey: ['mapping_rules'] }),
        queryClient.invalidateQueries({ queryKey: ['uploads'] }),
      ]),
  })
}

export function useApproveRule(programmeId: string) {
  return useReviewMutation(programmeId, (id: string) =>
    unwrap(api.POST('/mapping_rules/{id}/approve', { params: { path: { id } } })),
  )
}

export function useRejectRule(programmeId: string) {
  return useReviewMutation(programmeId, (id: string) =>
    unwrap(api.POST('/mapping_rules/{id}/reject', { params: { path: { id } } })),
  )
}

export function useBulkApprove(programmeId: string) {
  return useReviewMutation(programmeId, () =>
    unwrap(api.POST('/mapping_rules/bulk_approve', { body: { programme_id: programmeId } })),
  )
}

export function useUpdateRule(programmeId: string) {
  return useReviewMutation(
    programmeId,
    ({ id, outcome, targets }: { id: string; outcome: Outcome; targets: TargetInput[] }) =>
      unwrap(
        api.PATCH('/mapping_rules/{id}', {
          params: { path: { id } },
          body: { outcome, targets },
        }),
      ),
  )
}

export function useConcepts(q: string, programmeId: string, ifcClass?: string) {
  return useQuery({
    queryKey: keys.concepts(q, programmeId, ifcClass),
    queryFn: async () =>
      (
        await unwrap(
          api.GET('/concepts', {
            params: { query: { q, programme_id: programmeId, ifc_class: ifcClass } },
          }),
        )
      ).concepts,
    enabled: q.trim().length >= 2,
    placeholderData: keepPreviousData,
  })
}

export function useApprovedRules(programmeId: string, q: string) {
  return useQuery({
    queryKey: keys.rules(programmeId, q),
    queryFn: async () =>
      (
        await unwrap(
          api.GET('/mapping_rules', {
            params: {
              query: { status: 'approved', programme_id: programmeId, q: q.trim() || undefined },
            },
          }),
        )
      ).rules,
    placeholderData: keepPreviousData,
  })
}

export function useScorecards(programmeId: string) {
  return useQuery({
    queryKey: keys.scorecards(programmeId),
    queryFn: async () =>
      (
        await unwrap(
          api.GET('/programmes/{id}/scorecards', { params: { path: { id: programmeId } } }),
        )
      ).scorecards,
  })
}

export function useRuleSets(programmeId: string) {
  return useQuery({
    queryKey: keys.ruleSets(programmeId),
    queryFn: async () =>
      (
        await unwrap(
          api.GET('/programmes/{id}/rule_sets', { params: { path: { id: programmeId } } }),
        )
      ).rule_sets,
  })
}

// An IDS file from disk, or the XML of an approved plain-language draft.
export type RuleSetSource = { file: File; name?: string } | { xml: string; name?: string }

export function useCreateRuleSet(programmeId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (source: RuleSetSource) =>
      unwrap(
        'xml' in source
          ? api.POST('/programmes/{id}/rule_sets', {
              params: { path: { id: programmeId } },
              body: { xml: source.xml, name: source.name || undefined },
            })
          : api.POST('/programmes/{id}/rule_sets', {
              params: { path: { id: programmeId } },
              body: { file: '' },
              bodySerializer: () =>
                toFormData({ file: source.file, name: source.name || undefined }),
            }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.ruleSets(programmeId) }),
  })
}

export function useDraftRuleSet(programmeId: string) {
  return useMutation({
    mutationFn: (text: string) =>
      unwrap(
        api.POST('/programmes/{id}/rule_sets/draft', {
          params: { path: { id: programmeId } },
          body: { text },
        }),
      ),
  })
}

export function usePromoteRule() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) =>
      unwrap(api.POST('/mapping_rules/{id}/promote', { params: { path: { id } } })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['mapping_rules'] }),
  })
}

export function useCheckResults(uploadId: string) {
  return useQuery({
    queryKey: keys.checkResults(uploadId),
    queryFn: async () =>
      (await unwrap(api.GET('/uploads/{id}/check_results', { params: { path: { id: uploadId } } })))
        .check_results,
  })
}

export function useAdminProgrammes() {
  return useQuery({
    queryKey: keys.admin.programmes,
    queryFn: async () => (await unwrap(api.GET('/admin/programmes'))).programmes,
  })
}

export function useSaveProgramme() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: ProgrammeInput }) =>
      unwrap(
        id
          ? api.PATCH('/admin/programmes/{id}', { params: { path: { id } }, body: input })
          : api.POST('/admin/programmes', { body: input }),
      ),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: keys.admin.programmes }),
        queryClient.invalidateQueries({ queryKey: keys.programmes }),
      ]),
  })
}

export function useAdminCompanies() {
  return useQuery({
    queryKey: keys.admin.companies,
    queryFn: async () => (await unwrap(api.GET('/admin/companies'))).companies,
  })
}

export function useSaveCompany() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: CompanyInput }) =>
      unwrap(
        id
          ? api.PATCH('/admin/companies/{id}', { params: { path: { id } }, body: input })
          : api.POST('/admin/companies', { body: input }),
      ),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: keys.admin.companies }),
        queryClient.invalidateQueries({ queryKey: keys.admin.users }),
      ]),
  })
}

export function useAdminUsers() {
  return useQuery({
    queryKey: keys.admin.users,
    queryFn: async () => (await unwrap(api.GET('/admin/users'))).users,
  })
}

export type UserSave =
  { id: string; input: UserInput } | { id?: undefined; input: Required<UserInput> }

export function useSaveUser() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (save: UserSave) =>
      unwrap(
        save.id
          ? api.PATCH('/admin/users/{id}', { params: { path: { id: save.id } }, body: save.input })
          : api.POST('/admin/users', { body: save.input }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.admin.users }),
  })
}

export function useDeleteUser() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) =>
      unwrap(api.DELETE('/admin/users/{id}', { params: { path: { id } } })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.admin.users }),
  })
}
