import { useState } from 'react'
import type { AppState } from '../types'
import { locale, tr } from '../i18n'
import { today } from '../lib/dates'
import { buildSheet, formatMonthlyHours, monthlyContractMinutes, monthRange } from '../lib/monthly'
import { fmtMin } from '../lib/time'

export function Salary({ state }: { state: AppState }) {
  const [month, setMonth] = useState(() => today().slice(0, 7))
  const [personId, setPersonId] = useState('')
  const [includeNavigoOverride, setIncludeNavigoOverride] = useState<boolean | null>(null)
  const [navigoPrice, setNavigoPrice] = useState('90.80')
  const [navigoPercentage, setNavigoPercentage] = useState('50')
  const { from, to } = monthRange(month)
  const people = state.assistants.filter((person) => {
    const start = person.contractStart || person.hireDate
    return (!start || start <= to) && (!person.contractEnd || person.contractEnd >= from)
  })
  const person = people.find((item) => item.id === personId)
  const sheet = person ? buildSheet(state, person, month) : null
  const start = person?.contractStart || person?.hireDate
  const fullMonth = !!person && (!start || start <= from) && (!person.contractEnd || person.contractEnd >= to)
  const eligible = !!person && person.weeklyHours === 40 && fullMonth
  const rate = 2100 / (monthlyContractMinutes(40) / 60)
  const formatMoney = (value: number) => new Intl.NumberFormat(locale(), {
    style: 'currency', currency: 'EUR',
  }).format(value)
  const variation = sheet ? sheet.diff / 60 * rate : 0
  const includeNavigo = includeNavigoOverride ?? person?.navigoPass ?? false
  const price = Number(navigoPrice)
  const percentage = Number(navigoPercentage)
  const validNavigo = navigoPrice !== '' && navigoPercentage !== '' && Number.isFinite(price) &&
    Number.isFinite(percentage) && price >= 0 && percentage >= 0 && percentage <= 100
  const contribution = Math.round(price * percentage) / 100

  return (
    <section className="salary-page">
      <h2>{tr('Estimation du salaire net')}</h2>
      <p className="note">{tr('Base : 2 100 € nets par mois pour 40 h par semaine, soit 173,34 h décimales par mois.')}</p>
      <div className="card">
        <div className="form">
          <div className="row">
            <label>
              {tr('Mois')}
              <input type="month" value={month} onChange={(e) => {
                if (e.target.value) {
                  setMonth(e.target.value)
                  setIncludeNavigoOverride(null)
                }
              }} />
            </label>
            <label>
              {tr('Personne')}
              <select value={person?.id ?? ''} onChange={(e) => {
                setPersonId(e.target.value)
                setIncludeNavigoOverride(null)
              }}>
                <option value="">{tr('Sélectionnez une personne')}</option>
                {people.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
          </div>
          {sheet && (
            <>
              {to >= today() && (
                <p className="warn">{tr("Mois en cours ou à venir : le résultat est provisoire et inclut les jours encore planifiés.")}</p>
              )}
              <div className="kpis">
                <div className="kpi"><span>{tr('Contrat du mois')}</span><strong>{formatMonthlyHours(sheet.contractMinutes)}</strong></div>
                <div className="kpi"><span>{tr('Heures réalisées')}</span><strong>{fmtMin(sheet.totals.worked)}</strong></div>
                <div className="kpi"><span>{tr('Fériés et congés payés')}</span><strong>{fmtMin(sheet.totals.festivo + sheet.totals.vacation)}</strong></div>
                {sheet.totals.child > 0 && (
                  <div className="kpi"><span>{tr('Enfant malade avec justificatif')}</span><strong>{fmtMin(sheet.totals.child)}</strong></div>
                )}
                <div className="kpi"><span>{tr('Congés sans solde')}</span><strong>{fmtMin(sheet.totals.unpaid)}</strong></div>
                <div className={`kpi ${sheet.diff > 0 ? 'pos' : sheet.diff < 0 ? 'neg' : ''}`}>
                  <span>{tr('Écart au contrat')}</span><strong>{formatMonthlyHours(sheet.diff, true)}</strong>
                </div>
              </div>
              <small>{tr("Écart = heures réalisées + fériés + congés payés − contrat mensuel. Pour un mois incomplet, le contrat est calculé au prorata des jours ouvrés. Les incidents enregistrés sont inclus.")}</small>
              {eligible ? (
                <>
                  <div className="kpis" aria-live="polite">
                    <div className="kpi"><span>{tr('Taux horaire net indicatif')}</span><strong>{formatMoney(rate)}</strong></div>
                    <div className={`kpi ${variation > 0 ? 'pos' : variation < 0 ? 'neg' : ''}`}>
                      <span>{tr('Variation estimée')}</span><strong>{formatMoney(variation)}</strong>
                    </div>
                    {2100 + variation >= 0
                      ? <div className="kpi"><span>{tr('Salaire net estimé')}</span><strong>{formatMoney(2100 + variation)}</strong></div>
                      : <p className="warn">{tr("L'écart produit un résultat négatif : aucun salaire n'est estimé. Vérifiez le planning et consultez la comptable.")}</p>}
                  </div>
                  {2100 + variation >= 0 && (
                    <>
                      <label className="check">
                        <input type="checkbox" checked={includeNavigo} onChange={(e) => setIncludeNavigoOverride(e.target.checked)} />
                        {tr('Ajouter le remboursement du Pass Navigo')}
                      </label>
                      <small>{tr("La sélection initiale dépend de la fiche dans Équipe. Ce choix concerne seulement cette estimation et peut être modifié.")}</small>
                      {includeNavigo && (
                        <>
                          <div className="row">
                            <label>
                              {tr('Prix mensuel du Pass Navigo (€)')}
                              <input type="number" min="0" step="0.01" inputMode="decimal" value={navigoPrice} onChange={(e) => setNavigoPrice(e.target.value)} />
                            </label>
                            <label>
                              {tr('Part remboursée par la société (%)')}
                              <input type="number" min="0" max="100" step="0.01" inputMode="decimal" value={navigoPercentage} onChange={(e) => setNavigoPercentage(e.target.value)} />
                            </label>
                          </div>
                          {validNavigo ? (
                            <div className="kpis" aria-live="polite">
                              <div className="kpi"><span>{tr('Remboursement Navigo estimé')}</span><strong>{formatMoney(contribution)}</strong></div>
                              <div className="kpi"><span>{tr('Total estimé avec Navigo')}</span><strong>{formatMoney(2100 + variation + contribution)}</strong></div>
                            </div>
                          ) : <p className="error">{tr('Indiquez un prix positif ou nul et un pourcentage entre 0 et 100.')}</p>}
                          <small>{tr("Le remboursement est ajouté séparément au salaire estimé. Vérifiez le montant et l'éligibilité pour ce mois avec la comptable.")}</small>
                        </>
                      )}
                    </>
                  )}
                </>
              ) : (
                <p className="warn">{tr("Cette base salariale est réservée à un contrat de 40 h couvrant tout le mois. Aucun salaire n'est estimé pour cette sélection.")}</p>
              )}
            </>
          )}
        </div>
      </div>
      <p className="warn">{tr("Estimation proportionnelle uniquement, sans majoration des heures supplémentaires ni cotisations, primes ou règles d'absence. Le salaire réel dépend du contrat et de la paie ; vérifiez avec la comptable.")}</p>
      <p className="note">{tr("Le résultat repose sur les plannings et incidents enregistrés, pas sur un pointage réel. Vérifiez les horaires, pauses et incidents avant de l'utiliser.")}</p>
    </section>
  )
}
