import { useEffect, useRef, type ReactNode } from 'react'
import { addDays, formatWeekRange, isoWeekNumber, mondayOf, today } from '../lib/dates'
import { tr } from '../i18n'

function Svg({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}

export const IconEdit = () => (
  <Svg>
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
  </Svg>
)
export const IconTrash = () => (
  <Svg>
    <path d="M3 6h18" />
    <path d="M8 6V4h8v2" />
    <path d="m19 6-1 14H6L5 6" />
    <path d="M10 11v6M14 11v6" />
  </Svg>
)
export const IconClose = () => (
  <Svg>
    <path d="M18 6 6 18M6 6l12 12" />
  </Svg>
)
export const IconPlus = () => (
  <Svg>
    <path d="M12 5v14M5 12h14" />
  </Svg>
)

export function Modal({
  title,
  onClose,
  children,
}: {
  title: string
  onClose: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      className="modal"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) ref.current?.close()
      }}
    >
      <div className="modal-head">
        <h2>{title}</h2>
        <button type="button" className="icon-btn" aria-label={tr('Fermer')} onClick={() => ref.current?.close()}>
          <IconClose />
        </button>
      </div>
      {children}
    </dialog>
  )
}

export function WeekNav({
  monday,
  onChange,
}: {
  monday: string
  onChange: (monday: string) => void
}) {
  return (
    <div className="week-nav">
      <button type="button" className="btn" onClick={() => onChange(addDays(monday, -7))} aria-label={tr('Semaine précédente')}>
        ◀
      </button>
      <div className="week-label">
        <strong>{tr('Semaine {n}', { n: isoWeekNumber(monday) })}</strong>
        <span>{formatWeekRange(monday)}</span>
      </div>
      <button type="button" className="btn" onClick={() => onChange(addDays(monday, 7))} aria-label={tr('Semaine suivante')}>
        ▶
      </button>
      <button type="button" className="btn" onClick={() => onChange(mondayOf(today()))}>
        {tr("Aujourd'hui")}
      </button>
      <input
        type="date"
        aria-label={tr('Aller à une date')}
        value={monday}
        onChange={(e) => e.target.value && onChange(mondayOf(e.target.value))}
      />
    </div>
  )
}
