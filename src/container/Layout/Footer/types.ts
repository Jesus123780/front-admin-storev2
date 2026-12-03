
export interface NavigationItem {
  readonly href: string
  readonly icon: string
  readonly label: string
  readonly visible?: boolean
  readonly badge?: number
  readonly exact?: boolean
}

export interface FooterProps {
  readonly showDashboard?: boolean
  readonly showSettings?: boolean
  readonly showProfile?: boolean
  readonly items?: readonly NavigationItem[]
  readonly className?: string
}

export interface NavigationAccess {
  readonly showDashboard: boolean
  readonly showSettings: boolean
  readonly showProfile: boolean
}
