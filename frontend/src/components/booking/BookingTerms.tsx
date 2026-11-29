export function BookingTerms({ text, accepted, onChange }: {
  text: string; accepted: boolean; onChange: (accepted: boolean) => void
}) {
  return <section className="booking-terms" aria-labelledby="booking-terms-heading">
    <h2 id="booking-terms-heading">Términos y condiciones del centro</h2>
    <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{text}</p>
    <label><input type="checkbox" required checked={accepted}
      onChange={event => onChange(event.target.checked)} /> He leído y acepto los términos y condiciones del centro para reservar esta cita.</label>
  </section>
}
