import type { OrderNotice } from './graphql'
import {
 cardNotice, insertAt, noticeView, previewOf 
} from './model'

const notice = (values: Partial<OrderNotice>): OrderNotice => ({
  id: 'n1', pCodeRef: 'A1', statusId: 's1', stageName: 'Listos', origin: 'AUTO', status: 'SENT', reason: null, attempts: 1,
  recipientTail: '4567', createdAt: '', sendInMs: null, processedAt: null, ...values
})

describe('avisos en la tarjeta', () => {
  it('muestra solo el aviso de la etapa donde está el pedido', () => {
    expect(cardNotice(notice({}), 's1')?.tone).toBe('success')
    expect(cardNotice(notice({}), 's2')).toBeNull()
    expect(cardNotice(undefined, 's1')).toBeNull()
  })

  it('una omisión decidida no ocupa espacio; un número por corregir sí', () => {
    for (const reason of ['USER', 'NO_CLIENT', 'SETTINGS_OFF', 'OPTED_OUT']) { expect(cardNotice(notice({ status: 'SKIPPED', reason }), 's1')).toBeNull() }
    expect(cardNotice(notice({ status: 'SKIPPED', reason: 'NO_PHONE' }), 's1')?.label).toBe('No se avisó')
    expect(cardNotice(notice({ status: 'OBSOLETE', reason: 'MOVED' }), 's1')).toBeNull()
  })

  it('nunca afirma entrega ni lectura', () => {
    const text = JSON.stringify(noticeView({ status: 'SENT', reason: null }))
    expect(text).not.toMatch(/entregad|leíd/i)
  })

  it('un motivo desconocido no rompe la vista', () => {
    expect(noticeView({ status: 'FAILED', reason: 'NUEVO' })).toEqual({ label: 'Aviso no enviado', detail: '', tone: 'danger' })
  })
})

describe('editor del mensaje', () => {
  const variables = [{ key: 'nombre_cliente', label: 'Nombre', sample: 'Ana' }, { key: 'nombre_etapa', label: 'Etapa', sample: 'x' }]
  it('la vista previa usa datos de ejemplo y deja ver una variable que no existe', () => {
    expect(previewOf('{nombre_cliente}: {nombre_etapa} {otra}', variables, 'EN PROCESO')).toBe('Ana: En proceso {otra}')
  })
  it('inserta en el cursor y reemplaza la selección', () => {
    expect(insertAt('Hola mundo', '{x}', 5, 10)).toEqual({ text: 'Hola {x}', caret: 8 })
  })
})
