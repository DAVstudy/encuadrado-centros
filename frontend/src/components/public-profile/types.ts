export type PublicProfileData = {
  name: string; description: string; opens_at: string; closes_at: string
  services: { id: number; name: string; price_clp: number; duration_minutes: number }[]
  professionals: { id: number; name: string }[]
}
