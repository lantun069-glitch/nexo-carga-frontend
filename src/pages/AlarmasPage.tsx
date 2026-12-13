import axios from 'axios'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { aceptarAlarma, obtenerAlarmas, type Alarma } from '../api/ordersApi'
import { AreaHeader } from '../components/AreaHeader'
import { INTERVALO_POLLING_MS, usePolling } from '../hooks/usePolling'
import { mensajeDeErrorHttp } from '../utils/erroresApi'
import { formatearFechaAlarma, formatearNumero } from '../utils/formato'
import './AlarmasPage.css'

interface VolverState {
  volver?: string
}

/**
 * Alarmas de temperatura de una orden: reutiliza GET/POST .../alarmas
 * existentes, sin cambios de backend ni de permisos. No depende del
 * estado de la orden (a diferencia de conciliación). "Volver a
 * órdenes" usa el mismo patrón que ConciliacionPage. Se actualiza
 * sola cada INTERVALO_POLLING_MS (una alarma nueva o aceptada por
 * otro usuario se refleja sin recargar) - el texto que esté
 * escribiendo el usuario en una observación no se toca, porque vive
 * en `observaciones` (por id de alarma), no en la lista que trae
 * cada actualización.
 */
export function AlarmasPage() {
  const { orderNumber: orderNumberParam } = useParams<{ orderNumber: string }>()
  const location = useLocation()
  const volverA = (location.state as VolverState | null)?.volver ?? '/ordenes'

  const orderNumber = Number(orderNumberParam)
  const numeroValido = orderNumberParam !== undefined && orderNumberParam !== '' && !Number.isNaN(orderNumber)

  const [alarmas, setAlarmas] = useState<Alarma[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // aviso: conflicto de estado ya resuelto (la alarma quedo aceptada
  // igual, solo que por otra persona) - informativo, no una falla.
  // errorAceptar: la aceptacion realmente no se pudo completar (red,
  // permiso, etc.) - un error real, se mantiene visible hasta que se
  // reintente o se resuelva, nunca por un temporizador.
  const [aviso, setAviso] = useState<string | null>(null)
  const [errorAceptar, setErrorAceptar] = useState<string | null>(null)

  // Id de la alarma que se está aceptando ahora mismo (deshabilita
  // solo ese botón, no toda la pantalla) y texto de observación por
  // alarma pendiente - se conserva si la aceptación falla.
  const [enviando, setEnviando] = useState<number | null>(null)
  const [observaciones, setObservaciones] = useState<Record<number, string>>({})

  const abortRef = useRef<AbortController | null>(null)

  // Número de orden de las alarmas que están en pantalla ahora mismo
  // (no el de la ruta actual: ver más abajo). Distingue "cambié de
  // orden" de "esta misma orden se está refrescando sola" - solo en
  // el primer caso hay que limpiar antes de pedir de nuevo; en el
  // segundo, limpiar en cada ciclo de polling (ver usePolling) haría
  // parpadear la lista vacía cada pocos segundos sin motivo.
  const mostrandoOrderNumberRef = useRef<number | null>(null)

  const cargar = useCallback((opts?: { silencioso?: boolean }) => {
    if (!numeroValido) {
      setAlarmas([])
      setError('Número de orden inválido.')
      return Promise.resolve()
    }

    if (mostrandoOrderNumberRef.current !== orderNumber) {
      setAlarmas([])
    }

    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    // silencioso: mismo criterio que OrdersListPage/WelcomePage - el
    // ciclo de polling en segundo plano nunca toca `loading`, para que
    // "Cargando…" no aparezca y desaparezca solo cada
    // INTERVALO_POLLING_MS una vez que la lista ya se mostró.
    const silencioso = opts?.silencioso ?? false
    if (!silencioso) setLoading(true)
    setError(null)

    return obtenerAlarmas(orderNumber, controller.signal)
      .then((nuevasAlarmas) => {
        mostrandoOrderNumberRef.current = orderNumber
        setAlarmas(nuevasAlarmas)
      })
      .catch((err) => {
        if (axios.isCancel(err)) {
          return
        }
        setError(mensajeDeError(err, orderNumber))
      })
      .finally(() => {
        if (abortRef.current === controller && !silencioso) {
          setLoading(false)
        }
      })
  }, [orderNumber, numeroValido])

  useEffect(() => {
    cargar()
    return () => abortRef.current?.abort()
  }, [cargar])

  usePolling(() => cargar({ silencioso: true }), INTERVALO_POLLING_MS)

  function handleAceptar(idAlarma: number) {
    if (enviando !== null) return
    setEnviando(idAlarma)
    setAviso(null)
    setErrorAceptar(null)
    const observacion = observaciones[idAlarma] ?? ''

    aceptarAlarma(orderNumber, idAlarma, observacion)
      .then((actualizada) => {
        // Cancela una consulta de refresco que haya quedado en vuelo
        // desde antes de esta aceptación: si llegara después y
        // todavía mostrara la alarma como pendiente, pisaría este
        // resultado recién confirmado por el servidor. El próximo
        // ciclo de polling ya trae el estado real de todas formas.
        abortRef.current?.abort()
        setAlarmas((prev) => prev.map((a) => (a.id === idAlarma ? actualizada : a)))
        setObservaciones((prev) => {
          const resto = { ...prev }
          delete resto[idAlarma]
          return resto
        })
      })
      .catch((err) => {
        if (axios.isAxiosError(err) && err.response?.status === 409) {
          // Ya fue aceptada (ej. por otro usuario) - no hay un GET
          // individual de esta alarma: se informa y se recarga la
          // lista completa con el mismo GET de siempre. No es un
          // error real (la alarma terminó aceptada de todos modos).
          setAviso(`La alarma ${idAlarma} ya había sido aceptada por otra persona; se actualizó la lista.`)
          cargar()
          return
        }
        // La observación escrita se conserva (no se toca el estado de
        // observaciones) para que el usuario no tenga que reescribirla
        // ni perder los demás datos de la pantalla.
        setErrorAceptar(mensajeDeError(err, orderNumber))
      })
      .finally(() => {
        setEnviando(null)
      })
  }

  const pendientes = alarmas.filter((a) => !a.aceptada)
  const aceptadas = alarmas.filter((a) => a.aceptada)

  return (
    <>
      <AreaHeader
        area="Circuito de órdenes"
        ruta={[
          { etiqueta: 'Panel', to: '/panel' },
          { etiqueta: 'Órdenes', to: '/ordenes' },
          { etiqueta: numeroValido ? `Orden ${orderNumber}` : String(orderNumberParam), to: numeroValido ? `/ordenes/${orderNumber}` : undefined },
          { etiqueta: 'Alarmas' },
        ]}
      />
    <main className="alarmas-page" id="contenido">
      <div className="alarmas-header">
        <Link to={volverA} className="btn-link alarmas-volver">
          ← Volver a órdenes
        </Link>
        <h1>Alarmas — Orden {numeroValido ? orderNumber : orderNumberParam}</h1>
      </div>

      {loading && <p className="alarmas-cargando">Cargando…</p>}

      {error && (
        <p className="state-error" role="alert">
          {error}
        </p>
      )}

      {aviso && (
        <p className="state-info" role="status">
          {aviso}
        </p>
      )}

      {errorAceptar && (
        <p className="state-error" role="alert">
          {errorAceptar}
        </p>
      )}

      {!loading && !error && alarmas.length === 0 && (
        <p className="state-empty">Esta orden no tiene alarmas de temperatura registradas.</p>
      )}

      {!error && alarmas.length > 0 && (
        <>
          <section className="alarmas-bloque">
            <h2>Pendientes</h2>
            {pendientes.length === 0 ? (
              <p className="alarmas-nota">Sin alarmas pendientes.</p>
            ) : (
              <ul className="alarmas-lista">
                {pendientes.map((alarma) => (
                  <li key={alarma.id} className="alarmas-item">
                    <div className="alarmas-item-datos">
                      <span className="alarmas-item-temp">{formatearNumero(alarma.temperaturaC)} °C</span>
                      <span className="alarmas-item-detalle">
                        Umbral aplicado: {formatearNumero(alarma.umbralAplicado)} °C — Disparada:{' '}
                        {formatearFechaAlarma(alarma.fechaDisparo)}
                      </span>
                    </div>
                    <div className="alarmas-item-accion">
                      <label htmlFor={`observacion-${alarma.id}`} className="alarmas-label">
                        Observación (opcional, hasta 500 caracteres)
                      </label>
                      <textarea
                        id={`observacion-${alarma.id}`}
                        maxLength={500}
                        rows={2}
                        value={observaciones[alarma.id] ?? ''}
                        disabled={enviando === alarma.id}
                        onChange={(e) =>
                          setObservaciones((prev) => ({ ...prev, [alarma.id]: e.target.value }))
                        }
                      />
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={enviando === alarma.id}
                        onClick={() => handleAceptar(alarma.id)}
                      >
                        {enviando === alarma.id ? 'Aceptando…' : 'Aceptar'}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="alarmas-bloque">
            <h2>Aceptadas</h2>
            {aceptadas.length === 0 ? (
              <p className="alarmas-nota">Sin alarmas aceptadas todavía.</p>
            ) : (
              <ul className="alarmas-lista">
                {aceptadas.map((alarma) => (
                  <li key={alarma.id} className="alarmas-item alarmas-item-aceptada">
                    <div className="alarmas-item-datos">
                      <span className="alarmas-item-temp">{formatearNumero(alarma.temperaturaC)} °C</span>
                      <span className="alarmas-item-detalle">
                        Umbral aplicado: {formatearNumero(alarma.umbralAplicado)} °C — Disparada:{' '}
                        {formatearFechaAlarma(alarma.fechaDisparo)}
                      </span>
                      <span className="alarmas-item-detalle">
                        Aceptada por {alarma.usuarioAceptacion ?? 'Sin datos'} el{' '}
                        {formatearFechaAlarma(alarma.fechaAceptacion)}
                      </span>
                      <span className="alarmas-item-detalle">Observación: {alarma.observacion ?? 'Sin observación'}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </main>
    </>
  )
}

function mensajeDeError(err: unknown, orderNumber: number): string {
  if (axios.isAxiosError(err) && err.response?.status === 404) {
    return `No existe una orden con número ${orderNumber}, o la alarma ya no existe.`
  }
  return mensajeDeErrorHttp(err)
}
