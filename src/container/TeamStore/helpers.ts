import type { EmployeeMember } from 'npm-pkg-hook'

/** Members shown in "Mi equipo": everyone with access or a pending invitation, never the revoked ones. */
export const visibleTeam = (members: EmployeeMember[]): EmployeeMember[] =>
  members.filter(member => member.status !== 'REVOKED')

/** Two-letter avatar from the name ("Ana María" -> "AM"), or the e-mail, or "?". */
export const initialsOf = (member: Pick<EmployeeMember, 'name' | 'email'>): string => {
  const source = (member.name ?? '').trim() || (member.email ?? '').trim()
  if (source === '') {return '?'}
  const words = source.split(/[\s@._-]+/).filter(Boolean)
  const letters = words.length > 1 ? `${words[0][0]}${words[1][0]}` : source.slice(0, 2)
  return letters.toUpperCase()
}

/** Profile route of an employee. */
export const employeeProfileHref = (eId: string): string => `/management/employees/${encodeURIComponent(eId)}`
