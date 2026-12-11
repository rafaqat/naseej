import {
  AirVent,
  Crosshair,
  DoorOpen,
  Eye,
  Focus,
  ListFilter,
  Maximize,
  Scissors,
  Trash2,
  type LucideIcon,
} from 'lucide-react'
import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import {
  QUICK_CLASSES,
  isHidden,
  isOnly,
  type ClassEntry,
  type ViewAction,
  type ViewState,
} from './toolbar'

const QUICK_ICON: Record<(typeof QUICK_CLASSES)[number]['key'], LucideIcon> = {
  acUnits: AirVent,
  doors: DoorOpen,
}

type Props = {
  disabled: boolean
  classes: ClassEntry[]
  view: ViewState
  visibleClasses: string[]
  dispatch: (action: ViewAction) => void
  selectedGlobalId: string | null
  sectioning: boolean
  onSectioning: (enabled: boolean) => void
  planes: number
  onDeletePlanes: () => void
  onFitModel: () => void
  onFitSelection: () => void
}

const toolClass = (pressed: boolean) =>
  `inline-flex items-center gap-1.5 rounded border px-2.5 py-1 text-sm font-semibold disabled:cursor-not-allowed disabled:border-grey-200 disabled:text-grey-600 ${
    pressed ? 'border-ink bg-ink text-white' : 'border-grey-300 bg-white text-ink hover:bg-grey-100'
  }`

function Tool({
  icon: Icon,
  pressed,
  children,
  ...button
}: {
  icon: LucideIcon
  pressed?: boolean
  children: ReactNode
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className'>) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      className={toolClass(pressed === true)}
      {...button}
    >
      <Icon className="size-4 shrink-0" aria-hidden />
      {children}
    </button>
  )
}

export function ViewerToolbar({
  disabled,
  classes,
  view,
  visibleClasses,
  dispatch,
  selectedGlobalId,
  sectioning,
  onSectioning,
  planes,
  onDeletePlanes,
  onFitModel,
  onFitSelection,
}: Props) {
  const { t } = useTranslation()
  const all = classes.map((entry) => entry.category)
  const showOnly = (category: string) =>
    dispatch(
      isOnly(view, category, all) ? { type: 'showAll' } : { type: 'showOnly', category, all },
    )

  return (
    <fieldset
      role="toolbar"
      aria-label={t('model.tools.label')}
      disabled={disabled}
      className="flex min-w-0 flex-col gap-2 border-b border-grey-200 bg-white p-2"
    >
      <div className="flex flex-wrap items-center gap-2">
        {QUICK_CLASSES.map(({ category, key }) => {
          const count = classes.find((entry) => entry.category === category)?.count ?? 0
          return (
            <Tool
              key={category}
              icon={QUICK_ICON[key]}
              pressed={isOnly(view, category, all)}
              disabled={count === 0}
              onClick={() => showOnly(category)}
              data-testid={`quick-${category}`}
            >
              {t(`model.tools.${key}`)} ({count})
            </Tool>
          )
        })}
        <details className="relative" data-testid="class-filter">
          <summary className={`${toolClass(view.kind === 'hidden')} cursor-pointer list-none`}>
            <ListFilter className="size-4 shrink-0" aria-hidden />
            {t('model.tools.classes')}
          </summary>
          <div className="absolute start-0 top-full z-10 mt-1 w-96 rounded border border-grey-300 bg-white p-2 shadow-lg">
            <p className="mb-2 text-sm text-grey-600">{t('model.tools.classesHint')}</p>
            <ul className="max-h-64 space-y-1 overflow-y-auto">
              {classes.map((entry) => (
                <li
                  key={entry.category}
                  className="flex items-center justify-between gap-2 text-sm"
                  data-testid="class-row"
                  data-category={entry.category}
                >
                  <label className="inline-flex min-w-0 items-center gap-2">
                    <input
                      type="checkbox"
                      className="accent-ink"
                      checked={view.kind !== 'isolated' && !isHidden(view, entry.category)}
                      onChange={() => dispatch({ type: 'toggleClass', category: entry.category })}
                      aria-label={`${t('model.tools.visible')}: ${entry.label}`}
                    />
                    <bdi dir="ltr" className="truncate font-mono">
                      {entry.label}
                    </bdi>
                    <span className="text-grey-600">({entry.count})</span>
                  </label>
                  <button
                    type="button"
                    className="shrink-0 rounded px-2 py-0.5 text-sm underline-offset-4 hover:underline"
                    onClick={() => showOnly(entry.category)}
                    aria-label={`${t('model.tools.showOnly')}: ${entry.label}`}
                  >
                    {t('model.tools.showOnly')}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </details>
        <Tool
          icon={Focus}
          pressed={view.kind === 'isolated'}
          disabled={!selectedGlobalId}
          onClick={() =>
            selectedGlobalId && dispatch({ type: 'isolate', globalId: selectedGlobalId })
          }
        >
          {t('model.tools.isolate')}
        </Tool>
        <Tool
          icon={Eye}
          disabled={view.kind === 'all'}
          onClick={() => dispatch({ type: 'showAll' })}
        >
          {t('model.tools.showAll')}
        </Tool>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Tool icon={Scissors} pressed={sectioning} onClick={() => onSectioning(!sectioning)}>
          {t('model.tools.section')}
        </Tool>
        <Tool icon={Trash2} disabled={planes === 0} onClick={onDeletePlanes}>
          {t('model.tools.deletePlanes', { count: planes })}
        </Tool>
        <Tool icon={Maximize} onClick={onFitModel}>
          {t('model.tools.fitModel')}
        </Tool>
        <Tool icon={Crosshair} disabled={!selectedGlobalId} onClick={onFitSelection}>
          {t('model.tools.fitSelection')}
        </Tool>
      </div>
      <p className="text-sm text-grey-600" aria-live="polite">
        {sectioning
          ? t('model.tools.sectionHint')
          : view.kind === 'isolated'
            ? t('model.tools.isolated')
            : t('model.tools.showing', { count: visibleClasses.length, total: classes.length })}
      </p>
    </fieldset>
  )
}
