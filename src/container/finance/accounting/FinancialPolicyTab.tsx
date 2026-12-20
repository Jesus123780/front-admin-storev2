'use client'
import {
  ConfigurationScope, useAccountingAccounts, useGetConfigurations, useUpsertConfiguration
} from 'npm-pkg-hook'
import {
  AlertInfo, Button, InputDate, InputHooks, NewSelect, StatusTag, Text
} from 'pkg-components'
import {
  type FormEvent, useEffect, useState
} from 'react'

import { useAccess } from '../../../context/AccessContext'
import { calendarDay } from './format'
import styles from './styles.module.css'

type Option = { value: string, label: string }

const NATURES = [
  { nature: 'RAW_MATERIAL', label: 'Materias primas', suggestion: 'Referencia sugerida: 1405' },
  { nature: 'MERCHANDISE', label: 'Mercancía para reventa', suggestion: 'Referencia sugerida: 1435' },
  { nature: 'MATERIAL', label: 'Materiales', suggestion: 'Según la política aprobada' },
  { nature: 'SUPPLY', label: 'Suministros', suggestion: 'Según la política aprobada' },
  { nature: 'FINISHED_GOOD', label: 'Productos terminados', suggestion: 'Según la política aprobada' }
]
const GROUPS: Option[] = [{ value: '1', label: 'Grupo 1' }, { value: '2', label: 'Grupo 2' }, { value: '3', label: 'Grupo 3' }]
const BUSINESS_TYPES: Option[] = [
  { value: 'RESTAURANT', label: 'Restaurante' }, { value: 'STORE', label: 'Tienda' }, { value: 'SUPERMARKET', label: 'Supermercado' },
  { value: 'SALON', label: 'Peluquería' }, { value: 'MIXED', label: 'Comercio mixto' }
]
const KINDS: Option[] = [{ value: 'INCOME', label: 'Retención en la fuente' }, { value: 'VAT', label: 'ReteIVA' }, { value: 'ICA', label: 'ReteICA' }]
const DIRECTIONS: Option[] = [{ value: 'APPLIED', label: 'Practicada' }, { value: 'RECEIVED', label: 'Recibida' }]
const RESPONSIBILITIES: Option[] = [
  { value: 'PENDING', label: 'Pendiente según RUT o norma' }, { value: 'AGENT', label: 'Agente / aplicable' }, { value: 'NOT_AGENT', label: 'No agente / no aplicable' }
]
const TEXT_FIELDS: Array<[keyof Pick<Rule, 'establishmentId' | 'municipalityCode' | 'activityCode' | 'rate' | 'source'>, string]> = [
  ['establishmentId', 'Establecimiento'], ['municipalityCode', 'Municipio (DIVIPOLA)'], ['activityCode', 'Actividad CIIU'],
  ['rate', 'Tarifa (%) sin valores predeterminados'], ['source', 'Soporte normativo o RUT']
]

type Rule = { kind: string, direction: string, responsibility: string, establishmentId: string, municipalityCode: string, activityCode: string, rate: string, validFrom: string, validTo: string, source: string }
const empty = () => ({ version: 1, status: 'DRAFT', accountingGroup: null as string | null, businessType: null as string | null, evidence: '', inventoryAccounts: NATURES.map(item => ({ nature: item.nature, accountId: null as string | null })), withholdingRules: [] as Rule[] })
const optionLabel = (option: Option) => option.label
const optionValue = (option: Option) => option.value

