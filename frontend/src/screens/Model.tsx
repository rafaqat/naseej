import { ArrowLeft, Wrench } from 'lucide-react'
import { describeAfter, describeBefore } from '../domain/applications'
import { lazy, Suspense, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { useAllElements, useElement, useElements, useUpload } from '../api/queries'
import type { ElementDetail, ElementFilter, ElementSummary, PropertyValue } from '../api/types'
import {
  Code,
  ElementStatusTag,
  EmptyState,
  ErrorNote,
  Loading,
  PassFail,
  buttonClass,
  formatValue,
  useFormatters,
} from '../components/ui'
import { CheckResultList } from '../components/CheckResults'
import { groupByKind } from '../domain/ruleSetKinds'
import { STATUS_COLOUR, STATUS_ORDER } from '../viewer/colours'

const IfcViewer = lazy(() => import('../viewer/IfcViewer'))

const FILTERS: ElementFilter[] = ['issues', 'changed', 'all']

export function ModelScreen() {
  const { t } = useTranslation()
  const { id = '' } = useParams()
  const upload = useUpload(id)
  const [filter, setFilter] = useState<ElementFilter>('issues')
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<string | null>(null)
  const list = useElements(id, filter, page)
  const ready = upload.data?.has_repaired_file === true
  const everything = useAllElements(id, ready)

  const known = new Map<string, ElementSummary>()
  for (const element of [...(everything.data ?? []), ...(list.data?.elements ?? [])]) {
    known.set(element.global_id, element)
  }
  const selectedElement = selected ? known.get(selected) : undefined
  const pages = list.data ? Math.max(1, Math.ceil(list.data.total / list.data.per_page)) : 1

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center gap-4">
        <Link to="/uploads" className={buttonClass.quiet}>
          <ArrowLeft className="size-4 rtl:-scale-x-100" aria-hidden />
          {t('model.back')}
        </Link>
        <h1 className="text-2xl font-bold">{t('model.title')}</h1>
        {upload.data && (
          <bdi dir="ltr" className="text-grey-600">
            {upload.data.file_name}
          </bdi>
        )}
        <Legend />
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="h-[38rem]">
          {upload.isPending ? (
            <Loading />
          ) : upload.isError ? (
            <ErrorNote error={upload.error} />
          ) : !ready ? (
            <EmptyState title={t('model.noRepaired')} />
          ) : (
            <Suspense fallback={<Loading />}>
              <IfcViewer
                uploadId={id}
                elements={everything.data ?? []}
                selectedGlobalId={selected}
                onSelect={setSelected}
              />
            </Suspense>
          )}
        </div>

        <section aria-labelledby="elements-title" className="flex min-h-0 flex-col">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 id="elements-title" className="text-lg font-bold">
              {t('model.elements')}
            </h2>
            <div role="tablist" className="flex gap-1">
              {FILTERS.map((f) => (
                <button
                  key={f}
                  type="button"
                  role="tab"
                  aria-selected={filter === f}
                  data-testid={`filter-${f}`}
                  onClick={() => {
                    setFilter(f)
                    setPage(1)
                  }}
                  className={`rounded px-3 py-1 text-sm ${filter === f ? 'bg-ink text-white' : 'hover:bg-grey-100'}`}
                >
                  {t(`model.filter.${f}`)}
                </button>
              ))}
            </div>
          </div>
          {list.isPending ? (
            <Loading />
          ) : list.isError ? (
            <ErrorNote error={list.error} />
          ) : list.data.elements.length === 0 ? (
            <p className="text-grey-600" data-testid="elements-empty">
              {t(`model.elementsEmpty.${filter}`)}
            </p>
          ) : (
            <ul
              className="max-h-[28rem] flex-1 divide-y divide-grey-200 overflow-y-auto rounded-lg border border-grey-200"
              data-testid="element-list"
            >
              {list.data.elements.map((element) => (
                <li key={element.id}>
                  <button
                    type="button"
                    onClick={() => setSelected(element.global_id)}
                    aria-current={selected === element.global_id}
                    data-testid="element-row"
                    data-status={element.status}
                    className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-start ${
                      selected === element.global_id ? 'bg-grey-100' : 'hover:bg-grey-50'
                    }`}
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">
                        {element.name ?? element.global_id}
                      </span>
                      <Code>
                        {element.ifc_class}
                        {element.predefined_type ? ` / ${element.predefined_type}` : ''}
                      </Code>
                    </span>
                    <ElementStatusTag status={element.status} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {pages > 1 && (
            <div className="mt-2 flex items-center justify-between text-sm">
              <button
                type="button"
                className={buttonClass.quiet}
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
              >
                {t('model.previous')}
              </button>
              <span>{t('model.page', { page, pages })}</span>
              <button
                type="button"
                className={buttonClass.quiet}
                disabled={page >= pages}
                onClick={() => setPage((p) => p + 1)}
              >
                {t('model.next')}
              </button>
            </div>
          )}
        </section>
      </div>

      {upload.data && (
        <section className="mt-8" aria-labelledby="checks-title" data-testid="check-results">
          <h2 id="checks-title" className="mb-2 text-lg font-bold">
            {t('model.checks')}
          </h2>
          <CheckResultList uploadId={id} fileName={upload.data.file_name} />
        </section>
      )}

      <section className="mt-8" aria-live="polite">
        {selectedElement ? (
          <ElementPanel elementId={selectedElement.id} />
        ) : (
          <p className="text-grey-600">{t('model.selectHint')}</p>
        )}
      </section>
    </>
  )
}

function Legend() {
  const { t } = useTranslation()
  return (
    <ul className="ms-auto flex flex-wrap gap-3 text-sm" aria-label={t('model.legend')}>
      {STATUS_ORDER.map((status) => (
        <li key={status} className="inline-flex items-center gap-1">
          <span
            className="inline-block size-3 rounded-sm border border-grey-300"
            style={{ background: STATUS_COLOUR[status] }}
            aria-hidden
          />
          {t(`model.status.${status}`)}
        </li>
      ))}
    </ul>
  )
}

function ElementPanel({ elementId }: { elementId: string }) {
  const element = useElement(elementId)
  if (element.isPending) return <Loading />
  if (element.isError) return <ErrorNote error={element.error} />
  return <ElementDetailView detail={element.data} />
}

export function ElementDetailView({ detail }: { detail: ElementDetail }) {
  const { t } = useTranslation()
  const { date } = useFormatters()
  const { element } = detail
  const reclassified =
    element.original_ifc_class && element.original_ifc_class !== element.ifc_class
  return (
    <div className="space-y-6" data-testid="element-detail">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-xl font-bold">{element.name ?? element.global_id}</h2>
        <Code>
          {element.ifc_class}
          {element.predefined_type ? ` / ${element.predefined_type}` : ''}
        </Code>
        <ElementStatusTag status={element.status} />
        {reclassified && (
          <span className="text-sm text-grey-600">
            {t('model.reclassified', { from: element.original_ifc_class ?? '' })}
          </span>
        )}
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 text-sm">
        <dt className="text-grey-600">{t('model.globalId')}</dt>
        <dd>
          <Code>{element.global_id}</Code>
        </dd>
        {element.storey && (
          <>
            <dt className="text-grey-600">{t('model.storey')}</dt>
            <dd>{element.storey}</dd>
          </>
        )}
        {element.issue_count > 0 && (
          <>
            <dt className="text-grey-600">{t('model.idsResults')}</dt>
            <dd className="text-brand" data-testid="issue-count">
              {t('model.issues', { count: element.issue_count })}
            </dd>
          </>
        )}
      </dl>

      <div className="grid gap-6 lg:grid-cols-2">
        <PropertyTable title={t('model.propertiesBefore')} properties={detail.properties_before} />
        <PropertyTable title={t('model.propertiesAfter')} properties={detail.properties_after} />
      </div>

      <div>
        <h3 className="mb-2 font-bold">{t('model.rulesApplied')}</h3>
        {detail.applications.length === 0 ? (
          <p className="text-sm text-grey-600">{t('model.noApplications')}</p>
        ) : (
          <ul className="space-y-2">
            {detail.applications.map((application) => (
              <li key={application.id} className="rounded border border-grey-200 p-3 text-sm">
                <span className="me-2 font-semibold">
                  {t(`review.outcome.${application.outcome}`)}
                </span>
                <Code>{describeBefore(application.before)}</Code>
                <span className="mx-2" aria-hidden>
                  →
                </span>
                <Code>{application.after.map(describeAfter).join('; ')}</Code>
                <span className="ms-2 text-grey-600">{date(application.applied_at)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div>
        <h3 className="mb-2 font-bold">{t('model.idsResults')}</h3>
        {detail.ids_results.length === 0 ? (
          <p className="text-sm text-grey-600">{t('model.noResults')}</p>
        ) : (
          <div className="space-y-4">
            {groupByKind(detail.ids_results, (result) => result.kind).map(({ kind, items }) => (
              <div key={kind} data-testid="ids-group" data-kind={kind}>
                <h4 className="mb-1 font-semibold">{t(`ruleSetKind.${kind}`)}</h4>
                <table className="w-full text-sm">
                  <tbody>
                    {items.map((result, i) => (
                      <tr key={i} className="border-t border-grey-200 align-top">
                        <td className="py-2 pe-3 text-grey-600">
                          {t(`model.phase.${result.phase}`)}
                        </td>
                        <td className="py-2 pe-3">{result.specification}</td>
                        <td className="py-2 pe-3">
                          <PassFail passed={result.passed} />
                        </td>
                        <td className="py-2 text-grey-600">{result.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function PropertyTable({ title, properties }: { title: string; properties: PropertyValue[] }) {
  const { t } = useTranslation()
  return (
    <div>
      <h3 className="mb-2 font-bold">{title}</h3>
      {properties.length === 0 ? (
        <p className="text-sm text-grey-600">{t('model.noProperties')}</p>
      ) : (
        <table className="w-full text-sm">
          <thead className="bg-grey-100">
            <tr>
              <th className="px-2 py-1 text-start font-semibold">{t('model.pset')}</th>
              <th className="px-2 py-1 text-start font-semibold">{t('model.property')}</th>
              <th className="px-2 py-1 text-start font-semibold">{t('model.value')}</th>
              <th className="px-2 py-1 text-start font-semibold">{t('model.origin')}</th>
            </tr>
          </thead>
          <tbody>
            {properties.map((p, i) => (
              <tr
                key={`${p.pset_name}.${p.prop_name}.${i}`}
                className={`border-t border-grey-200 ${p.source === 'repair' ? 'font-semibold' : ''}`}
              >
                <td className="px-2 py-1">
                  <Code>{p.pset_name}</Code>
                  {!p.is_standard && (
                    <span className="ms-1 text-grey-600">({t('review.notStandard')})</span>
                  )}
                </td>
                <td className="px-2 py-1">
                  <Code>{p.prop_name}</Code>
                </td>
                <td className="px-2 py-1">
                  <Code>
                    {formatValue(p.value)}
                    {p.unit ? ` ${p.unit}` : ''}
                  </Code>
                </td>
                <td className="px-2 py-1">
                  <span className="inline-flex items-center gap-1">
                    {p.source === 'repair' && <Wrench className="size-4" aria-hidden />}
                    {t(`model.valueSource.${p.source}`)}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
