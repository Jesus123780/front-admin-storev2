'use client'
import {
 ConfigurationScope, useAccountingAccounts,useGetConfigurations, useUpsertConfiguration 
} from 'npm-pkg-hook'
import {
 Button, StatusTag, Text 
} from 'pkg-components'
import {
 type FormEvent, useEffect, useState 
} from 'react'

import { useAccess } from '../../../context/AccessContext'
import styles from '../../purchases/styles.module.css'

const NATURES = [
  { nature: 'RAW_MATERIAL', label: 'Materias primas', suggestion: 'Referencia sugerida: 1405' },
  { nature: 'MERCHANDISE', label: 'Mercancía para reventa', suggestion: 'Referencia sugerida: 1435' },
  { nature: 'MATERIAL', label: 'Materiales', suggestion: 'Seleccionar según política aprobada' },
  { nature: 'SUPPLY', label: 'Suministros', suggestion: 'Seleccionar según política aprobada' },
  { nature: 'FINISHED_GOOD', label: 'Productos terminados', suggestion: 'Seleccionar según política aprobada' }
]
type Rule = { kind: string, direction: string, responsibility: string, establishmentId: string, municipalityCode: string, activityCode: string, rate: string, validFrom: string, validTo: string, source: string }
const empty = () => ({ version: 1, status: 'DRAFT', accountingGroup: null as string | null, businessType: null as string | null, evidence: '', inventoryAccounts: NATURES.map(item => ({ nature: item.nature, accountId: null as string | null })), withholdingRules: [] as Rule[] })

