import { EmployeeProfile } from '@/container/management/components/employees/EmployeeProfile'

export const metadata = { title: 'Perfil del empleado' }

export default async function Page({ params }: { params: Promise<{ eId: string }> }) {
  const { eId } = await params
  return <EmployeeProfile eId={eId} />
}
