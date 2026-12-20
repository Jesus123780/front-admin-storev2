import {
 act, fireEvent, render, screen 
} from '@testing-library/react'
import type { ReactNode } from 'react'

import { FeatureGate, useFeatureAvailability } from './FeatureGate'
import { formatAchievementProgress, ProgressionDashboard } from './ProgressionDashboard'
import { RewardsCelebrationHost } from './RewardsCelebrationHost'

const mockProfile = jest.fn()
const mockFeatureAccess = jest.fn()
const mockAcknowledge = jest.fn()
const mockRefresh = jest.fn()
const mockAccess = jest.fn()

jest.mock('npm-pkg-hook', () => ({
  // Formateador real de fechas (es-CO, DD/MM/YYYY, Bogotá) en lugar de un doble.
  getDateFormatter: () => jest.requireActual<{ getDateFormatter: () => unknown }>('pkg-components/hooks/useDateFormatter').getDateFormatter(),
  useMerchantRewardsProfile: (...args: unknown[]) => mockProfile(...args),
  useRewardFeatureAccess: (...args: unknown[]) => mockFeatureAccess(...args),
  useRewardsProgramActions: () => ({ acknowledge: mockAcknowledge, refresh: mockRefresh })
}))
jest.mock('@/context/AccessContext', () => ({ useAccess: () => mockAccess() }))
jest.mock('next/link', () => ({ __esModule: true, default: ({ href, children, onClick }: { href: string; children: ReactNode; onClick?: () => void }) => <a href={href} onClick={onClick}>{children}</a> }))
jest.mock('pkg-components', () => ({
  useDateFormatter: () => jest.requireActual<{ getDateFormatter: () => unknown }>('pkg-components/hooks/useDateFormatter').getDateFormatter(),
  isFeatureUsable: (state: string) => ['UNLOCKED', 'NOT_GATED', 'PROVISIONAL', 'GRACE_PERIOD'].includes(state),
  FeatureEligibilityNotice: ({ feature }: { feature: { state: string } }) => feature.state === 'GRACE_PERIOD' ? <p role='status'>período de gracia</p> : null,
  numberFormat: (value: number | string, options?: { style?: string }) => {
    const n = Number(value)
    return options?.style === 'currency' ? `$ ${n.toLocaleString('es-CO')}` : n.toLocaleString('es-CO')
  },
  AchievementBadge: ({ name, state }: { name: string; state: string }) => <span>{`medalla ${name} ${state}`}</span>,
  AchievementGallery: ({ achievements, onSelect }: { achievements: Array<{ code: string; name: string; state: string }>; onSelect: (c: string) => void }) => (
    <ul>{achievements.map(a => <li key={a.code}><button type='button' onClick={() => onSelect(a.code)}>{`${a.name}:${a.state}`}</button></li>)}</ul>
  ),
  ChallengeProgressList: ({ items, formatProgress }: { items: Array<{ code: string; name: string }>; formatProgress: (a: unknown) => string }) => (
    <ul aria-label='retos'>{items.map(a => <li key={a.code}>{a.name} {formatProgress(a)}</li>)}</ul>
  ),
  FeatureList: ({ features }: { features: Array<{ key: string; name: string; state: string }> }) => <ul aria-label='funcionalidades'>{features.map(f => <li key={f.key}>{`${f.name}:${f.state}`}</li>)}</ul>,
  LevelRoadmap: ({ levels }: { levels: Array<{ code: string; name: string; minXp: string; state: string }> }) => <ol aria-label='ruta'>{levels.map(l => <li key={l.code}>{`${l.name} ${l.minXp} ${l.state}`}</li>)}</ol>,
  MerchantLevelCard: ({ level, next, xp, remainingXp, missingRequirements, stats }: { level: { name: string }; next: { name: string } | null; xp: string; remainingXp: string; missingRequirements: string[]; stats: Array<{ label: string; value: string }> }) => (
    <output aria-label='nivel'>{`${level.name} ${xp} XP → ${next?.name ?? '-'} faltan ${remainingXp} req ${missingRequirements.join(',')} ${stats.map(s => `${s.label}=${s.value}`).join(' ')}`}</output>
  ),
  ProgressionPanel: ({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) => <section aria-label={title}>{action}{children}</section>,
  RewardSyncStatus: ({ status }: { status: string }) => <span>{`sync ${status}`}</span>,
  FeatureLockedState: ({ feature, action }: { feature: { lockedTitle: string; unlockedByName: string }; action: ReactNode }) => <section><h2>{feature.lockedTitle}</h2><p>{feature.unlockedByName}</p>{action}</section>,
  RewardCelebration: ({ title, message, unlocked, onClose }: { title: string; message: string; unlocked: string[]; onClose: () => void }) => (
    <div role='dialog' aria-label={title}><p>{message}</p><p>{unlocked.join(', ')}</p><button type='button' onClick={onClose}>Continuar</button></div>
  )
}))

const level = (code: string, name: string, minXp: string, state: string) => ({ code, name, description: '', minXp, color: '#000', icon: 'medal', rarity: 'common', requires: [], requiresNames: [], unlocks: [], state })
const feature = (key: string, name: string, state: string) => ({
  key, name, description: '', icon: 'whatsapp', state, lockedTitle: 'Conecta con tus clientes', lockedDescription: 'Realiza tu primera venta',
  actionLabel: 'Ir a vender', actionHref: '/sales', unlockedBy: 'first_sale', unlockedByName: 'Primera venta', duration: 'PERMANENT', revocation: 'FRAUD_ONLY', source: null, confirmation: null, grantedAt: null
})
const achievement = (code: string, name: string, state: string, progress: string | null, target: string | null, unit = 'count') => ({
  code, name, description: `desc ${name}`, category: 'sales', icon: 'cart', color: '#000', shape: 'circle', rarity: 'common', xp: 100, frequency: 'ONCE', validation: 'IMMEDIATE',
  state, draftReason: null, metric: null, unit, progress, target, earnedAt: null, confirmation: null, unlocks: []
})
const profile = (storeId = 'store-a') => ({
  storeId, programName: 'Programa de evolución comercial', programVersion: 1, xp: '1200', remainingXp: '300', progressBasisPoints: 7000, missingRequirements: [], streak: 1, metricsAt: null,
  level: level('bronze', 'Bronce', '500', 'CURRENT'), next: level('silver', 'Plata', '1500', 'LOCKED'), highest: level('bronze', 'Bronce', '500', 'CURRENT'),
  levels: [level('iron', 'Hierro', '100', 'REACHED'), level('bronze', 'Bronce', '500', 'CURRENT'), level('silver', 'Plata', '1500', 'LOCKED')],
  achievements: [
    achievement('first_sale', 'Primera venta', 'EARNED', '1', '1'),
    achievement('millionaire', 'Millonario', 'IN_PROGRESS', '2500000', '100000000', 'COP_minor'),
    achievement('visionary', 'Visionario', 'DRAFT', null, null)
  ],
  features: [feature('whatsapp.access', 'WhatsApp', 'UNLOCKED'), feature('employees.invite', 'Invitar empleados', 'LOCKED')],
  history: [{ seq: 1, fromLevel: 'iron', toLevel: 'bronze', fromXp: '400', toXp: '1200', direction: 'UP', reason: 'CHALLENGE_XP', programVersion: 1, occurredAt: '2026-12-05T15:00:00.000Z' }],
  notifications: [], sync: { status: 'PENDING', pending: 2, quarantined: 0, capturedThrough: null }
})

beforeEach(() => {
  jest.clearAllMocks()
  mockAccess.mockReturnValue({ storeId: 'store-a' })
})

describe('progression dashboard', () => {
  it('formats monetary progress from minor units and counts in the locale', () => {
    expect(formatAchievementProgress({ progress: '2500000', target: '100000000', unit: 'COP_minor' })).toBe('$ 25.000 de $ 1.000.000')
    expect(formatAchievementProgress({ progress: '1500', target: '3000', unit: 'count' })).toBe('1.500 de 3.000')
  })

  it('renders the server projection without recomputing rules', () => {
    mockProfile.mockReturnValue({ data: { rewardsProfile: profile() }, loading: false, refetch: jest.fn() })
    render(<ProgressionDashboard storeId='store-a' />)
    expect(screen.getByRole('status', { hidden: true, name: 'nivel' }).textContent).toBe('Bronce 1.200 XP → Plata faltan 300 req  Medallas=1 / 2 Racha=1 día Beneficios=1')
    expect(screen.getByLabelText('retos').textContent).toContain('Millonario $ 25.000 de $ 1.000.000')
    expect(screen.getByLabelText('ruta').textContent).toContain('Plata 1.500 LOCKED')
    expect(screen.getByText('sync PENDING')).toBeTruthy()
    fireEvent.click(screen.getByText('Visionario:DRAFT'))
    expect(screen.getByRole('region', { name: 'Detalle de Visionario' }).textContent).toContain('Próximamente.')
    expect(screen.getByText(/Hierro → Bronce/)).toBeTruthy()
  })

  it('tells exactly what to do first when a medal needs a locked or paused feature', () => {
    const base = profile()
    const connected = { ...achievement('connected', 'Conectado', 'LOCKED', '0', '1'), requiresFeature: 'whatsapp.access' }
    const withFeature = (state: string) => ({ ...base, achievements: [...base.achievements, connected], features: [feature('whatsapp.access', 'WhatsApp', state), base.features[1]] })
    mockProfile.mockReturnValue({ data: { rewardsProfile: withFeature('LOCKED') }, loading: false, refetch: jest.fn() })
    const { unmount } = render(<ProgressionDashboard storeId='store-a' />)
    fireEvent.click(screen.getByText('Conectado:LOCKED'))
    expect(screen.getByRole('region', { name: 'Detalle de Conectado' }).textContent).toContain('Primero desbloquea WhatsApp con la medalla «Primera venta» (registra tu primera venta). Luego podrás completar esta medalla.')
    unmount()
    mockProfile.mockReturnValue({ data: { rewardsProfile: withFeature('RESTRICTED') }, loading: false, refetch: jest.fn() })
    render(<ProgressionDashboard storeId='store-a' />)
    fireEvent.click(screen.getByText('Conectado:LOCKED'))
    expect(screen.getByRole('region', { name: 'Detalle de Conectado' }).textContent).toContain('Primero reactiva WhatsApp: registra una venta.')
  })

  it('ignores a profile that belongs to another store', () => {
    mockProfile.mockReturnValue({ data: { rewardsProfile: profile('store-b') }, loading: false, error: undefined, refetch: jest.fn() })
    render(<ProgressionDashboard storeId='store-a' />)
    expect(screen.getByRole('alert').textContent).toBe('No se pudo cargar tu evolución comercial.')
  })
})

describe('feature gate', () => {
  const Probe = () => { const a = useFeatureAvailability('employees.invite'); return <span>{`${a.available}:${a.reason ?? ''}`}</span> }

  it('renders the locked experience only when the server says the feature is locked', () => {
    mockFeatureAccess.mockReturnValue({ data: { rewardsFeatureAccess: { storeId: 'store-a', features: [feature('whatsapp.access', 'WhatsApp', 'LOCKED')], notifications: [] } } })
    render(<FeatureGate feature='whatsapp.access'><p>panel</p></FeatureGate>)
    expect(screen.getByRole('heading').textContent).toBe('Conecta con tus clientes')
    expect(screen.getByRole('link').getAttribute('href')).toBe('/sales')
    expect(screen.queryByText('panel')).toBeNull()
  })

  it('lets the backend decide while the state is unknown or belongs to another store', () => {
    mockFeatureAccess.mockReturnValue({ data: undefined })
    mockAccess.mockReturnValue({ storeId: undefined })
    const { rerender } = render(<FeatureGate feature='whatsapp.access'><p>panel</p></FeatureGate>)
    expect(screen.getByText('panel')).toBeTruthy()
    mockAccess.mockReturnValue({ storeId: 'store-a' })
    mockFeatureAccess.mockReturnValue({ data: { rewardsFeatureAccess: { storeId: 'store-b', features: [feature('whatsapp.access', 'WhatsApp', 'LOCKED')], notifications: [] } } })
    rerender(<FeatureGate feature='whatsapp.access'><p>panel</p></FeatureGate>)
    expect(screen.getByText('panel')).toBeTruthy()
  })

  it('keeps provisional and grace-period features usable and pauses restricted ones without blaming the merchant', () => {
    mockFeatureAccess.mockReturnValue({ data: { rewardsFeatureAccess: { storeId: 'store-a', features: [feature('whatsapp.access', 'WhatsApp', 'PROVISIONAL')], notifications: [] } } })
    const { rerender } = render(<FeatureGate feature='whatsapp.access'><p>panel</p></FeatureGate>)
    expect(screen.getByText('panel')).toBeTruthy()
    expect(screen.queryByRole('status')).toBeNull()
    mockFeatureAccess.mockReturnValue({ data: { rewardsFeatureAccess: { storeId: 'store-a', features: [feature('whatsapp.access', 'WhatsApp', 'GRACE_PERIOD')], notifications: [] } } })
    rerender(<FeatureGate feature='whatsapp.access'><p>panel</p></FeatureGate>)
    expect(screen.getByText('panel')).toBeTruthy()
    expect(screen.getByRole('status').textContent).toBe('período de gracia')
    mockFeatureAccess.mockReturnValue({ data: { rewardsFeatureAccess: { storeId: 'store-a', features: [feature('whatsapp.access', 'WhatsApp', 'RESTRICTED')], notifications: [] } } })
    rerender(<FeatureGate feature='whatsapp.access'><p>panel</p></FeatureGate>)
    expect(screen.queryByText('panel')).toBeNull()
  })

  it('keeps an action available during the grace period and exposes it so the screen can explain why', () => {
    const Grace = () => { const a = useFeatureAvailability('employees.invite'); return <span>{`${a.available}:${a.grace?.state ?? 'none'}`}</span> }
    mockFeatureAccess.mockReturnValue({ data: { rewardsFeatureAccess: { storeId: 'store-a', features: [feature('employees.invite', 'Invitar', 'GRACE_PERIOD')], notifications: [] } } })
    const { rerender } = render(<Grace />)
    expect(screen.getByText('true:GRACE_PERIOD')).toBeTruthy()
    mockFeatureAccess.mockReturnValue({ data: { rewardsFeatureAccess: { storeId: 'store-a', features: [feature('employees.invite', 'Invitar', 'PROVISIONAL')], notifications: [] } } })
    rerender(<Grace />)
    expect(screen.getByText('true:none')).toBeTruthy()
  })

  it('explains a paused action', () => {
    mockFeatureAccess.mockReturnValue({ data: { rewardsFeatureAccess: { storeId: 'store-a', features: [feature('employees.invite', 'Invitar', 'RESTRICTED')], notifications: [] } } })
    render(<Probe />)
    expect(screen.getByText('false:En pausa: se reactiva con tu próxima venta. Tu equipo y tus datos se conservan.')).toBeTruthy()
  })

  it('explains why an action is unavailable', () => {
    mockFeatureAccess.mockReturnValue({ data: { rewardsFeatureAccess: { storeId: 'store-a', features: [feature('employees.invite', 'Invitar', 'LOCKED')], notifications: [] } } })
    render(<Probe />)
    expect(screen.getByText('false:Se desbloquea con la medalla Primera venta.')).toBeTruthy()
  })
})

describe('celebration host', () => {
  const notifications = [
    { id: 'n1', kind: 'ACHIEVEMENT_EARNED', payload: JSON.stringify({ code: 'first_sale', name: 'Primera venta', xp: 100, unlocked: ['whatsapp.access', 'employees.invite'], icon: 'cart' }), createdAt: '' },
    { id: 'n2', kind: 'LEVEL_REACHED', payload: JSON.stringify({ code: 'iron', name: 'Hierro' }), createdAt: '' }
  ]
  const access = { data: { rewardsFeatureAccess: { storeId: 'store-a', features: [feature('whatsapp.access', 'WhatsApp', 'UNLOCKED'), feature('employees.invite', 'Invitar empleados', 'UNLOCKED')], notifications } } }

  it('celebrates the achievement and its level once and acknowledges both', async () => {
    mockFeatureAccess.mockReturnValue(access)
    mockAcknowledge.mockResolvedValue(undefined)
    render(<RewardsCelebrationHost storeId='store-a' paused={false} />)
    const dialog = screen.getByRole('dialog', { name: '¡Medalla obtenida: Primera venta!' })
    expect(dialog.textContent).toContain('Ganaste 100 XP. Ahora eres nivel Hierro.')
    expect(dialog.textContent).toContain('WhatsApp, Invitar empleados')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Continuar' })) })
    expect(mockAcknowledge.mock.calls).toEqual([['n1'], ['n2']])
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('waits while a sale is being created', () => {
    mockFeatureAccess.mockReturnValue(access)
    render(<RewardsCelebrationHost storeId='store-a' paused />)
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
