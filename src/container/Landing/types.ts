export type SectionId =
  | 'funcionalidades'
  | 'punto-de-venta'
  | 'finanzas'
  | 'equipo'
  | 'soluciones'
  | 'como-funciona'
  | 'preguntas'

export interface NavItem {
  readonly label: string
  readonly sectionId: SectionId
}

export interface IconCopy {
  /** Nombre de icono registrado en el átomo `Icon` de pkg-components. */
  readonly icon: string
  readonly title: string
  readonly description: string
}

export interface BusinessType extends IconCopy {
  readonly highlights: readonly string[]
}

export interface GettingStartedStep {
  readonly title: string
  readonly description: string
}

export interface FaqItem {
  readonly question: string
  readonly answer: string
}

export interface DemoProduct {
  readonly name: string
  readonly price: string
  readonly icon: string
}

export interface DemoLine {
  readonly name: string
  readonly quantity: number
  readonly amount: string
}

export interface DemoMovement {
  readonly label: string
  readonly detail: string
  readonly amount: string
  readonly kind: 'in' | 'out'
}
