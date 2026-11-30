import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import type { AppState, Update } from '../types'
import { INCIDENT_META, SCHOOL_HOURS_TEXT, STATUS_LABEL, WEEKDAYS, assistantColor, personRoleLabel } from '../lib/meta'
import { download } from '../lib/export'
import { formatShort, fromIso, today } from '../lib/dates'
import { fmtMin, fmtOrDash, timeRange } from '../lib/time'
import {
  deltaText,
  formatMonthlyHours,
  individualSheetCsv,
  monthCsv,
  monthEmailBody,
  monthSheets,
  shiftMonth,
  sheetsLog,
  spanText,
  summaryDates,
  type Sheet,
  type SummaryDateKind,
  type WeekDifference,
} from '../lib/monthly'
import { LogTable } from './Log'
import { tr, locale } from '../i18n'

const dayShort = (date: string) =>
  `${WEEKDAYS[(fromIso(date).getDay() + 6) % 7].slice(0, 3)} ${fromIso(date).getDate()}`

const absenceLabel = (type: 'vacation' | 'unpaid' | 'sick' | 'absence') =>
  ({
    vacation: tr('Congés payés'),
    unpaid: tr('Congé sans solde'),
    sick: tr('Arrêt maladie'),
    absence: tr('Absence'),
  })[type]

const tone = (m: number) => (m > 0 ? 'pos' : m < 0 ? 'neg' : '')

const weekDifferenceText = (week: WeekDifference) =>
  `${formatShort(week.from)} – ${formatShort(week.to)} : ${week.diff > 0 ? '+' : ''}${fmtMin(week.diff)}`

function SummaryIncidentCell({ sheet, kind, minutes }: { sheet: Sheet; kind: SummaryDateKind; minutes: number }) {
  const dates = summaryDates(sheet, kind)
  return (
    <td className="num">
      {fmtOrDash(minutes)}
      {dates.map((date) => <div className="sub" key={date}>{formatShort(date)}</div>)}
    </td>
  )
}

