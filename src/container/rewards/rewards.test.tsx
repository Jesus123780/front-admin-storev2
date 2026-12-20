import {
 fireEvent, render, screen, within 
} from '@testing-library/react'
import type { ReactNode } from 'react'

import RewardsPage from '.'

const mockOverview = jest.fn()
const mockWallet = jest.fn()
const mockWalletAccess = jest.fn()
const mockLevel = jest.fn()
const mockProgress = jest.fn()
const mockVersions = jest.fn()
const mockActions = jest.fn()
const mockAccess = jest.fn()
const mockOperatorActions = jest.fn()
const mockGrants = jest.fn()
const mockProfile = jest.fn()

jest.mock('npm-pkg-hook', () => ({
  // Formateador real de fechas (es-CO, DD/MM/YYYY, Bogotá) en lugar de un doble.
  getDateFormatter: () => jest.requireActual<{ getDateFormatter: () => unknown }>('pkg-components/hooks/useDateFormatter').getDateFormatter(),
  useMerchantRewardsProfile: () => mockProfile(),
  useRewardsOverview: () => mockOverview(),
  useRewardsProgress: (...args: unknown[]) => mockProgress(...args),
  useRewardsWallet: (...args: unknown[]) => mockWallet(...args),
  useRewardsWalletAccess: () => mockWalletAccess(),
  useRewardsLevel: (...args: unknown[]) => mockLevel(...args),
  useRewardsVersions: () => mockVersions(),
  useRewardsGrants: () => mockGrants(),
  useRewardsOperatorActions: () => mockOperatorActions(),
  useRewardsActions: () => mockActions()
}))
jest.mock('@/context/AccessContext', () => ({ useAccess: () => mockAccess() }))
// The progression dashboard has its own suite (progression.test.tsx).
jest.mock('./ProgressionDashboard', () => ({ ProgressionDashboard: () => null }))
// Program editor and campaign operations have their own suite (programEditor.test.tsx).
jest.mock('./ProgramEditor', () => ({ ProgramEditor: () => <section aria-label='Programa de progresión' /> }))
jest.mock('./CampaignOperations', () => ({ CampaignOperations: () => <section aria-label='Campañas de créditos automáticos' /> }))
jest.mock('pkg-components/stories/atoms/NumberFormat', () => ({
  NumberFormat: ({ value }: { value: bigint }) => <span>{String(value)}</span>
}))
jest.mock('pkg-components', () => ({
  useDateFormatter: () => jest.requireActual<{ getDateFormatter: () => unknown }>('pkg-components/hooks/useDateFormatter').getDateFormatter(),
  isFeatureUsable: (state: string) => ['UNLOCKED', 'NOT_GATED', 'PROVISIONAL', 'GRACE_PERIOD'].includes(state),
  FeatureEligibilityNotice: ({ feature }: { feature: { state: string } }) => feature.state === 'GRACE_PERIOD' ? <p role='status'>período de gracia</p> : null,
  Icon: () => null,
  StatusTag: ({ label }: { label: string }) => <span>{label}</span>,
  RewardsSummary: ({ experience, coins }: { experience: string; coins: string }) => <output>{experience} XP · {coins} monedas</output>,
  RewardsLevelCard: ({ name, nextLevel }: { name: string; nextLevel: string }) => <output>{name} · siguiente {nextLevel}</output>,
  RewardsPanel: ({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) => <section aria-label={title}>{action}{children}</section>,
  RewardChallengeCard: ({ name, onSelect }: { name: string; onSelect: () => void }) => <button type='button' onClick={onSelect}>{name}</button>,
  RewardsCatalogCard: ({ name, action }: { name: string; action: ReactNode }) => <div>{name}{action}</div>,
  RewardsActivity: ({ items }: { items: Array<{ id: string; label: string; detail?: string; status?: { label: string }; action?: ReactNode }> }) => (
    <ul>{items.map(item => <li key={item.id}><span>{item.label}</span><small>{item.detail}</small>{item.status && <em>{item.status.label}</em>}{item.action}</li>)}</ul>
  )
}))

const refetch = jest.fn()
const owner = { ready: true, loading: false, isOwner: true, storeId: 'a', can: () => true }
const redeem = jest.fn()
const create = jest.fn()
const publish = jest.fn()
const update = jest.fn()
const simulate = jest.fn()
const approve = jest.fn()
const resolve = jest.fn()
const publishLevels = jest.fn()

beforeEach(() => {
  window.sessionStorage.clear()
  mockAccess.mockReturnValue(owner)
  mockProfile.mockReturnValue({ data: undefined, refetch })
  mockOverview.mockReturnValue({ data: { rewardsChallenges: [], rewardsXpBalance: '500', rewardsXpHistory: [] }, refetch })
  mockProgress.mockReturnValue({ refetch })
  mockVersions.mockReturnValue({ refetch })
  mockLevel.mockReturnValue({ data: { rewardsMerchantLevel: { version: 0, levels: [], xp: '0' } }, refetch })
  mockGrants.mockReturnValue({ data: { rewardsCoinGrants: [] }, refetch })
  mockWalletAccess.mockReturnValue({ data: { rewardsWalletAccess: { actorId: 'owner', available: true, canOperate: false, canRedeem: true } }, refetch })
  mockWallet.mockReturnValue({
    data: { rewardsCoinBalance: 200, rewardsCoinHistory: [], rewardsRedemptionCatalog: [{ id: 'course-1', name: 'Taller', cost: 50 }], rewardsRedemptions: [] },
    refetch
  })
  mockActions.mockReturnValue({ redeem, create, publish, update, simulate })
  mockOperatorActions.mockReturnValue({ approve, resolve, publishLevels })
})

it('labels XP movements by their origin: medals (kept as history) and monthly challenges', () => {
  mockOverview.mockReturnValue({ data: {
    rewardsChallenges: [{ id: 'c1', name: 'Vender 50', publishedVersion: 1, revision: 1 }], rewardsXpBalance: '150',
    rewardsXpHistory: [
      { id: 'x1', challengeId: 'ach:first_sale', delta: 100, createdAt: '2026-12-05T11:00:00.000Z' },
      { id: 'x2', challengeId: 'c1', delta: 50, createdAt: '2026-12-01T05:00:00.000Z' },
      { id: 'x3', challengeId: 'ach:unknown', delta: 10, createdAt: '2026-12-01T05:00:00.000Z' }
    ]
  }, refetch })
  mockProfile.mockReturnValue({ data: { rewardsProfile: { storeId: 'a', xp: '50', achievements: [{ code: 'first_sale', name: 'Primera venta', backed: true }] } }, refetch })
  const { unmount } = render(<RewardsPage />)
  let movements = within(screen.getByRole('region', { name: 'Movimientos de XP' }))
  expect(movements.getByText('Primera venta')).toBeTruthy()
  expect(movements.queryByText('En pausa')).toBeNull()
  // Experience shows the XP that supports the current level (same as the level card and header).
  expect(screen.getByText('50 XP · 200 monedas')).toBeTruthy()
  unmount()
  mockProfile.mockReturnValue({ data: { rewardsProfile: { storeId: 'a', xp: '50', achievements: [{ code: 'first_sale', name: 'Primera venta', backed: false }] } }, refetch })
  render(<RewardsPage />)
  movements = within(screen.getByRole('region', { name: 'Movimientos de XP' }))
  expect(movements.getByText('Primera venta')).toBeTruthy()
  expect(movements.getByText('En pausa')).toBeTruthy()
  expect(movements.getByText('Vender 50')).toBeTruthy()
  expect(movements.getAllByText(/^Medalla · /)).toHaveLength(2)
  expect(movements.getByText(/^Reto de /)).toBeTruthy()
})

it('shows XP on an installation without access to the central wallet', () => {
  mockWalletAccess.mockReturnValue({ data: { rewardsWalletAccess: { actorId: 'owner', available: false, canOperate: false, canRedeem: false } }, refetch })
  render(<RewardsPage />)
  expect(screen.getByText('500 XP · Portal central monedas')).toBeInTheDocument()
  expect(screen.getByText(/portal central/)).toBeInTheDocument()
  expect(mockWallet).toHaveBeenCalledWith(false, 'a')
  expect(mockLevel).toHaveBeenCalledWith(false, 'a')
  expect(screen.queryByRole('button', { name: 'Canjear' })).toBeNull()
})

it('shows the confirmed level and only offers publication to central operators', async () => {
  const bronze = { name: 'Bronce', minXp: '0', color: '#aa6840', icon: 'badge' }
  const silver = { name: 'Plata', minXp: '1000', color: '#929da5', icon: 'star' }
  const gold = { name: 'Oro', minXp: '5000', color: '#b38516', icon: 'goal' }
  mockLevel.mockReturnValue({ data: { rewardsMerchantLevel: { version: 2, levels: [bronze, silver, gold],
    xp: '1050', current: silver, next: gold, remainingXp: '3950' } }, refetch })
  const { rerender } = render(<RewardsPage />)
  expect(screen.getByText('Plata · siguiente Oro')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Configurar niveles' })).toBeNull()
  mockWalletAccess.mockReturnValue({ data: { rewardsWalletAccess: { actorId: 'reviewer', available: true, canOperate: true, canRedeem: false } }, refetch })
  publishLevels.mockResolvedValue(3)
  rerender(<RewardsPage />)
  fireEvent.click(screen.getByRole('button', { name: 'Configurar niveles' }))
  fireEvent.change(within(screen.getByRole('group', { name: 'Nivel 2' })).getByRole('textbox', { name: 'XP mínimo' }), { target: { value: '1200' } })
  fireEvent.click(screen.getByRole('button', { name: 'Publicar niveles' }))
  expect(await screen.findByText('Niveles publicados. Versión 3.')).toBeInTheDocument()
  expect(publishLevels).toHaveBeenCalledWith({
    levels: [bronze, { ...silver, minXp: '1200' }, gold], expectedVersion: 2, idempotencyKey: expect.any(String)
  })
})

it('reuses the same redemption key when the server result was uncertain', async () => {
  redeem.mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce({ rewardName: 'Taller', status: 'PENDING' })
  render(<RewardsPage />)
  fireEvent.click(screen.getByRole('button', { name: 'Canjear' }))
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar canje' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('mismo intento')
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar canje' }))
  expect(await screen.findByText(/Canje de Taller registrado/)).toBeInTheDocument()
  expect(redeem).toHaveBeenCalledTimes(2)
  expect(redeem.mock.calls[0]).toEqual(redeem.mock.calls[1])
})

const asOperator = () => mockWalletAccess.mockReturnValue({ data: { rewardsWalletAccess: { actorId: 'ops', available: false, canOperate: false, isPlatformOperator: true, canRedeem: false } }, refetch })

it('lets the owner follow challenges but never author the XP that raises its own level', () => {
  mockOverview.mockReturnValue({ data: { rewardsChallenges: [], rewardsXpBalance: '0', rewardsXpHistory: [] }, refetch })
  render(<RewardsPage />)
  expect(screen.queryByRole('button', { name: 'Nuevo reto' })).toBeNull()
  expect(screen.getByText(/Aún no hay retos mensuales activos/)).toBeInTheDocument()
})

it('allows a platform operator to publish a draft and hides mutations for read-only users', async () => {
  asOperator()
  mockOverview.mockReturnValue({ data: {
    rewardsChallenges: [{ id: 'challenge-1', name: 'Diciembre', publishedVersion: 0, revision: 1 }],
    rewardsXpBalance: '0', rewardsXpHistory: []
  }, refetch })
  publish.mockResolvedValue(1)
  const { rerender } = render(<RewardsPage />)
  fireEvent.click(within(screen.getByRole('region', { name: 'Retos del comercio' })).getByRole('button', { name: 'Publicar borrador' }))
  expect(await screen.findByText(/Versión 1 publicada/)).toBeInTheDocument()
  expect(publish).toHaveBeenCalledWith(expect.objectContaining({ id: 'challenge-1', expectedRevision: 1 }))
  mockAccess.mockReturnValue({ ...owner, isOwner: false, can: (view: string, action: string) => view === 'settings' && action === 'read' })
  mockWalletAccess.mockReturnValue({ data: { rewardsWalletAccess: { actorId: 'member', available: true, canOperate: false, canRedeem: false } }, refetch })
  rerender(<RewardsPage />)
  expect(screen.queryByRole('button', { name: 'Nuevo reto' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Publicar borrador' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Canjear' })).toBeNull()
})

it('saves an edit against the revision that was opened and preserves an advanced rule', async () => {
  const rule = '{"all":[]}'
  const setOverview = (revision: number) => mockOverview.mockReturnValue({ data: {
    rewardsChallenges: [{ id: 'challenge-1', name: 'Reto', draftRule: rule, draftXp: 10, publishedVersion: 1, revision }],
    rewardsXpBalance: '0', rewardsXpHistory: []
  }, refetch })
  setOverview(4)
  asOperator()
  update.mockResolvedValue({ id: 'challenge-1' })
  const { rerender } = render(<RewardsPage />)
  fireEvent.click(screen.getByRole('button', { name: 'Editar borrador' }))
  fireEvent.change(screen.getByRole('textbox', { name: 'Nombre' }), { target: { value: 'Reto editado' } })
  setOverview(5)
  rerender(<RewardsPage />)
  fireEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }))
  expect(await screen.findByText('Cambios guardados en el borrador.')).toBeInTheDocument()
  expect(update).toHaveBeenCalledWith({ id: 'challenge-1', expectedRevision: 4, name: 'Reto editado', xp: 10, ruleJson: rule })
})