/** Propuesta aislada del plan vigente. Guardarla no aprueba reglas fiscales ni genera asientos. */
export const FinancialPolicyTab = () => {
  const { isOwner } = useAccess()
  const list = useGetConfigurations({ scope: ConfigurationScope.STORE, componentName: 'FinancialPolicies', skip: !isOwner, fetchPolicy: 'cache-and-network' })
  const { upsertConfiguration, loading: saving } = useUpsertConfiguration()
  const accounts = useAccountingAccounts()
  const [draft, setDraft] = useState(empty)
  const [dirty, setDirty] = useState(false)
  const [message, setMessage] = useState('')
  const source = JSON.stringify(list.configurations.find((item: { key: string }) => item.key === 'proposal')?.value ?? null)
  useEffect(() => {
    if (!dirty && source !== 'null') {setDraft(JSON.parse(source))}
  }, [source, dirty])
  const change = (patch: Partial<ReturnType<typeof empty>>) => { setDirty(true); setMessage(''); setDraft(current => ({ ...current, ...patch })) }
  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (saving || !isOwner) {return}
    try {
      const result = await upsertConfiguration({ scope: ConfigurationScope.STORE, componentName: 'FinancialPolicies', key: 'proposal', value: { ...draft, version: 1, status: 'DRAFT' }, description: 'Propuesta financiera del comercio; requiere aprobación antes de su aplicación' })
      setMessage(result.success ? 'Propuesta guardada. Sigue pendiente de validación y aprobación.' : result.message ?? 'No se pudo guardar')
      if (result.success) {await list.refetch(); setDirty(false)}
    } catch (error) {setMessage(error instanceof Error ? error.message : 'No se pudo guardar')}
  }
  if (!isOwner) {return <p>Solo el propietario puede preparar la configuración financiera del comercio.</p>}
  return <form onSubmit={save} className={styles.history}>
    <div className={styles.header}><Text as='h2' weight='bold'>Política financiera del comercio</Text><StatusTag size='sm' label='Propuesta pendiente de aprobación' tone='pending' /></div>
    <Text color='gray-dark'>El grupo depende de los requisitos del comercio. Las sugerencias de cuentas no son políticas aprobadas. Cada producto debe clasificarse según su naturaleza y finalidad.</Text>
    {list.error && <p role='alert'>No pudimos cargar la propuesta. Reintenta antes de editar.</p>}
    <fieldset disabled={saving || list.loading || Boolean(list.error)} className={styles.history}>
      <div className={styles.grid}>
        <label className={styles.field}>Grupo contable<select value={draft.accountingGroup ?? ''} onChange={event => change({ accountingGroup: event.target.value || null })}><option value=''>Pendiente de clasificación</option><option value='1'>Grupo 1</option><option value='2'>Grupo 2</option><option value='3'>Grupo 3</option></select></label>
        <label className={styles.field}>Tipo de comercio<select value={draft.businessType ?? ''} onChange={event => change({ businessType: event.target.value || null })}><option value=''>Pendiente</option>{[['RESTAURANT','Restaurante'],['STORE','Tienda'],['SUPERMARKET','Supermercado'],['SALON','Peluquería'],['MIXED','Comercio mixto']].map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      </div>
      <label className={styles.field}>Soporte del grupo y de la propuesta<textarea rows={3} maxLength={2000} value={draft.evidence} onChange={event => change({ evidence: event.target.value })} placeholder='Referencia al RUT, marco normativo, concepto y responsable de la revisión' /></label>
      <Text as='h3' weight='bold'>Cuentas de inventario por naturaleza</Text>
      <div className={styles.grid}>{NATURES.map(item => <label className={styles.field} key={item.nature}><span>{item.label}</span><small>{item.suggestion}</small><select value={draft.inventoryAccounts.find(row => row.nature === item.nature)?.accountId ?? ''} onChange={event => change({ inventoryAccounts: NATURES.map(nature => ({ nature: nature.nature, accountId: nature.nature === item.nature ? event.target.value || null : draft.inventoryAccounts.find(row => row.nature === nature.nature)?.accountId ?? null })) })}><option value=''>Pendiente de configurar</option>{accounts.data?.accountingAccounts?.filter(account => account.active && account.type === 'ASSET').map(account => <option key={account.id} value={account.id}>{account.code} · {account.name}</option>)}</select></label>)}</div>
      <Text as='h3' weight='bold'>Responsabilidades de retención e ICA</Text>
      {draft.withholdingRules.map((rule, index) => <fieldset className={styles.history} key={index}>
        <legend>Regla {index + 1}</legend>
        <div className={styles.grid}>
          <label className={styles.field}>Impuesto<select value={rule.kind} onChange={event => change({ withholdingRules: draft.withholdingRules.map((row, i) => i === index ? { ...row, kind: event.target.value } : row) })}>{[['INCOME','Retención en la fuente'],['VAT','ReteIVA'],['ICA','ReteICA']].map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label className={styles.field}>Dirección<select value={rule.direction} onChange={event => change({ withholdingRules: draft.withholdingRules.map((row, i) => i === index ? { ...row, direction: event.target.value } : row) })}><option value='APPLIED'>Practicada</option><option value='RECEIVED'>Recibida</option></select></label>
          <label className={styles.field}>Responsabilidad<select value={rule.responsibility} onChange={event => change({ withholdingRules: draft.withholdingRules.map((row, i) => i === index ? { ...row, responsibility: event.target.value } : row) })}><option value='PENDING'>Pendiente según RUT/norma</option><option value='AGENT'>Agente / aplicable</option><option value='NOT_AGENT'>No agente / no aplicable</option></select></label>
          {([['establishmentId','Establecimiento'],['municipalityCode','Municipio (DIVIPOLA)'],['activityCode','Actividad CIIU'],['rate','Tarifa porcentual sin valores predeterminados'],['validFrom','Vigente desde'],['validTo','Vigente hasta'],['source','Soporte normativo / RUT']] as Array<[keyof Rule,string]>).map(([key,label]) => <label className={styles.field} key={key}>{label}<input type={key.startsWith('valid') ? 'date' : 'text'} value={rule[key]} maxLength={500} onChange={event => change({ withholdingRules: draft.withholdingRules.map((row, i) => i === index ? { ...row, [key]: event.target.value } : row) })} /></label>)}
        </div><Button type='button' onClick={() => change({ withholdingRules: draft.withholdingRules.filter((_,i) => i !== index) })}>Quitar regla</Button>
      </fieldset>)}
      <Button type='button' disabled={draft.withholdingRules.length >= 40} onClick={() => change({ withholdingRules: [...draft.withholdingRules, { kind: 'INCOME', direction: 'APPLIED', responsibility: 'PENDING', establishmentId: '', municipalityCode: '', activityCode: '', rate: '', validFrom: '', validTo: '', source: '' }] })}>Agregar responsabilidad</Button>
      <Button primary type='submit' disabled={!dirty || saving}>Guardar propuesta</Button>
    </fieldset>
    <Text size='sm' color='gray-dark'>Estas propuestas aún no activan retenciones, cambian cuentas vigentes ni modifican asientos históricos. Su aplicación requiere una política aprobada y la integración contable correspondiente.</Text>
    {message && <p role='status'>{message}</p>}
  </form>
}
