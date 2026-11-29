import type { FormEvent, ReactNode } from 'react'

export type Account = { name: string; role: 'admin' | 'member' | 'limited'; professional_id?: number }
export type Appointment = {
  id: number; starts_at: string; service_name: string; professional_name: string
  patient_name: string; patient_email?: string; patient_phone?: string; cancelled_at: string | null
}
export type CenterSettings = {
  name: string; description: string; opens_at: string; closes_at: string
  terms_text: string; terms_version: number
}
export type Service = { id: number; name: string; price_clp: number; duration_minutes: number }

export type LoginFormProps = {
  pending: boolean
  error: string
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
}

export type AgendaViewProps = {
  account: Account | null
  appointments: Appointment[] | null
  loadFailed: boolean
  leaving: boolean
  logoutFailed: boolean
  cancelling: number | null
  cancelError: string
  canCancel: boolean
  onLogout: () => void
  onCancel: (id: number) => void
  onReschedule?: (id: number) => void
  actionsDisabled?: boolean
  rescheduleEditor?: ReactNode
  rescheduleMessage?: string
  centerEditor?: ReactNode
  catalogEditor?: ReactNode
}
