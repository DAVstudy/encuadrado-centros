import type { PublicProfileData } from '../public-profile/types'

export type BookingProfile = PublicProfileData & {
  first_date: string
  last_date: string
}