/** Propuesta aislada del plan vigente. Guardarla no aprueba reglas fiscales ni genera asientos. */
export const FinancialPolicyTab = () => {
  const { isOwner } = useAccess()
  const list = useGetConfigurations({ scope: ConfigurationScope.STORE, componentName: 'FinancialPolicies', skip: !isOwner, fetchPolicy: 'cache-and-network' })
  const { upsertConfiguration, loading: saving } = useUpsertConfiguration()
  const accounts = useAccountingAccounts()
  const [draft, setDraft] = useState(empty)
  const [dirty, setDirty] = useState(false)
  const [message, setMessage] = useState<{ text: string, ok: boolean } | null>(null)
  const source = JSON.stringify(list.configurations.find((item: { key: string }) => item.key === 'proposal')?.value ?? null)
  useEffect(() => {
    if (!dirty && source !== 'null') {setDraft(JSON.parse(source))}
  }, [source, dirty])
  const change = (patch: Partial<ReturnType<typeof empty>>) => { setDirty(true); setMessage(null); setDraft(current => ({ ...current, ...patch })) }
  const changeRule = (index: number, patch: Partial<Rule>) => change({ withholdingRules: draft.withholdingRules.map((row, i) => i === index ? { ...row, ...patch } : row) })
  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (saving || !isOwner) {return}
    try {
      const result = await upsertConfiguration({ scope: ConfigurationScope.STORE, componentName: 'FinancialPolicies', key: 'proposal', value: { ...draft, version: 1, status: 'DRAFT' }, description: 'Propuesta financiera del comercio; requiere aprobación antes de su aplicación' })
      setMessage(result.success
        ? { text: 'Propuesta guardada. Sigue pendiente de validación y aprobación.', ok: true }
        : { text: result.message ?? 'No se pudo guardar', ok: false })
      if (result.success) {await list.refetch(); setDirty(false)}
    } catch (error) {setMessage({ text: error instanceof Error ? error.message : 'No se pudo guardar', ok: false })}
  }

  if (!isOwner) {
    return <AlertInfo message='Solo el propietario puede preparar la configuración financiera del comercio.' role='status' type='info' />
  }

  const assetAccounts: Option[] = (accounts.data?.accountingAccounts ?? [])
    .filter(account => account.active && account.type === 'ASSET')
    .map(account => ({ value: account.id, label: `${account.code} · ${account.name}` }))
  const locked = saving || list.loading || Boolean(list.error)

  return (
    <form className={styles.policy} onSubmit={save}>
      <header className={styles.panelHead}>
        <div>
          <Text as='h2' size='lg' weight='bold'>Política financiera del comercio</Text>
          <Text as='p' color='gray-dark' size='sm'>
            Borrador para que el contador defina cómo se clasificará la contabilidad del comercio. Guardarlo no cambia cuentas, asientos ni impuestos.
          </Text>
        </div>
        <StatusTag label='Propuesta pendiente de aprobación' size='md' tone='pending' />
      </header>

      {list.error && <AlertInfo message='No pudimos cargar la propuesta guardada. Reintenta antes de editar para no sobrescribirla.' role='alert' type='error' />}

      <fieldset className={styles.policySection} disabled={locked}>
        <legend className={styles.policyLegend}>
          <Text as='span' size='md' weight='bold'>1. Clasificación del comercio</Text>
          <Text as='span' color='gray-dark' size='sm'>El grupo (1, 2 o 3) depende de los requisitos del comercio; las sugerencias no son políticas aprobadas.</Text>
        </legend>
        <div className={styles.policyGrid}>
          <NewSelect<Option>
            autoSelectDefault={false} clearable getOptionLabel={optionLabel} getOptionValue={optionValue} name='policy-group'
            onValueChange={value => change({ accountingGroup: value ? String(value) : null })} options={GROUPS}
            placeholder='Pendiente de clasificación' title='Grupo contable' value={draft.accountingGroup ?? ''}
          />
          <NewSelect<Option>
            autoSelectDefault={false} clearable getOptionLabel={optionLabel} getOptionValue={optionValue} name='policy-business'
            onValueChange={value => change({ businessType: value ? String(value) : null })} options={BUSINESS_TYPES}
            placeholder='Pendiente' title='Tipo de comercio' value={draft.businessType ?? ''}
          />
        </div>
        <InputHooks
          as='textarea' marginBottom='0' maxLength={2000} name='policy-evidence' onChange={event => change({ evidence: event.target.value })}
          rows={3} title='Soporte del grupo y de la propuesta' value={draft.evidence}
        />
        <Text as='span' color='gray-dark' size='xs'>Incluye la referencia al RUT, el marco normativo, el concepto y quién revisó la propuesta.</Text>
      </fieldset>

      <fieldset className={styles.policySection} disabled={locked}>
        <legend className={styles.policyLegend}>
          <Text as='span' size='md' weight='bold'>2. Cuentas de inventario por naturaleza</Text>
          <Text as='span' color='gray-dark' size='sm'>Cada producto debe clasificarse según su naturaleza y finalidad. Solo se ofrecen cuentas de activo activas.</Text>
        </legend>
        <div className={styles.policyNatures}>
          {NATURES.map(item => (
            <div className={styles.policyNature} key={item.nature}>
              <NewSelect<Option>
                autoSelectDefault={false} clearable getOptionLabel={optionLabel} getOptionValue={optionValue} name={`policy-nature-${item.nature}`}
                onValueChange={value => change({
                  inventoryAccounts: NATURES.map(nature => ({
                    nature: nature.nature,
                    accountId: nature.nature === item.nature ? (value ? String(value) : null) : draft.inventoryAccounts.find(row => row.nature === nature.nature)?.accountId ?? null
                  }))
                })}
                options={assetAccounts} placeholder='Pendiente de configurar' title={item.label}
                value={draft.inventoryAccounts.find(row => row.nature === item.nature)?.accountId ?? ''}
              />
              <Text as='span' color='gray-dark' size='xs'>{item.suggestion}</Text>
            </div>
          ))}
        </div>
      </fieldset>

      <fieldset className={styles.policySection} disabled={locked}>
        <legend className={styles.policyLegend}>
          <Text as='span' size='md' weight='bold'>3. Responsabilidades de retención e ICA</Text>
          <Text as='span' color='gray-dark' size='sm'>Registra solo lo que conste en el RUT o en la norma; las tarifas no tienen valores predeterminados.</Text>
        </legend>
        {draft.withholdingRules.length === 0 && (
          <Text as='p' color='gray-dark' size='sm'>Aún no hay responsabilidades registradas.</Text>
        )}
        {draft.withholdingRules.map((rule, index) => (
          <section aria-label={`Regla ${index + 1}`} className={styles.policyRule} key={index}>
            <header className={styles.policyRuleHead}>
              <Text as='h4' size='md' weight='bold'>Regla {index + 1}</Text>
              <Button onClick={() => change({ withholdingRules: draft.withholdingRules.filter((_, i) => i !== index) })} type='button'>Quitar regla</Button>
            </header>
            <div className={styles.policyGrid}>
              <NewSelect<Option> autoSelectDefault={false} getOptionLabel={optionLabel} getOptionValue={optionValue} name={`rule-${index}-kind`} onValueChange={value => changeRule(index, { kind: String(value) })} options={KINDS} title='Impuesto' value={rule.kind} />
              <NewSelect<Option> autoSelectDefault={false} getOptionLabel={optionLabel} getOptionValue={optionValue} name={`rule-${index}-direction`} onValueChange={value => changeRule(index, { direction: String(value) })} options={DIRECTIONS} title='Dirección' value={rule.direction} />
              <NewSelect<Option> autoSelectDefault={false} getOptionLabel={optionLabel} getOptionValue={optionValue} name={`rule-${index}-responsibility`} onValueChange={value => changeRule(index, { responsibility: String(value) })} options={RESPONSIBILITIES} title='Responsabilidad' value={rule.responsibility} />
              {TEXT_FIELDS.map(([key, label]) => (
                <InputHooks key={key} marginBottom='0' maxLength={500} name={`rule-${index}-${key}`} onChange={event => changeRule(index, { [key]: event.target.value })} title={label} value={rule[key]} />
              ))}
              {(['validFrom', 'validTo'] as const).map(key => (
                <InputDate
                  date={calendarDay(rule[key]) ?? undefined}
                  floating
                  key={key}
                  label={key === 'validFrom' ? 'Vigente desde' : 'Vigente hasta'}
                  onChange={(value: Date) => changeRule(index, { [key]: value.toLocaleDateString('sv-SE') })}
                  onCleanValue={() => changeRule(index, { [key]: '' })}
                  placeholder='Sin fecha'
                  showClearButton={Boolean(rule[key])}
                  style={{ width: '100%', height: 56 }}
                />
              ))}
            </div>
          </section>
        ))}
        <div>
          <Button
            disabled={draft.withholdingRules.length >= 40}
            onClick={() => change({ withholdingRules: [...draft.withholdingRules, { kind: 'INCOME', direction: 'APPLIED', responsibility: 'PENDING', establishmentId: '', municipalityCode: '', activityCode: '', rate: '', validFrom: '', validTo: '', source: '' }] })}
            type='button'
          >
            + Agregar responsabilidad
          </Button>
        </div>
      </fieldset>

      {message && <AlertInfo message={message.text} role={message.ok ? 'status' : 'alert'} type={message.ok ? 'info' : 'error'} />}

      <footer className={styles.policyFooter}>
        <Text as='p' color='gray-dark' size='sm'>
          Estas propuestas aún no activan retenciones, no cambian cuentas vigentes ni modifican asientos históricos. Aplicarlas requiere una política aprobada y la integración contable correspondiente.
        </Text>
        <Button disabled={!dirty || saving} loading={saving} primary type='submit'>Guardar propuesta</Button>
      </footer>
    </form>
  )
}
