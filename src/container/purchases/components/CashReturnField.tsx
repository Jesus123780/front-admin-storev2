import { NewSelect } from 'pkg-components'

import type { useCashReturn } from './useCashReturn'

/** Tras anular: la caja ya había revertido ese movimiento y el dinero no se mueve dos veces. */
export const CASH_ALREADY_RETURNED = 'La caja ya había revertido ese efectivo: no entró dinero de nuevo.'

interface CashReturnFieldProps {
  cash: ReturnType<typeof useCashReturn>
  className?: string
  disabled?: boolean
  /** Sentido del ajuste: 'OUT' cuando lo que se corrige es una entrada y el dinero sale. Por defecto entra. */
  direction?: 'IN' | 'OUT'
}

const TEXT = {
  IN: {
    same: 'El efectivo vuelve a la caja de donde salió, que sigue abierta.',
    choose: 'La caja de donde salió el efectivo ya se cerró y su arqueo no cambia. El dinero entra en tu caja abierta: verifica que lo tengas en la mano.',
    title: 'Caja donde entra el efectivo'
  },
  OUT: {
    same: 'El efectivo sale de la caja donde se registró la entrada, que sigue abierta.',
    choose: 'La caja donde se registró la entrada ya se cerró y su arqueo no cambia. El dinero sale de tu caja abierta.',
    title: 'Caja de donde sale el efectivo'
  }
}

/** Explica a qué caja vuelve el efectivo y, si la original ya se cerró, deja elegir la caja abierta que lo recibe. */
export const CashReturnField = ({ cash, className, disabled = false, direction = 'IN' }: CashReturnFieldProps) => {
  switch (cash.state) {
    case 'LOADING':
      return <p className={className} role='status'>Consultando la caja…</p>
    case 'UNKNOWN':
      return <p className={className}>No se pudo consultar tus cajas. El ajuste se hará en la caja original si sigue abierta; si no, te avisaremos.</p>
    case 'SAME':
      return <p className={className}>{TEXT[direction].same}</p>
    case 'OTHER_OPERATOR':
      return <p className={className} role='alert'>La caja original sigue abierta a nombre de otra persona. Solo ella puede anularlo mientras no la cierre.</p>
    case 'NO_OPEN_BOX':
      return <p className={className} role='alert'>La caja original ya se cerró. Abre tu caja en Finanzas › Caja para mover el dinero y vuelve a intentarlo.</p>
    case 'CHOOSE':
      return (
        <div>
          <p className={className}>{TEXT[direction].choose}</p>
          <NewSelect
            autoSelectDefault={false}
            density='compact'
            disabled={disabled}
            getOptionLabel={(option: { label: string }) => option.label}
            getOptionValue={(option: { value: string }) => option.value}
            name='cash-return-session'
            onValueChange={(value: unknown) => cash.setSessionId(String(value ?? ''))}
            options={cash.options}
            placeholder='Selecciona tu caja abierta'
            required
            title={TEXT[direction].title}
            value={cash.sessionId}
          />
        </div>
      )
  }
}
