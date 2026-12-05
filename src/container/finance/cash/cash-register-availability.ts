import type { CashRegister } from 'npm-pkg-hook'

export const registerAvailabilityLabel = (register: CashRegister): string => {
  switch (register.availability) {
    case 'AVAILABLE': return 'Libre'
    case 'OWN_SHIFT': return 'Tu turno'
    case 'OCCUPIED': return 'Ocupada por otro operador'
    default: return 'Estado por confirmar'
  }
}

export function suggestedRegister(registers: CashRegister[]): CashRegister | undefined {
  const own = registers.filter(register => register.availability === 'OWN_SHIFT')
  const ready = own.length ? own : registers.filter(register => register.availability === 'AVAILABLE')
  return ready.length === 1 ? ready[0] : undefined
}
