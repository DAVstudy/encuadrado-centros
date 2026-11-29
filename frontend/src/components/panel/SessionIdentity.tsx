import type { Account } from './types'
import { ProfessionalAvatar } from '../shared/ProfessionalAvatar'

const roleLabels = { admin: 'Administrador', member: 'Miembro', limited: 'Limitado' }

export function SessionIdentity({ account }: { account: Account }) {
  return <div className="staff-identity">
    <ProfessionalAvatar id={account.professional_id} name={account.name} className="staff-avatar" />
    <div><strong>{account.name}</strong><span>Rol: {roleLabels[account.role]}{account.role === 'limited' && ' (solo lectura)'}</span></div>
  </div>
}