it('lets a central operator approve another request and cancel a pending redemption', async () => {
  mockWalletAccess.mockReturnValue({ data: { rewardsWalletAccess: { actorId: 'reviewer', available: true, canOperate: true, canRedeem: false } }, refetch })
  mockGrants.mockReturnValue({ data: { rewardsCoinGrants: [
    { sourceId: 'own', amount: 15, reason: 'Crédito propio', requestedBy: 'reviewer', requestedAt: '2026-12-04' },
    { sourceId: 'another', amount: 15, reason: 'Crédito revisado', requestedBy: 'someone-else', requestedAt: '2026-12-04' }
  ] }, refetch })
  mockWallet.mockReturnValue({ data: { rewardsCoinBalance: 200, rewardsCoinHistory: [], rewardsRedemptionCatalog: [],
    rewardsRedemptions: [{ id: 'redeem-1', rewardName: 'Taller', status: 'PENDING', cost: 50, createdAt: '2026-12-04' }] }, refetch })
  render(<RewardsPage />)
  expect(screen.queryByRole('button', { name: 'Aprobar crédito own' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Aprobar crédito another' }))
  expect(await screen.findByText('Crédito aprobado. Se registró en la billetera.')).toBeInTheDocument()
  expect(approve).toHaveBeenCalledWith('another')

  fireEvent.click(screen.getByRole('button', { name: 'Resolver canje de Taller' }))
  fireEvent.change(screen.getByRole('combobox', { name: 'Resultado' }), { target: { value: 'CANCELLED' } })
  fireEvent.change(screen.getByRole('textbox', { name: 'Referencia de resolución' }), { target: { value: 'entrega-42' } })
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar resolución' }))
  expect(await screen.findByText('Canje cancelado y monedas devueltas.')).toBeInTheDocument()
  expect(resolve).toHaveBeenCalledWith({ id: 'redeem-1', outcome: 'CANCELLED', reference: 'entrega-42' })
})

it('converts a net sales goal in pesos to exact minor units', async () => {
  create.mockResolvedValue({ id: 'new-draft' })
  asOperator()
  render(<RewardsPage />)
  fireEvent.click(screen.getByRole('button', { name: 'Nuevo reto' }))
  fireEvent.change(screen.getByRole('textbox', { name: 'Nombre' }), { target: { value: 'Ventas del mes' } })
  fireEvent.change(screen.getByRole('combobox', { name: 'Métrica' }), { target: { value: 'sales.net.amount' } })
  fireEvent.change(screen.getByRole('textbox', { name: 'Meta en pesos COP' }), { target: { value: '2000000' } })
  fireEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }))
  expect(await screen.findByText('Borrador guardado.')).toBeInTheDocument()
  expect(JSON.parse(create.mock.calls[0][0].ruleJson)).toMatchObject({ metric: 'sales.net.amount', unit: 'COP_minor', value: '200000000' })
})

it('simulates a closed Bogotá month without saving or publishing the draft', async () => {
  simulate.mockResolvedValue({ matched: true, explanation: '{"kind":"all","children":[]}' })
  asOperator()
  render(<RewardsPage />)
  fireEvent.click(screen.getByRole('button', { name: 'Nuevo reto' }))
  fireEvent.change(screen.getByRole('textbox', { name: 'Meta en ventas' }), { target: { value: '3' } })
  fireEvent.click(screen.getByRole('button', { name: 'Simular con el último mes cerrado' }))
  expect(await screen.findByText('Meta alcanzada')).toBeInTheDocument()
  expect(simulate).toHaveBeenCalledWith(expect.objectContaining({ startAt: expect.stringMatching(/-01T05:00:00\.000Z$/), endAt: expect.stringMatching(/-01T05:00:00\.000Z$/) }))
  expect(create).not.toHaveBeenCalled()
  expect(publish).not.toHaveBeenCalled()
})
