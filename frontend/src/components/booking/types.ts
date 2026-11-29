import type { PublicProfileData } from '../public-profile/types'

export type BookingProfile = PublicProfileData & {
  first_date: string
  last_date: string
  terms_text: string
  terms_version: number
}

export type BookingEntry = 'service' | 'professional'
export type PatientContact = {
  patient_rut: string; patient_name: string; patient_email: string; patient_phone: string
}
