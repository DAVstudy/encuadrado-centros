type Props = {
  ready: boolean; day: string; firstDate: string; lastDate: string; start: string
  slots: readonly string[] | null; availabilityError: boolean
  onDayChange: (day: string) => void
  onSlotChange: (slot: string) => void
  onRetry: () => void
}

export function BookingSchedule(props: Props) {
  return (
    <fieldset className="booking-step">
      <legend>2. Fecha y hora</legend>
      {!props.ready ? <p className="booking-hint">Primero elige un servicio y un profesional.</p> : <>
        <div className="booking-field">
          <label htmlFor="booking-date">Fecha</label>
          <input id="booking-date" type="date" required min={props.firstDate} max={props.lastDate}
            value={props.day} onChange={event => props.onDayChange(event.target.value)} />
        </div>
        {props.day && (props.availabilityError ? <p role="alert" className="booking-message">
          No se pudieron cargar los horarios disponibles.{' '}
          <button type="button" className="public-button public-button-secondary" onClick={props.onRetry}>Reintentar</button>
        </p> : props.slots === null ? <p role="status" className="booking-hint">Cargando horarios…</p>
          : !props.slots.length ? <p role="status" className="booking-hint">No hay horarios disponibles para este día.</p>
          : <fieldset className="booking-times">
            <legend>Hora</legend>
            <div className="booking-slot-grid">
              {props.slots.slice(0, 15).map(slot => <label className="booking-slot" key={slot}>
                <input type="radio" name="booking-time" required value={slot} checked={props.start === slot}
                  onChange={() => props.onSlotChange(slot)} />
                <span>{slot.slice(11)}</span>
              </label>)}
            </div>
            {props.slots.length > 15 && <details className="booking-more-slots">
              <summary>
                <span className="booking-more-label">Ver más horarios</span>
                <span className="booking-less-label">Ver menos</span>
              </summary>
              <div className="booking-slot-grid">
                {props.slots.slice(15).map(slot => <label className="booking-slot" key={slot}>
                  <input type="radio" name="booking-time" required value={slot} checked={props.start === slot}
                    onChange={() => props.onSlotChange(slot)} />
                  <span>{slot.slice(11)}</span>
                </label>)}
              </div>
            </details>}
          </fieldset>)}
      </>}
    </fieldset>
  )
}
