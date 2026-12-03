
import {
  DEFAULT_NAVIGATION_ITEMS,
  MAX_VISIBLE_BADGE_COUNT
} from '../constants'
import {
  formatNavigationBadge,
  getActiveNavigationItem,
  getNavigationItems,
  matchesPathname,
  normalizePathname
} from '../helpers'
import type {
  NavigationAccess,
  NavigationItem
} from '../types'

describe('Footer helpers', () => {
  const navigationItems: readonly NavigationItem[] =
    DEFAULT_NAVIGATION_ITEMS

  const dashboardItem: NavigationItem = {
    href: '/dashboard',
    icon: 'home',
    label: 'Inicio'
  }

  // ==========================================
  // normalizePathname
  // ==========================================

  describe('normalizePathname', () => {
    it.each([
      ['/dashboard', '/dashboard'],
      ['/dashboard/', '/dashboard'],
      ['/dashboard///', '/dashboard'],
      ['/configuration/profile/', '/configuration/profile'],
      ['/configuration/profile///', '/configuration/profile'],
      ['/', '/'],
      ['///', '/'],
      ['', '/'],
      ['/configuration//profile', '/configuration//profile']
    ])(
      'should normalize "%s" to "%s"',
      (pathname, expected) => {
        expect(
          normalizePathname(pathname)
        ).toBe(expected)
      }
    )
  })

  // ==========================================
  // matchesPathname
  // ==========================================

  describe('matchesPathname', () => {
    it.each([
      ['/dashboard', true],
      ['/dashboard/', true],
      ['/dashboard///', true],
      ['/dashboard/reports', true],
      ['/dashboard/reports/monthly', true],
      ['/dashboard-old', false],
      ['/dashboard2', false],
      ['/orders', false],
      ['/configuration', false],
      ['', false],
      ['/', false]
    ])(
      'should match pathname "%s": %s',
      (pathname, expected) => {
        expect(
          matchesPathname(pathname, dashboardItem)
        ).toBe(expected)
      }
    )

    it('should match an exact route', () => {
      expect(
        matchesPathname('/dashboard', {
          ...dashboardItem,
          exact: true
        })
      ).toBe(true)
    })

    it('should reject nested routes in exact mode', () => {
      expect(
        matchesPathname('/dashboard/reports', {
          ...dashboardItem,
          exact: true
        })
      ).toBe(false)
    })

    it('should normalize the navigation item href', () => {
      expect(
        matchesPathname('/dashboard/reports', {
          ...dashboardItem,
          href: '/dashboard/'
        })
      ).toBe(true)
    })

    it('should match the root pathname', () => {
      expect(
        matchesPathname('/', {
          ...dashboardItem,
          href: '/'
        })
      ).toBe(true)
    })

    it('should not match nested paths from root', () => {
      expect(
        matchesPathname('/orders', {
          ...dashboardItem,
          href: '/'
        })
      ).toBe(false)
    })

    it('should remain case sensitive', () => {
      expect(
        matchesPathname('/Dashboard', dashboardItem)
      ).toBe(false)
    })
  })

  // ==========================================
  // getActiveNavigationItem
  // ==========================================

  describe('getActiveNavigationItem', () => {
    it.each<[string, string | undefined]>([
      ['/dashboard', '/dashboard'],
      ['/dashboard/', '/dashboard'],
      ['/dashboard/reports', '/dashboard'],
      ['/configuration', '/configuration'],
      ['/configuration/', '/configuration'],
      ['/configuration/notifications', '/configuration'],
      ['/configuration/profile', '/configuration/profile'],
      ['/configuration/profile/', '/configuration/profile'],
      [
        '/configuration/profile/security',
        '/configuration/profile'
      ],
      ['/configuration-old', undefined],
      ['/dashboard-old', undefined],
      ['/orders', undefined],
      ['/', undefined],
      ['', undefined]
    ])(
      'should resolve "%s" to "%s"',
      (pathname, expected) => {
        const result = getActiveNavigationItem(
          pathname,
          navigationItems
        )

        expect(result?.href).toBe(expected)
      }
    )

    it('should prioritize the most specific route', () => {
      const result = getActiveNavigationItem(
        '/configuration/profile',
        navigationItems
      )

      expect(result?.label).toBe('Perfil')
    })

    it('should resolve routes regardless of array order', () => {
      const reversedItems = [
        ...navigationItems
      ].reverse()

      const result = getActiveNavigationItem(
        '/configuration/profile',
        reversedItems
      )

      expect(result?.href).toBe(
        '/configuration/profile'
      )
    })

    it('should ignore hidden navigation items', () => {
      const items: NavigationItem[] = [
        {
          ...dashboardItem,
          visible: false
        }
      ]

      expect(
        getActiveNavigationItem('/dashboard', items)
      ).toBeUndefined()
    })

    it('should resolve a visible parent when a child is hidden', () => {
      const items: NavigationItem[] = [
        {
          href: '/configuration',
          icon: 'IconConfig',
          label: 'Ajustes'
        },
        {
          href: '/configuration/profile',
          icon: 'IconUser',
          label: 'Perfil',
          visible: false
        }
      ]

      expect(
        getActiveNavigationItem(
          '/configuration/profile',
          items
        )?.href
      ).toBe('/configuration')
    })

    it('should return undefined for an empty array', () => {
      expect(
        getActiveNavigationItem('/dashboard', [])
      ).toBeUndefined()
    })

    it('should preserve the original item reference', () => {
      const result = getActiveNavigationItem(
        '/dashboard',
        navigationItems
      )

      expect(result).toBe(navigationItems[0])
    })

    it('should not mutate the navigation array', () => {
      const items = Object.freeze([
        ...navigationItems
      ])

      const original = [...items]

      getActiveNavigationItem(
        '/configuration/profile',
        items
      )

      expect(items).toEqual(original)
    })

    it('should support multiple nesting levels', () => {
      const items: NavigationItem[] = [
        {
          href: '/configuration',
          icon: 'IconConfig',
          label: 'Ajustes'
        },
        {
          href: '/configuration/profile',
          icon: 'IconUser',
          label: 'Perfil'
        },
        {
          href: '/configuration/profile/security',
          icon: 'IconShield',
          label: 'Seguridad'
        }
      ]

      const result = getActiveNavigationItem(
        '/configuration/profile/security/password',
        items
      )

      expect(result?.label).toBe('Seguridad')
    })
  })

  // ==========================================
  // getNavigationItems
  // ==========================================

  describe('getNavigationItems', () => {
    const cases: Array<{
      access: NavigationAccess
      expected: string[]
    }> = [
      {
        access: {
          showDashboard: true,
          showSettings: true,
          showProfile: true
        },
        expected: [
          '/dashboard',
          '/configuration',
          '/configuration/profile'
        ]
      },
      {
        access: {
          showDashboard: true,
          showSettings: true,
          showProfile: false
        },
        expected: [
          '/dashboard',
          '/configuration'
        ]
      },
      {
        access: {
          showDashboard: true,
          showSettings: false,
          showProfile: true
        },
        expected: [
          '/dashboard',
          '/configuration/profile'
        ]
      },
      {
        access: {
          showDashboard: false,
          showSettings: true,
          showProfile: true
        },
        expected: [
          '/configuration',
          '/configuration/profile'
        ]
      },
      {
        access: {
          showDashboard: true,
          showSettings: false,
          showProfile: false
        },
        expected: ['/dashboard']
      },
      {
        access: {
          showDashboard: false,
          showSettings: true,
          showProfile: false
        },
        expected: ['/configuration']
      },
      {
        access: {
          showDashboard: false,
          showSettings: false,
          showProfile: true
        },
        expected: ['/configuration/profile']
      },
      {
        access: {
          showDashboard: false,
          showSettings: false,
          showProfile: false
        },
        expected: []
      }
    ]

    it.each(cases)(
      'should resolve navigation for $access',
      ({ access, expected }) => {
        const result = getNavigationItems(access)

        expect(
          result.map(item => item.href)
        ).toEqual(expected)
      }
    )

    it('should preserve the default navigation order', () => {
      const result = getNavigationItems({
        showDashboard: true,
        showSettings: true,
        showProfile: true
      })

      expect(result).toEqual(
        DEFAULT_NAVIGATION_ITEMS
      )
    })

    it('should not mutate the default navigation', () => {
      const original = [
        ...DEFAULT_NAVIGATION_ITEMS
      ]

      getNavigationItems({
        showDashboard: false,
        showSettings: false,
        showProfile: true
      })

      expect(
        DEFAULT_NAVIGATION_ITEMS
      ).toEqual(original)
    })

    it('should return a new array on every execution', () => {
      const access: NavigationAccess = {
        showDashboard: true,
        showSettings: true,
        showProfile: true
      }

      const first = getNavigationItems(access)
      const second = getNavigationItems(access)

      expect(first).toEqual(second)
      expect(first).not.toBe(second)
    })
  })

  // ==========================================
  // formatNavigationBadge
  // ==========================================

  describe('formatNavigationBadge', () => {
    it.each<[number | undefined, string | undefined]>([
      [undefined, undefined],
      [0, undefined],
      [-1, undefined],
      [-100, undefined],
      [0.1, undefined],
      [0.99, undefined],
      [NaN, undefined],
      [Infinity, undefined],
      [-Infinity, undefined],
      [1, '1'],
      [1.9, '1'],
      [2, '2'],
      [5, '5'],
      [10, '10'],
      [50, '50'],
      [99, '99'],
      [99.9, '99'],
      [100, '99+'],
      [101, '99+'],
      [1000, '99+'],
      [Number.MAX_SAFE_INTEGER, '99+']
    ])(
      'should format "%s" as "%s"',
      (value, expected) => {
        expect(
          formatNavigationBadge(value)
        ).toBe(expected)
      }
    )

    it('should respect the configured maximum', () => {
      expect(
        formatNavigationBadge(MAX_VISIBLE_BADGE_COUNT)
      ).toBe(String(MAX_VISIBLE_BADGE_COUNT))
    })

    it('should format values above the maximum', () => {
      expect(
        formatNavigationBadge(
          MAX_VISIBLE_BADGE_COUNT + 1
        )
      ).toBe(`${MAX_VISIBLE_BADGE_COUNT}+`)
    })

    it('should reject invalid runtime values', () => {
      const invalidValues = [
        null,
        '10',
        true,
        {},
        []
      ]

      invalidValues.forEach(value => {
        expect(
          formatNavigationBadge(
            value as unknown as number
          )
        ).toBeUndefined()
      })
    })
  })
})
