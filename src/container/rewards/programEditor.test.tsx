import {
 fireEvent, render, screen 
} from '@testing-library/react'
import type { ReactNode } from 'react'

import { CampaignOperations } from './CampaignOperations'
import { ProgramEditor } from './ProgramEditor'
import {
 codeFrom, displayValue, formToRule, type ProgramDefinition,programIssues, removeAchievement, ruleToForm, storedValue, syncUnlocks 
} from './programEditorModel'

const mockDraft = jest.fn()
const mockPreview = jest.fn()
const mockPublish = jest.fn()
const mockOps = jest.fn()
const mockCampaignActions = { activate: jest.fn(), pause: jest.fn(), end: jest.fn(), createBudget: jest.fn(), closeBudget: jest.fn(), createCampaign: jest.fn(), createExternalItem: jest.fn(), retryDelivery: jest.fn() }

jest.mock('npm-pkg-hook', () => ({
  // Formateador real de fechas (es-CO, DD/MM/YYYY, Bogotá) en lugar de un doble.
  getDateFormatter: () => jest.requireActual<{ getDateFormatter: () => unknown }>('pkg-components/hooks/useDateFormatter').getDateFormatter(),
  useRewardsProgramDraft: () => mockDraft(),
  useRewardsProgramActions: () => ({ preview: mockPreview, publish: mockPublish }),
  useRewardsCampaignOperations: () => mockOps(),
  useRewardsCampaignActions: () => mockCampaignActions
}))
jest.mock('pkg-components', () => ({
  useDateFormatter: () => jest.requireActual<{ getDateFormatter: () => unknown }>('pkg-components/hooks/useDateFormatter').getDateFormatter(),
  isFeatureUsable: (state: string) => ['UNLOCKED', 'NOT_GATED', 'PROVISIONAL', 'GRACE_PERIOD'].includes(state),
  FeatureEligibilityNotice: ({ feature }: { feature: { state: string } }) => feature.state === 'GRACE_PERIOD' ? <p role='status'>período de gracia</p> : null,
  AchievementBadge: ({ name }: { name: string }) => <span>{`medalla ${name}`}</span>,
  RewardsPanel: ({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) => <section aria-label={title}>{action}{children}</section>,
  RewardsActivity: ({ items }: { items: Array<{ id: string; label: string; status?: { label: string }; action?: ReactNode }> }) => (
    <ul>{items.map(i => <li key={i.id}>{i.label} {i.status?.label}{i.action}</li>)}</ul>
  ),
  numberFormat: (v: number) => String(v)
}))

const program = (): ProgramDefinition => ({
  code: 'official', name: 'Oficial', currency: 'COP',
  levels: [
    { code: 'starter', name: 'Inicial', description: '', minXp: '0', color: '#000000', icon: 'medal', rarity: 'common', requires: [] },
    { code: 'bronze', name: 'Bronce', description: '', minXp: '500', color: '#aa6600', icon: 'medal', rarity: 'rare', requires: ['first_sale'] }
  ],
  achievements: [{
    code: 'first_sale', name: 'Primera venta', description: 'Haz tu primera venta', category: 'sales', icon: 'cart', color: '#2563eb', shape: 'circle', rarity: 'common',
    xp: 100, status: 'ACTIVE', frequency: 'ONCE', validation: 'IMMEDIATE', onEligibilityLoss: 'KEEP', unlocks: ['whatsapp'],
    rule: { metric: 'sales.completed.count', op: 'gte', value: '1', unit: 'count', window: { kind: 'lifetime' } }
  }],
  features: [{
    key: 'whatsapp', name: 'WhatsApp', description: '', icon: 'whatsapp', lockedTitle: 'Bloqueado', lockedDescription: 'Haz una venta', actionLabel: 'Vender', actionHref: '/sales',
    unlockedBy: 'first_sale', duration: 'PERMANENT', revocation: 'FRAUD_ONLY'
  }]
})
const metricCatalog = [{ key: 'sales.completed.count', unit: 'count', label: 'Ventas completadas' }, { key: 'sales.completed.amount', unit: 'COP_minor', label: 'Monto vendido' }]
const run = jest.fn(async (_l: string, op: () => Promise<string>) => { await op(); return true })
const withRequestKey = jest.fn(async (_s: string, op: (k: string) => Promise<void>) => op('key-1'))

beforeEach(() => {
  jest.clearAllMocks()
  mockDraft.mockReturnValue({ loading: false, error: undefined, refetch: jest.fn().mockResolvedValue({}), data: { rewardsProgramDraft: { version: 3, source: 'DB', publishedAt: '', metrics: [], metricCatalog, definitionJson: JSON.stringify(program()) } } })
})

describe('programEditorModel', () => {
  it('round-trips simple and grouped rules and keeps advanced ones intact', () => {
    const c = program().achievements[0].rule
    expect(formToRule(ruleToForm(c))).toEqual(c)
    const group = { any: [c, c] }
    expect(ruleToForm(group)).toEqual({ mode: 'any', conditions: [c, c] })
    const nested = { all: [c, { any: [c] }] }
    expect(ruleToForm(nested)).toEqual({ mode: 'advanced', rule: nested })
    expect(formToRule(ruleToForm(nested))).toBe(nested)
  })
  it('edits money in pesos and stores minor units without float errors', () => {
    expect(storedValue('1500000', 'COP_minor')).toBe('150000000')
    expect(storedValue('1.5', 'COP_minor')).toBeNull()
    expect(storedValue('-1', 'count')).toBeNull()
    expect(displayValue({ metric: 'm', op: 'gte', value: '150000000', unit: 'COP_minor', window: { kind: 'lifetime' } })).toBe('1500000')
  })
  it('generates unique codes and keeps references consistent on removal', () => {
    expect(codeFrom('Nueva medalla', ['nueva_medalla'])).toBe('nueva_medalla_2')
    expect(codeFrom('Ñandú 1', [])).toBe('nandu_1')
    const next = removeAchievement(program(), 'first_sale')
    expect(next.levels[1].requires).toEqual([])
    expect(next.features[0].unlockedBy).toBe('')
    expect(programIssues(next)).toContain('WhatsApp necesita una medalla activa que la desbloquee.')
  })
  it('derives unlocks from features and flags invalid levels', () => {
    const p = program()
    p.achievements[0].unlocks = []
    expect(syncUnlocks(p).achievements[0].unlocks).toEqual(['whatsapp'])
    p.levels[0].minXp = '10'
    expect(programIssues(p)).toContain('El primer nivel debe empezar en 0 XP.')
    p.levels[1].minXp = '10'
    expect(programIssues(p)).toContain('Dos niveles comparten el umbral de 10 XP.')
  })
})

describe('ProgramEditor', () => {
  it('requires a preview before publishing and publishes with the expected version', async () => {
    mockPreview.mockResolvedValue({ currentLevel: 'starter', projectedLevel: 'starter', xp: '0', newAchievements: [], removedAchievements: [] })
    mockPublish.mockResolvedValue(4)
    render(<ProgramEditor storeId='s1' busy={null} run={run} withRequestKey={withRequestKey} />)
    const publish = screen.getByRole('button', { name: 'Publicar versión 4' })
    expect(publish).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Ver impacto' })).toBeDisabled()
    fireEvent.change(screen.getByDisplayValue('Bronce'), { target: { value: 'Bronce plus' } })
    fireEvent.click(screen.getByRole('button', { name: 'Ver impacto' }))
    expect(await screen.findByText(/Impacto en este comercio/)).toBeInTheDocument()
    const json = mockPreview.mock.calls[0][0] as string
    expect(JSON.parse(json).levels[1].name).toBe('Bronce plus')
    fireEvent.click(screen.getByRole('button', { name: 'Publicar versión 4' }))
    await screen.findByRole('button', { name: 'Publicar versión 4' })
    expect(mockPublish).toHaveBeenCalledWith({ definitionJson: json, expectedVersion: 3, idempotencyKey: 'key-1' })
  })
  it('builds a rule from selects and blocks preview while issues exist', () => {
    render(<ProgramEditor storeId='s1' busy={null} run={run} withRequestKey={withRequestKey} />)
    fireEvent.change(screen.getByLabelText('Métrica'), { target: { value: 'sales.completed.amount' } })
    expect(screen.getByLabelText('Valor (pesos)')).toHaveValue('1')
    fireEvent.change(screen.getByLabelText('Estado'), { target: { value: 'DRAFT' } })
    expect(screen.getByRole('alert')).toHaveTextContent('WhatsApp necesita una medalla activa')
    expect(screen.getByRole('button', { name: 'Ver impacto' })).toBeDisabled()
    expect(screen.queryByRole('textbox', { name: /json/i })).toBeNull()
  })
})

describe('CampaignOperations', () => {
  const ops = (campaigns: unknown[]) => mockOps.mockReturnValue({
    loading: false, error: undefined, refetch: jest.fn().mockResolvedValue({}),
    data: { rewardsCampaignOperations: { deliveryProvider: null, grants: [], deliveries: [], campaigns, budgets: [{ id: 'b1', name: 'Q4', capCoins: 1000, period: 'TOTAL', status: 'ACTIVE', periodKey: 'TOTAL', usedCoins: 0, reservedCoins: 0, createdBy: 'a', createdAt: '2026-12-01T00:00:00Z', closedAt: null }] } }
  })
  const campaign = (createdBy: string) => ({ id: 'c1', name: 'Bono primera venta', triggerKind: 'ACHIEVEMENT_EARNED', triggerRef: 'first_sale', coins: 50, budgetId: 'b1', startsAt: '2026-12-01T05:00:00Z', endsAt: null, status: 'DRAFT', createdBy, createdAt: '', activatedBy: null, activatedAt: null, endedAt: null })
  const props = { storeId: 's1', busy: null, run, withRequestKey, challenges: [], refreshWallet: jest.fn().mockResolvedValue({}) }

  it('hides self-approval and lets another operator activate', () => {
    ops([campaign('me')])
    const { unmount } = render(<CampaignOperations {...props} actorId='me' />)
    expect(screen.queryByRole('button', { name: 'Aprobar y activar' })).toBeNull()
    expect(screen.getByText('Otro operador debe aprobarla')).toBeInTheDocument()
    unmount()
    ops([campaign('other')])
    render(<CampaignOperations {...props} actorId='me' />)
    fireEvent.click(screen.getByRole('button', { name: 'Aprobar y activar' }))
    expect(mockCampaignActions.activate).toHaveBeenCalledWith('c1')
  })
  it('creates a campaign from selects with Bogotá day boundaries', async () => {
    ops([])
    mockCampaignActions.createCampaign.mockResolvedValue({})
    render(<CampaignOperations {...props} actorId='me' />)
    fireEvent.change(screen.getAllByLabelText('Nombre')[1], { target: { value: 'Bono' } })
    fireEvent.change(screen.getByLabelText('Medalla'), { target: { value: 'first_sale' } })
    fireEvent.change(screen.getByLabelText('Monedas por hecho'), { target: { value: '50' } })
    fireEvent.change(screen.getByLabelText('Presupuesto'), { target: { value: 'b1' } })
    fireEvent.change(screen.getByLabelText('Inicio'), { target: { value: '2026-12-10' } })
    fireEvent.click(screen.getByRole('button', { name: 'Crear campaña' }))
    await screen.findByRole('button', { name: 'Crear campaña' })
    expect(mockCampaignActions.createCampaign).toHaveBeenCalledWith('key-1', {
      name: 'Bono', triggerKind: 'ACHIEVEMENT_EARNED', triggerRef: 'first_sale', coins: 50, budgetId: 'b1', startsAt: '2026-12-10T05:00:00.000Z', endsAt: null
    })
  })
})
