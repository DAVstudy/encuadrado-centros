import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'

function App() {
  const [status, setStatus] = useState('Checking API…')

  useEffect(() => {
    async function checkApi() {
      try {
        const response = await fetch('/api/health')
        const healthy = response.ok && (await response.json())?.status === 'ok'
        setStatus(healthy ? 'API reachable' : 'API unavailable')
      } catch {
        setStatus('API unavailable')
      }
    }

    void checkApi()
  }, [])

  return (
    <main>
      <h1>Encuadrado Centros</h1>
      <p role="status">{status}</p>
    </main>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
