'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Icon, Text } from 'pkg-components'

import styles from './styles.module.css'

const navLinks = [
  { href: '/dashboard', icon: 'home', label: 'Inicio' },
  { href: '/configuration', icon: 'IconConfig', label: 'Ajustes' },
  { href: '/configuration/profile', icon: 'IconUser', label: 'Perfil' }
]

export const Footer = () => {
  const pathname = usePathname() ?? ''
  // Most specific match wins: /configuration/profile → Perfil, other
  // /configuration/* → Ajustes.
  const activeHref = navLinks
    .map(({ href }) => href)
    .filter(href => pathname === href || pathname.startsWith(`${href}/`))
    .sort((a, b) => b.length - a.length)[0]

  return (
    <nav aria-label='Navegación principal' className={styles.footer}>
      {navLinks.map(({ href, icon, label }) => {
        const active = href === activeHref
        return (
          <Link
            aria-current={active ? 'page' : undefined}
            className={`${styles.anchor} ${active ? styles.active : ''}`}
            href={href}
            key={href}
          >
            <Icon icon={icon} size={20} />
            <Text>
              {label}
            </Text>
          </Link>
        )
      })}
    </nav>
  )
}