export function Monthly({ state, update }: { state: AppState; update: Update }) {
  const [month, setMonth] = useState(() => today().slice(0, 7))
  const [includeDetail, setIncludeDetail] = useState(false)
  const [excluded, setExcluded] = useState<string[]>([])
  const [printingPerson, setPrintingPerson] = useState<string | null>(null)
  useEffect(() => {
    const resetPrint = () => setPrintingPerson(null)
    window.addEventListener('afterprint', resetPrint)
    return () => window.removeEventListener('afterprint', resetPrint)
  }, [])
  const sheets = monthSheets(state, month)
  // Fiches individuelles incluses dans l'impression / le CSV (aucune par défaut)
  const detailSheets = includeDetail ? sheets.filter((s) => !excluded.includes(s.person.id)) : []
  const navigoNames = sheets.filter((s) => s.person.navigoPass).map((s) => s.person.name)
  const monthLabel = new Date(Number(month.slice(0, 4)), Number(month.slice(5)) - 1, 1).toLocaleDateString(locale(), {
    month: 'long',
    year: 'numeric',
  })
  const email = state.accountantEmail ?? ''

  const sendEmail = () => {
    const subject = tr('Heures de {mois} · cabinet dentaire', { mois: monthLabel })
    window.location.assign(
      `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(
        monthEmailBody(sheets, monthLabel),
      )}`,
    )
  }

  return (
    <section className={printingPerson ? 'single-print' : undefined}>
      <div className="toolbar">
        <div className="week-nav">
          <button type="button" className="btn" aria-label={tr('Mois précédent')} onClick={() => setMonth(shiftMonth(month, -1))}>
            ◀
          </button>
          <div className="week-label">
            <strong className="cap">{monthLabel}</strong>
          </div>
          <button type="button" className="btn" aria-label={tr('Mois suivant')} onClick={() => setMonth(shiftMonth(month, 1))}>
            ▶
          </button>
          <button type="button" className="btn" onClick={() => setMonth(today().slice(0, 7))}>
            {tr('Ce mois-ci')}
          </button>
        </div>
        <div className="spacer" />
        <input
          type="email"
          className="email-input"
          placeholder={tr('E-mail de la comptable')}
          aria-label={tr('E-mail de la comptable')}
          value={email}
          onChange={(e) => update((s) => ({ ...s, accountantEmail: e.target.value }))}
        />
        <button type="button" className="btn" disabled={sheets.length === 0} onClick={sendEmail}>
          {tr("Préparer l'e-mail")}
        </button>
        <button
          type="button"
          className="btn"
          disabled={sheets.length === 0}
          onClick={() => download(`heures-${month}.csv`, monthCsv(sheets, detailSheets), 'text/csv')}
        >
          {tr('Télécharger le CSV')}
        </button>
        <button type="button" className="btn primary" disabled={sheets.length === 0} onClick={() => {
          flushSync(() => setPrintingPerson(null))
          window.print()
        }}>
          {tr('Imprimer / enregistrer en PDF')}
        </button>
      </div>

      <div className="download-options">
        <label className="check">
          <input type="checkbox" checked={includeDetail} onChange={(e) => setIncludeDetail(e.target.checked)} />
          {tr("Inclure la fiche détaillée de chaque personne dans l'impression et le CSV")}
        </label>
        {includeDetail && (
          <div className="chips">
            {sheets.map((s) => {
              const on = !excluded.includes(s.person.id)
              return (
                <label key={s.person.id} className={`chip${on ? ' on' : ''}`}>
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() =>
                      setExcluded((cur) => (on ? [...cur, s.person.id] : cur.filter((id) => id !== s.person.id)))
                    }
                  />
                  {s.person.name}
                </label>
              )
            })}
          </div>
        )}
      </div>

      <p className="note">
        {tr(
          "« Préparer l'e-mail » ouvre votre messagerie avec le récapitulatif déjà rédigé ; joignez le PDF (Imprimer → Enregistrer en PDF) ou le CSV. Par défaut, seuls le récapitulatif et le suivi détaillé sont téléchargés.",
        )}
      </p>
      <p className="note">{tr('Chaque fiche individuelle peut être téléchargée ou imprimée séparément, sans le suivi général.')}</p>

      {sheets.length === 0 ? (
        <p className="empty">{tr('Aucune personne sous contrat ce mois-ci.')}</p>
      ) : (
        <>
          <div className={printingPerson ? 'no-print' : undefined}>
          <div className="print-title">
            <h1 className="cap">{tr('Heures de {mois}', { mois: monthLabel })}</h1>
          </div>
          <div className="card table-wrap summary">
            <table className="hours lines auto">
              <thead>
                <tr>
                  <th>{tr('Personne')}</th>
                  <th>{tr('Contrat')}</th>
                  <th className="summary-compact">{tr('Heures par semaine')}</th>
                  <th className="summary-compact">{tr('Début du contrat')}</th>
                  <th className="summary-compact">{tr('Fin du contrat')}</th>
                  <th>{tr('Pass Navigo')}</th>
                  <th>{tr('Contrat du mois')}</th>
                  <th>{tr('Réalisées')}</th>
                  <th>{tr('Fériés')}</th>
                  <th>{tr('CP')}</th>
                  <th>{tr('Sans solde')}</th>
                  <th>{tr('Arrêt maladie')}</th>
                  <th>{tr('Absences')}</th>
                  <th>{tr('Retards')}</th>
                  <th>{tr('H. en moins')}</th>
                  <th>{tr('Récup.')}</th>
                  <th>{tr('Heures en plus')}</th>
                  <th>{tr('Écart')}</th>
                </tr>
              </thead>
              <tbody>
                {sheets.map((s) => (
                  <tr key={s.person.id}>
                    <td>
                      <span className="dot" style={{ background: assistantColor(state.assistants, s.person.id) }} />{' '}
                      <strong>{s.person.name}</strong>
                      <div className="sub">{personRoleLabel(s.person)}</div>
                    </td>
                    <td>{tr(s.person.contractType) || '—'}</td>
                    <td className="num summary-compact">{s.person.weeklyHours} h</td>
                    <td className="summary-compact">{formatShort(s.person.contractStart)}</td>
                    <td className="summary-compact">{s.person.contractEnd ? formatShort(s.person.contractEnd) : tr('Non renseignée')}</td>
                    <td className={`num ${s.person.navigoPass ? 'strong' : ''}`}>{s.person.navigoPass ? tr('Oui') : tr('Non')}</td>
                    <td className="num">{formatMonthlyHours(s.contractMinutes)}</td>
                    <td className="num strong">{fmtMin(s.totals.worked)}</td>
                    <SummaryIncidentCell sheet={s} kind="holiday" minutes={s.totals.festivo} />
                    <SummaryIncidentCell sheet={s} kind="vacation" minutes={s.totals.vacation} />
                    <SummaryIncidentCell sheet={s} kind="unpaid" minutes={s.totals.unpaid} />
                    <SummaryIncidentCell sheet={s} kind="sick" minutes={s.totals.sick} />
                    <SummaryIncidentCell sheet={s} kind="absence" minutes={s.totals.absence} />
                    <SummaryIncidentCell sheet={s} kind="late" minutes={s.totals.late} />
                    <SummaryIncidentCell sheet={s} kind="less" minutes={s.totals.less} />
                    <SummaryIncidentCell sheet={s} kind="recovered" minutes={s.totals.recovered} />
                    <SummaryIncidentCell sheet={s} kind="extra" minutes={s.totals.extra} />
                    <td className="num">
                      <strong className={tone(s.diff)}>{formatMonthlyHours(s.diff, true)}</strong>
                      {s.weeks.map((week) => (
                        <div key={week.from} className={`sub ${tone(week.diff)}`}>{weekDifferenceText(week)}</div>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="note">{tr("Les dates indiquent les événements enregistrés, même lorsqu'aucune heure n'est décomptée.")}</p>
          <p className="note">{tr("Les écarts hebdomadaires comparent chaque semaine, limitée aux jours du mois affiché, au contrat calculé au prorata de ces jours, en incluant les congés payés et jours fériés. Les jours futurs restent prévisionnels. Leur somme peut différer de l'écart mensuel, calculé sur la référence mensuelle du contrat.")}</p>
          <p className="note navigo-note">
            <strong>{tr('Pass Navigo :')}</strong> {navigoNames.length ? navigoNames.join(', ') : tr('personne')}
          </p>
          <p className="note">
            <strong>{tr('Contrat du mois')}</strong>{' '}
            {tr('= 173,34 h × heures hebdomadaires ÷ 40 ; mois incomplet : prorata des jours ouvrés. Estimation à vérifier avec la comptable.')} <strong>{tr('Écart')}</strong>{' '}
            {tr(
              "= réalisées + fériés + congés payés − contrat : un écart positif correspond à des heures en plus, un écart négatif à des heures en moins (l'arrêt maladie, le congé sans solde et les absences sont déduits).",
            )}
          </p>

          <h2 className="section-title">{tr('Suivi détaillé du mois')}</h2>
          <LogTable entries={sheetsLog(sheets)} />
          </div>

          {sheets.map((s) => (
            <SheetCard
              key={s.person.id}
              sheet={s}
              monthLabel={monthLabel}
              color={assistantColor(state.assistants, s.person.id)}
              printed={printingPerson ? printingPerson === s.person.id : detailSheets.some((d) => d.person.id === s.person.id)}
              onPrint={() => {
                flushSync(() => setPrintingPerson(s.person.id))
                window.print()
              }}
            />
          ))}
        </>
      )}
    </section>
  )
}

function SheetCard({
  sheet: s,
  monthLabel,
  color,
  printed,
  onPrint,
}: {
  sheet: Sheet
  monthLabel: string
  color: string
  printed: boolean
  onPrint: () => void
}) {
  const p = s.person
  const t = s.totals
  const breakdown: [string, number][] = [
    [tr('Heures prévues'), t.planned],
    [tr('Heures réalisées'), t.worked],
    [tr('Jours fériés'), t.festivo],
    [tr('Congés payés'), t.vacation],
    [tr('Congé sans solde'), t.unpaid],
    [tr('Arrêt maladie'), t.sick],
    [tr('Absences'), t.absence],
    [tr('Retards'), t.late],
    [tr('Heures en moins'), t.less],
    [tr('Heures récupérées'), t.recovered],
    [tr('Heures en plus'), t.extra],
  ]

  return (
    <article className={`card sheet${printed ? '' : ' no-print'}`}>
      <header className="sheet-head">
        <div>
          <h2>
            <span className="dot" style={{ background: color }} /> {p.name}
          </h2>
          <div className="sub">{personRoleLabel(p)}</div>
        </div>
        <div className="sheet-head-actions">
          <div className="sheet-month cap">{monthLabel}</div>
          <button type="button" className="btn" onClick={() => {
            const name = p.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase()
            download(`fiche-${name || 'personne'}-${s.month}.csv`, individualSheetCsv(s), 'text/csv')
          }}>{tr('Télécharger cette fiche (CSV)')}</button>
          <button type="button" className="btn" onClick={onPrint}>{tr('Imprimer cette fiche / PDF')}</button>
        </div>
      </header>

      <dl className="facts">
        <div>
          <dt>{tr('Contrat')}</dt>
          <dd>{tr(p.contractType)}</dd>
        </div>
        <div>
          <dt>{tr("Date d'entrée")}</dt>
          <dd>{formatShort(p.hireDate)}</dd>
        </div>
        <div>
          <dt>{tr('Début du contrat')}</dt>
          <dd>{formatShort(p.contractStart)}</dd>
        </div>
        <div>
          <dt>{tr('Fin du contrat')}</dt>
          <dd>{p.contractEnd ? formatShort(p.contractEnd) : tr('Non renseignée')}</dd>
        </div>
        <div>
          <dt>{tr('Heures par semaine')}</dt>
          <dd>{p.weeklyHours} h</dd>
        </div>
        <div>
          <dt>{tr('Pass Navigo')}</dt>
          <dd>{p.navigoPass ? tr('Oui') : tr('Non')}</dd>
        </div>
      </dl>

      <div className="kpis">
        <div className="kpi">
          <span>{tr('Contrat du mois')}</span>
          <strong>{formatMonthlyHours(s.contractMinutes)}</strong>
        </div>
        <div className="kpi">
          <span>{tr('Heures réalisées')}</span>
          <strong>{fmtMin(t.worked)}</strong>
        </div>
        <div className={`kpi ${tone(s.diff)}`}>
          <span>{s.diff > 0 ? tr('Heures en plus') : s.diff < 0 ? tr('Heures en moins') : tr('Écart')}</span>
          <strong>{formatMonthlyHours(s.diff, true)}</strong>
        </div>
      </div>

      <h3>{tr('Écarts hebdomadaires')}</h3>
      {s.weeks.length === 0 ? (
        <p className="muted">{tr("Aucun écart hebdomadaire.")}</p>
      ) : (
        <ul className="dated">
          {s.weeks.map((week) => (
            <li key={week.from}>
              <span className="when">{formatShort(week.from)}</span>
              <span>{tr('Semaine jusqu’au {date}', { date: formatShort(week.to) })}</span>
              <strong className={`num ${tone(week.diff)}`}>{week.diff > 0 ? '+' : ''}{fmtMin(week.diff)}</strong>
            </li>
          ))}
        </ul>
      )}
      <p className="note">{tr("Les écarts hebdomadaires comparent chaque semaine, limitée aux jours du mois affiché, au contrat calculé au prorata de ces jours, en incluant les congés payés et jours fériés. Les jours futurs restent prévisionnels. Leur somme peut différer de l'écart mensuel, calculé sur la référence mensuelle du contrat.")}</p>

      <h3>{tr('Détail des heures')}</h3>
      <div className="breakdown">
        {breakdown.map(([label, m]) => (
          <div key={label}>
            <span>{label}</span>
            <strong>{fmtOrDash(m)}</strong>
          </div>
        ))}
      </div>

      <h3>{tr('Absences, congés et jours fériés')}</h3>
      {s.absences.length === 0 && s.holidays.length === 0 ? (
        <p className="muted">{tr('Aucun ce mois-ci.')}</p>
      ) : (
        <ul className="dated">
          {[
            ...s.absences.map((a) => ({ date: a.date, label: absenceLabel(a.type), minutes: a.minutes, type: a.type as string, note: a.note })),
            ...s.holidays.map((h) => ({
              date: h.date,
              label: tr('Jour férié · {nom}', { nom: h.name }),
              minutes: h.minutes,
              type: 'holiday',
              note: '',
            })),
          ]
            .sort((a, b) => a.date.localeCompare(b.date))
            .map((e, i) => (
              <li key={`${e.date}-${e.type}-${i}`}>
                <span className="when">{dayShort(e.date)}</span>
                <span>{e.label}{e.note && <span className="sub"> · {e.note}</span>}</span>
                <span className="num">{e.minutes > 0 ? fmtMin(e.minutes) : '–'}</span>
              </li>
            ))}
        </ul>
      )}

      <h3>{tr('Retards, heures en moins, récupérations et heures en plus')}</h3>
      {s.movements.length === 0 ? (
        <p className="muted">{tr('Aucun ce mois-ci.')}</p>
      ) : (
        <ul className="dated">
          {s.movements.map((m, i) => (
            <li key={`${m.date}-${m.type}-${i}`}>
              <span className="when">{formatShort(m.date)}</span>
              <span>
                <span className={`badge inc-${m.type}`}>{INCIDENT_META[m.type].short}</span>
                {m.note && <span className="sub"> {m.note}</span>}
              </span>
              <span className="num">{fmtMin(m.minutes)}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="late-balance">
        <span>{tr('Solde précédent :')} <strong>{s.lateBalance.before === 0 ? '–' : fmtMin(s.lateBalance.before)}</strong></span>
        <span>{tr('Retards :')} <strong>{fmtOrDash(s.lateBalance.late)}</strong></span>
        <span>{tr('Heures en moins :')} <strong>{fmtOrDash(s.lateBalance.less)}</strong></span>
        <span>{tr('Récupérées :')} <strong>{fmtOrDash(s.lateBalance.recovered)}</strong></span>
        <span>
          {tr('Reste à récupérer :')}{' '}
          <strong className={s.lateBalance.pending > 0 ? 'neg' : 'pos'}>
            {s.lateBalance.pending > 0
              ? fmtMin(s.lateBalance.pending)
              : s.lateBalance.pending < 0
                ? tr('en sa faveur {duree}', { duree: fmtMin(-s.lateBalance.pending) })
                : tr('à jour')}
          </strong>
        </span>
      </div>

      <h3>{tr('Arrivées et départs')}</h3>
      <dl className="facts">
        <div>
          <dt>{tr('Arrivée la plus tôt')}</dt>
          <dd>{s.earliestStart ? `${s.earliestStart.time} · ${dayShort(s.earliestStart.date)}` : '–'}</dd>
        </div>
        <div>
          <dt>{tr('Arrivée la plus tard')}</dt>
          <dd>{s.latestStart ? `${s.latestStart.time} · ${dayShort(s.latestStart.date)}` : '–'}</dd>
        </div>
        <div>
          <dt>{tr('Départ le plus tôt')}</dt>
          <dd>{s.earliestEnd ? `${s.earliestEnd.time} · ${dayShort(s.earliestEnd.date)}` : '–'}</dd>
        </div>
        <div>
          <dt>{tr('Départ le plus tard')}</dt>
          <dd>{s.latestEnd ? `${s.latestEnd.time} · ${dayShort(s.latestEnd.date)}` : '–'}</dd>
        </div>
      </dl>
      {s.changes.length === 0 ? (
        <p className="muted">{tr("Aucun changement d'horaire par rapport à l'horaire fixe.")}</p>
      ) : (
        <div className="table-wrap">
          <table className="inner lines auto">
            <thead>
              <tr>
                <th>{tr('Jour')}</th>
                <th>{tr('Horaire fixe')}</th>
                <th>{tr('Horaire ce jour-là')}</th>
                <th>{tr('Arrivée')}</th>
                <th>{tr('Départ')}</th>
              </tr>
            </thead>
            <tbody>
              {s.changes.map((c) => (
                <tr key={c.date}>
                  <td>{dayShort(c.date)}</td>
                  <td>{c.fixed}</td>
                  <td>{c.actual}</td>
                  <td>{c.startDelta === null ? '–' : deltaText(c.startDelta, 'start')}</td>
                  <td>{c.endDelta === null ? '–' : deltaText(c.endDelta, 'end')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h3>{tr('Détail jour par jour')}</h3>
      <div className="table-wrap">
        <table className="inner lines auto">
          <thead>
            <tr>
              <th>{tr('Jour')}</th>
              <th>{tr('Horaire')}</th>
              <th>{tr('Statut')}</th>
              <th className="num">{tr('Réalisées')}</th>
              <th>{tr('Incidents')}</th>
            </tr>
          </thead>
          <tbody>
            {s.days.map((d) => (
              <tr key={d.date} className={d.status ? `row-${d.status}` : ''}>
                <td className="nowrap">{dayShort(d.date)}</td>
                <td>{d.school ? tr('École {heures}', { heures: SCHOOL_HOURS_TEXT }) : spanText(d.shifts)}</td>
                <td>{d.status ? STATUS_LABEL[d.status] : ''}</td>
                <td className="num">{fmtOrDash(d.totals.worked)}</td>
                <td>
                  {d.incidents.map((i) => (
                    <span key={i.id} className={`badge inc-${i.type}`}>
                      {INCIDENT_META[i.type].short}
                      {timeRange(i.absenceStartTime, i.absenceEndTime) && ` ${timeRange(i.absenceStartTime, i.absenceEndTime)}`}
                      {i.minutes != null && !timeRange(i.absenceStartTime, i.absenceEndTime) && ` ${fmtMin(i.minutes)}`}
                    </span>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </article>
  )
}
