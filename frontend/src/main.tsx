import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Agenda, Login } from './components/panel/Panel'
import { PublicProfile } from './components/public-profile/PublicProfile'
import { BookingPage } from './components/booking/BookingPage'
import type { BookingProfile } from './components/booking/types'
import { publicCenterApi, bookingPath, clp } from './lib/public-center'
import './components/public-profile/public-profile.css'
import './components/booking/booking.css'
import './components/panel/panel.css'

function App({ booking = false, search = '' }: { booking?: boolean; search?: string }) {
  const [profile, setProfile] = useState<BookingProfile | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    void fetch(publicCenterApi).then(async response => {
      if (!response.ok) throw new Error('Profile request failed')
      setProfile(await response.json())
    }).catch(() => setFailed(true))
  }, [])

  return booking
    ? <BookingPage profile={profile} failed={failed} search={search} />
    : <PublicProfile profile={profile} failed={failed} formatPrice={price => clp.format(price)} />
}

const path = window.location.pathname.replace(/\/$/, '')
createRoot(document.getElementById('root')!).render(
  path === '/agenda' ? <Agenda /> : path === '/iniciar-sesion' ? <Login />
    : <App booking={path === bookingPath} search={window.location.search} />,
)
