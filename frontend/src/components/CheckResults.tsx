import { Download } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { checkResultBcfUrl } from '../api/client'
import { useCheckResults } from '../api/queries'
import type { CheckResult } from '../api/types'
import { groupByKind } from '../domain/ruleSetKinds'
import { ErrorNote, Loading, useFormatters } from './ui'

const kindOf = (result: CheckResult) => result.rule_set.kind

function BcfLink({ result, fileName }: { result: CheckResult; fileName: string }) {
  const { t } = useTranslation()
  const base = fileName.replace(/\.ifc$/i, '')
  return (
    <a
      href={checkResultBcfUrl(result.id)}
      download={`${base}-${result.rule_set.kind}-${result.phase}.bcf`}
      className="inline-flex items-center gap-1 text-sm underline underline-offset-4"
      data-testid="bcf-link"
      data-phase={result.phase}
      data-kind={result.rule_set.kind}
    >
      <Download className="size-4" aria-hidden />
      {t(`model.downloadBcf.${result.rule_set.kind}`, {
        phase: t(`model.phase.${result.phase}`),
      })}
    </a>
  )
}

export function BcfLinks({ uploadId, fileName }: { uploadId: string; fileName: string }) {
  const results = useCheckResults(uploadId)
  if (results.isPending) return <Loading />
  if (results.isError) return <ErrorNote error={results.error} />
  return (
    <span className="flex flex-col items-start gap-1">
      {groupByKind(results.data, kindOf)
        .flatMap((group) => group.items)
        .filter((result) => result.has_bcf)
        .map((result) => (
          <BcfLink key={result.id} result={result} fileName={fileName} />
        ))}
    </span>
  )
}

export function CheckResultList({ uploadId, fileName }: { uploadId: string; fileName: string }) {
  const { t } = useTranslation()
  const { percent } = useFormatters()
  const results = useCheckResults(uploadId)
  if (results.isPending) return <Loading />
  if (results.isError) return <ErrorNote error={results.error} />
  if (results.data.length === 0)
    return <p className="text-sm text-grey-600">{t('model.noChecks')}</p>
  return (
    <div className="space-y-4">
      {groupByKind(results.data, kindOf).map(({ kind, items }) => (
        <div key={kind} data-testid="check-group" data-kind={kind}>
          <h3 className="mb-1 font-semibold">{t(`ruleSetKind.${kind}`)}</h3>
          <ul className="divide-y divide-grey-200 rounded-lg border border-grey-200">
            {items.map((result) => (
              <li
                key={result.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 text-sm"
                data-testid="check-result"
                data-phase={result.phase}
                data-kind={kind}
              >
                <span className="font-semibold">{t(`model.phase.${result.phase}`)}</span>
                <span>
                  {t('model.checkSummary', {
                    ruleSet: result.rule_set.name,
                    passed: result.passed,
                    failed: result.failed,
                  })}
                </span>
                <strong className="tabular-nums">{percent(result.pass_rate)}</strong>
                {result.has_bcf && (
                  <span className="ms-auto">
                    <BcfLink result={result} fileName={fileName} />
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}
