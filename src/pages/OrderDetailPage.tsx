import axios from 'axios'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { obtenerAlarmas, obtenerHistorialEstados, type HistorialEstadoOrden } from '../api/ordersApi'
import {
  activarOrden,
  cerrarOrden,
  obtenerDetalleOrden,
  obtenerHistoricoOrden,
  registrarPesajeFinal,
  registrarTara,
  type DetalleHistorico,
  type OrdenDetalle,
} from '../api/ordenDetalleApi'
import { AreaHeader } from '../components/AreaHeader'
import { EstadoBadge } from '../components/EstadoBadge'
import { ESTADO_LABELS } from '../domain/estados'
import { INTERVALO_POLLING_MS, usePolling } from '../hooks/usePolling'
import { mensajeDeErrorHttp } from '../utils/erroresApi'
import { ayudaDecimal, validarDecimal, validarEntero } from '../utils/validacion'
import {
  formatearCaudalKgH,
  formatearDensidad,
  formatearFecha,
  formatearFechaConMes,
  formatearPesoKg,
  formatearTemperaturaC,
} from '../utils/formato'
import './OrderDetailPage.css'

interface VolverState {
  volver?: string
}

/**
 * Detalle de una orden: datos asociados, progreso del circuito,
 * telemetría actual, histórico, alarmas y conciliación, más los
 * formularios de tara/activación/cierre/pesaje final (según estado,
 * ambos roles pueden operarlos - igual que el backend). La recepción
 * de una orden NUEVA vive aparte (NuevaOrdenPage, solo supervisor):
 * esta pantalla siempre parte de una orden que ya existe.
 *
 * Los hitos de "Progreso" (recepción/tara/activación/carga/cierre/
 * pesaje final) se derivan únicamente de las fechas reales que trae
 * el detalle - nunca se inventa un estado nuevo. Activación e inicio
 * de carga son hitos DENTRO del estado 2 (la orden sigue en estado 2
 * mientras pasan ambos); el estado real (1-4) se muestra aparte, con
 * EstadoBadge, para no confundir "paso del circuito" con "estado
 * persistido".
 */
export function OrderDetailPage() {
  const { orderNumber: orderNumberParam } = useParams<{ orderNumber: string }>()
  const location = useLocation()
  const volverA = (location.state as VolverState | null)?.volver ?? '/ordenes'
  const orderNumber = Number(orderNumberParam)
  const numeroValido = orderNumberParam !== undefined && orderNumberParam !== '' && !Number.isNaN(orderNumber)

  const [detalle, setDetalle] = useState<OrdenDetalle | null>(null)
  const [historico, setHistorico] = useState<DetalleHistorico[]>([])
  const [historialEstados, setHistorialEstados] = useState<HistorialEstadoOrden[]>([])
  const [alarmasPendientes, setAlarmasPendientes] = useState<number | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const abortRef = useRef<AbortController | null>(null)
  const mostrandoOrderNumberRef = useRef<number | null>(null)

  const cargar = useCallback(() => {
    if (!numeroValido) {
      setError('Número de orden inválido.')
      return Promise.resolve()
    }

    if (mostrandoOrderNumberRef.current !== orderNumber) {
      setDetalle(null)
      setHistorico([])
      setHistorialEstados([])
      setAlarmasPendientes(null)
    }

    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setLoading(true)
    setError(null)

    return Promise.all([
      obtenerDetalleOrden(orderNumber, controller.signal),
      obtenerHistoricoOrden(orderNumber, controller.signal),
      obtenerHistorialEstados(orderNumber, controller.signal),
      obtenerAlarmas(orderNumber, controller.signal),
    ])
      .then(([detalleNuevo, historicoNuevo, historialEstadosNuevo, alarmas]) => {
        mostrandoOrderNumberRef.current = orderNumber
        setDetalle(detalleNuevo)
        setHistorico(historicoNuevo)
        setHistorialEstados(historialEstadosNuevo)
        setAlarmasPendientes(alarmas.filter((a) => !a.aceptada).length)
      })
      .catch((err) => {
        if (axios.isCancel(err)) {
          return
        }
        setError(mensajeDeError(err, orderNumber))
      })
      .finally(() => {
        if (abortRef.current === controller) {
          setLoading(false)
        }
      })
  }, [orderNumber, numeroValido])

  useEffect(() => {
    cargar()
    return () => abortRef.current?.abort()
  }, [cargar])

  usePolling(cargar, INTERVALO_POLLING_MS)

  return (
    <>
      <AreaHeader
        area="Circuito de órdenes"
        ruta={[
          { etiqueta: 'Panel', to: '/panel' },
          { etiqueta: 'Órdenes', to: volverA },
          { etiqueta: numeroValido ? `Orden ${orderNumber}` : String(orderNumberParam) },
        ]}
      />
      <main className="detalle-page" id="contenido">
        <div className="detalle-header">
          <h1>Orden {numeroValido ? orderNumber : orderNumberParam}</h1>
          {detalle && <EstadoBadge estado={detalle.estado} />}
        </div>

        {loading && !detalle && <p className="detalle-cargando">Cargando…</p>}

        {error && (
          <p className="state-error" role="alert">
            {error}
          </p>
        )}

        {detalle && (
          <>
            <SeccionDatosAsociados detalle={detalle} />
            <SeccionProgreso detalle={detalle} />
            <SeccionHistorialEstados historial={historialEstados} />
            <SeccionTelemetria detalle={detalle} historico={historico} />
            <SeccionAlarmasYConciliacion orderNumber={orderNumber} estado={detalle.estado} pendientes={alarmasPendientes} />
            <SeccionAcciones detalle={detalle} onCambio={cargar} />
          </>
        )}
      </main>
    </>
  )
}

function SeccionDatosAsociados({ detalle }: { detalle: OrdenDetalle }) {
  return (
    <section className="detalle-bloque">
      <h2>Datos de la orden</h2>
      <div className="detalle-grid">
        <Dato etiqueta="Preset" valor={formatearPesoKg(detalle.presetKg)} />
        <Dato etiqueta="Fecha de carga prevista" valor={formatearFechaConMes(detalle.fechaCargaPrevista)} />
        <Dato
          etiqueta="Camión"
          valor={`${detalle.camion.patente} (${detalle.camion.externalCode}), capacidad ${formatearPesoKg(detalle.camion.capacidadKg ?? null)}`}
        />
        <Dato etiqueta="Chofer" valor={`${detalle.chofer.nombre} ${detalle.chofer.apellido} (${detalle.chofer.externalCode})`} />
        <Dato etiqueta="Cliente" valor={`${detalle.cliente.razonSocial} (${detalle.cliente.externalCode})`} />
        <Dato etiqueta="Producto" valor={`${detalle.producto.nombre} (${detalle.producto.externalCode})`} />
      </div>
    </section>
  )
}

function Dato({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <div className="detalle-dato">
      <span className="detalle-dato-etiqueta">{etiqueta}</span>
      <span className="detalle-dato-valor">{valor}</span>
    </div>
  )
}

/**
 * Hitos derivados de las fechas reales de la orden - ningún estado
 * nuevo, ningún dato inventado. Activación e "inicio de carga" quedan
 * agrupados bajo la misma etiqueta de estado 2 para que no se lean
 * como estados propios.
 */
function SeccionProgreso({ detalle }: { detalle: OrdenDetalle }) {
  const hitos: { etiqueta: string; fecha: string | null; grupo?: string }[] = [
    { etiqueta: 'Recepción', fecha: detalle.fechaRecepcion },
    { etiqueta: 'Tara', fecha: detalle.fechaTara },
    { etiqueta: 'Activación', fecha: detalle.fechaActivacion, grupo: 'Estado 2' },
    { etiqueta: 'Inicio de carga (primera lectura aceptada)', fecha: detalle.fechaInicioCarga, grupo: 'Estado 2' },
    { etiqueta: 'Cierre', fecha: detalle.fechaFinCarga },
    { etiqueta: 'Pesaje final', fecha: detalle.fechaPesajeFinal },
  ]
  return (
    <section className="detalle-bloque">
      <h2>Progreso del circuito</h2>
      <ol className="progreso-lista">
        {hitos.map((hito) => (
          <li key={hito.etiqueta} className={hito.fecha ? 'progreso-item progreso-item-cumplido' : 'progreso-item'}>
            <span className="progreso-etiqueta">
              {hito.etiqueta}
              {hito.grupo && <span className="progreso-grupo"> ({hito.grupo})</span>}
            </span>
            <span className="progreso-fecha">{hito.fecha ? formatearFecha(hito.fecha) : 'Pendiente'}</span>
          </li>
        ))}
      </ol>
    </section>
  )
}

/**
 * Historial REAL de transiciones de estado (TP21), ya auditado por el
 * backend en cada cambio (HistorialEstado) - no deriva nada de las
 * fechas de hito de OrdenDetalle, que ya se muestran aparte en
 * "Progreso del circuito". Siempre tiene al menos una fila (la
 * creación) para una orden que existe.
 */
function SeccionHistorialEstados({ historial }: { historial: HistorialEstadoOrden[] }) {
  return (
    <section className="detalle-bloque">
      <h2>Historial de estados</h2>
      {historial.length === 0 ? (
        <p className="state-empty">Sin historial disponible.</p>
      ) : (
        <div className="detalle-tabla-wrap">
          <table className="detalle-historico-tabla">
            <caption className="visually-hidden">Transiciones de estado registradas, de más antigua a más nueva</caption>
            <thead>
              <tr>
                <th>Estado nuevo</th>
                <th>Fecha/hora</th>
                <th>Usuario o proceso</th>
                <th>Observación</th>
              </tr>
            </thead>
            <tbody>
              {historial.map((fila, i) => (
                <tr key={i}>
                  <td>
                    {fila.estadoNuevo} - {ESTADO_LABELS[fila.estadoNuevo] ?? 'Desconocido'}
                  </td>
                  <td>{formatearFecha(fila.fechaHora)}</td>
                  <td>{fila.usuarioOProceso}</td>
                  <td>{fila.observacion ?? 'Sin observación'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

function SeccionTelemetria({ detalle, historico }: { detalle: OrdenDetalle; historico: DetalleHistorico[] }) {
  const sinLecturas = detalle.fechaUltimaLectura === null
  return (
    <section className="detalle-bloque">
      <h2>Telemetría</h2>
      {sinLecturas ? (
        <p className="state-empty">{mensajeEsperaTelemetria(detalle)}</p>
      ) : (
        <>
          <div className="detalle-grid">
            <Dato etiqueta="Masa acumulada" valor={formatearPesoKg(detalle.masaAcumuladaKg)} />
            <Dato etiqueta="Temperatura" valor={formatearTemperaturaC(detalle.temperaturaC)} />
            <Dato etiqueta="Densidad" valor={formatearDensidad(detalle.densidad)} />
            <Dato etiqueta="Caudal" valor={formatearCaudalKgH(detalle.caudalKgH)} />
          </div>
          <p className="detalle-ultima-actualizacion">
            Última actualización: {formatearFecha(detalle.fechaUltimaLectura)}
          </p>
        </>
      )}

      <h3 className="detalle-subtitulo">Histórico persistido</h3>
      <p className="detalle-nota">
        {detalle.detalleIntervaloSegundos === null
          ? 'Se persiste cada lectura aceptada.'
          : `Muestreado cada ${detalle.detalleIntervaloSegundos} segundos: no incluye todas las lecturas aceptadas, solo una por intervalo (el snapshot de arriba sí refleja siempre la última lectura real).`}
      </p>
      {historico.length === 0 ? (
        <p className="state-empty">Sin histórico persistido todavía.</p>
      ) : (
        <div className="detalle-tabla-wrap">
          <table className="detalle-historico-tabla">
            <caption className="visually-hidden">Histórico de telemetría persistido, de más antiguo a más nuevo</caption>
            <thead>
              <tr>
                <th>Fecha</th>
                <th className="num">Masa (kg)</th>
                <th className="num">Temperatura (°C)</th>
                <th className="num">Densidad (g/cm³)</th>
                <th className="num">Caudal (kg/h)</th>
              </tr>
            </thead>
            <tbody>
              {historico.map((fila, i) => (
                <tr key={i}>
                  <td>{formatearFecha(fila.fechaLectura)}</td>
                  <td className="num">{formatearPesoKg(fila.masaAcumuladaKg)}</td>
                  <td className="num">{formatearTemperaturaC(fila.temperaturaC)}</td>
                  <td className="num">{formatearDensidad(fila.densidad)}</td>
                  <td className="num">{formatearCaudalKgH(fila.caudalKgH)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

function SeccionAlarmasYConciliacion({
  orderNumber,
  estado,
  pendientes,
}: {
  orderNumber: number
  estado: number
  pendientes: number | null
}) {
  return (
    <section className="detalle-bloque">
      <h2>Alarmas y conciliación</h2>
      <p>
        <Link to={`/ordenes/${orderNumber}/alarmas`} className="btn-link">
          {pendientes === null ? 'Ver alarmas' : pendientes > 0 ? `Ver alarmas (${pendientes} pendientes)` : 'Ver alarmas (sin pendientes)'}
        </Link>
      </p>
      {estado === 4 ? (
        <p>
          <Link to={`/ordenes/${orderNumber}/conciliacion`} className="btn-link">
            Ver conciliación
          </Link>
        </p>
      ) : (
        <p className="detalle-nota">La conciliación está disponible una vez finalizada la orden (estado 4).</p>
      )}
    </section>
  )
}

/** Formularios del circuito, mostrados según el estado real de la orden. Ambos roles pueden operarlos (igual que el backend). */
function SeccionAcciones({ detalle, onCambio }: { detalle: OrdenDetalle; onCambio: () => void }) {
  const [taraKg, setTaraKg] = useState('')
  const [taraEnviando, setTaraEnviando] = useState(false)
  const [taraError, setTaraError] = useState<string | null>(null)
  const [claveReciente, setClaveReciente] = useState<number | null>(null)

  const [clave, setClave] = useState('')
  const [activando, setActivando] = useState(false)
  const [activacionError, setActivacionError] = useState<string | null>(null)

  const [cerrando, setCerrando] = useState(false)
  const [cierreError, setCierreError] = useState<string | null>(null)

  const [pesoBrutoKg, setPesoBrutoKg] = useState('')
  const [pesajeEnviando, setPesajeEnviando] = useState(false)
  const [pesajeError, setPesajeError] = useState<string | null>(null)

  const { orderNumber, estado, fechaActivacion, fechaUltimaLectura } = detalle

  function handleTara(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (taraEnviando) return
    const error = validarDecimal(taraKg, 'La tara', { enteros: 12, decimales: 3, mayorQueCero: true })
    if (error) {
      setTaraError(error)
      return
    }
    const valor = Number(taraKg)
    setTaraEnviando(true)
    setTaraError(null)
    registrarTara(orderNumber, valor)
      .then((resultado) => {
        // Clave efímera: solo en memoria de este componente, se muestra
        // una vez y nunca se guarda en el detalle ni se imprime en logs.
        setClaveReciente(resultado.claveActivacion)
        setClave(String(resultado.claveActivacion))
        setTaraKg('')
        onCambio()
      })
      .catch((err) => {
        setTaraError(mensajeDeErrorAccion(err))
        if (esConflicto(err)) onCambio()
      })
      .finally(() => setTaraEnviando(false))
  }

  function handleActivacion(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (activando) return
    const error = validarEntero(clave, 'La clave de activación', { minimo: 10000, maximo: 99999 })
    if (error) {
      setActivacionError(error)
      return
    }
    const valor = Number(clave)
    setActivando(true)
    setActivacionError(null)
    activarOrden(orderNumber, valor)
      .then(() => {
        setClaveReciente(null)
        setClave('')
        onCambio()
      })
      .catch((err) => {
        setActivacionError(mensajeDeErrorAccion(err))
        if (esConflicto(err)) onCambio()
      })
      .finally(() => setActivando(false))
  }

  function handleCierre() {
    if (cerrando) return
    setCerrando(true)
    setCierreError(null)
    cerrarOrden(orderNumber)
      .then(() => onCambio())
      .catch((err) => {
        setCierreError(mensajeDeErrorAccion(err))
        if (esConflicto(err)) onCambio()
      })
      .finally(() => setCerrando(false))
  }

  function handlePesajeFinal(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (pesajeEnviando) return
    const error = validarDecimal(pesoBrutoKg, 'El peso bruto', { enteros: 12, decimales: 3, mayorQueCero: true })
    if (error) {
      setPesajeError(error)
      return
    }
    const valor = Number(pesoBrutoKg)
    setPesajeEnviando(true)
    setPesajeError(null)
    registrarPesajeFinal(orderNumber, valor)
      .then(() => {
        setPesoBrutoKg('')
        onCambio()
      })
      .catch((err) => {
        setPesajeError(mensajeDeErrorAccion(err))
        if (esConflicto(err)) onCambio()
      })
      .finally(() => setPesajeEnviando(false))
  }

  const mostrarTara = estado === 1
  const mostrarActivacion = estado === 2 && fechaActivacion === null
  const mostrarCierre = estado === 2 && fechaActivacion !== null && fechaUltimaLectura !== null
  const mostrarPesajeFinal = estado === 3

  if (!mostrarTara && !mostrarActivacion && !mostrarCierre && !mostrarPesajeFinal) {
    return null
  }

  return (
    <section className="detalle-bloque">
      <h2>Acciones</h2>

      {mostrarTara && (
        <form className="detalle-form" onSubmit={handleTara} noValidate>
          <h3 className="detalle-subtitulo">Registrar tara</h3>
          <label htmlFor="taraKg">Tara (kg)</label>
          <input
            id="taraKg"
            type="number"
            step="0.001"
            value={taraKg}
            onChange={(e) => {
              setTaraKg(e.target.value)
              if (taraError) setTaraError(null)
            }}
            disabled={taraEnviando}
            aria-invalid={Boolean(taraError)}
            aria-describedby={taraError ? 'taraKg-ayuda taraKg-error' : 'taraKg-ayuda'}
          />
          <p className="form-campo-ayuda" id="taraKg-ayuda">
            {ayudaDecimal({ enteros: 12, decimales: 3, mayorQueCero: true })}
          </p>
          {taraError && (
            <p className="campo-error" id="taraKg-error" role="alert">
              {taraError}
            </p>
          )}
          <div className="form-acciones">
            <button type="submit" className="btn btn-primary" disabled={taraEnviando}>
              {taraEnviando ? 'Registrando…' : 'Registrar tara'}
            </button>
          </div>
        </form>
      )}

      {claveReciente !== null && mostrarActivacion && (
        <p className="state-success detalle-clave-aviso" role="status">
          Clave de activación generada: <strong>{claveReciente}</strong>. Anótela ahora - no se volverá a mostrar.
        </p>
      )}

      {mostrarActivacion && (
        <form className="detalle-form" onSubmit={handleActivacion} noValidate>
          <h3 className="detalle-subtitulo">Activar</h3>
          <label htmlFor="clave">Clave de activación</label>
          <input
            id="clave"
            type="number"
            value={clave}
            onChange={(e) => {
              setClave(e.target.value)
              if (activacionError) setActivacionError(null)
            }}
            disabled={activando}
            aria-invalid={Boolean(activacionError)}
            aria-describedby={activacionError ? 'clave-ayuda clave-error' : 'clave-ayuda'}
          />
          <p className="form-campo-ayuda" id="clave-ayuda">
            Número entero entre 10000 y 99999.
          </p>
          {activacionError && (
            <p className="campo-error" id="clave-error" role="alert">
              {activacionError}
            </p>
          )}
          <div className="form-acciones">
            <button type="submit" className="btn btn-primary" disabled={activando}>
              {activando ? 'Activando…' : 'Activar'}
            </button>
          </div>
        </form>
      )}

      {mostrarCierre && (
        <div className="detalle-form detalle-form-cierre">
          <h3 className="detalle-subtitulo">Cierre</h3>
          {cierreError && (
            <p className="state-error" role="alert">
              {cierreError}
            </p>
          )}
          <button type="button" className="btn btn-primary" disabled={cerrando} onClick={handleCierre}>
            {cerrando ? 'Cerrando…' : 'Cerrar carga'}
          </button>
        </div>
      )}

      {mostrarPesajeFinal && (
        <form className="detalle-form" onSubmit={handlePesajeFinal} noValidate>
          <h3 className="detalle-subtitulo">Pesaje final</h3>
          <label htmlFor="pesoBrutoKg">Peso bruto (kg)</label>
          <input
            id="pesoBrutoKg"
            type="number"
            step="0.001"
            value={pesoBrutoKg}
            onChange={(e) => {
              setPesoBrutoKg(e.target.value)
              if (pesajeError) setPesajeError(null)
            }}
            disabled={pesajeEnviando}
            aria-invalid={Boolean(pesajeError)}
            aria-describedby={pesajeError ? 'pesoBrutoKg-ayuda pesoBrutoKg-error' : 'pesoBrutoKg-ayuda'}
          />
          <p className="form-campo-ayuda" id="pesoBrutoKg-ayuda">
            {ayudaDecimal({ enteros: 12, decimales: 3, mayorQueCero: true })}
          </p>
          {pesajeError && (
            <p className="campo-error" id="pesoBrutoKg-error" role="alert">
              {pesajeError}
            </p>
          )}
          <div className="form-acciones">
            <button type="submit" className="btn btn-primary" disabled={pesajeEnviando}>
              {pesajeEnviando ? 'Registrando…' : 'Registrar pesaje final'}
            </button>
          </div>
        </form>
      )}
    </section>
  )
}

/**
 * Mensaje de espera según el estado real de la orden (antes era un
 * único texto genérico para "todavía sin lecturas", sin distinguir si
 * la orden ni siquiera estaba activada). Solo se usa en estado 1/2
 * sin lecturas: una orden en 3/4 ya tuvo al menos una lectura
 * aceptada (precondición del cierre, ver docs/contrato-f4-cierre.md),
 * por lo que ese caso no debería ocurrir en la práctica - se deja un
 * texto neutro para no ocultar un dato inesperado si pasara.
 */
function mensajeEsperaTelemetria(detalle: OrdenDetalle): string {
  if (detalle.estado === 1) {
    return 'Orden recibida. Pendiente de pesaje inicial (tara) para generar la clave de activación.'
  }
  if (detalle.estado === 2 && detalle.fechaActivacion === null) {
    return 'Tara registrada. Pendiente de activación con la clave generada.'
  }
  if (detalle.estado === 2) {
    return 'Orden activada. Esperando la primera lectura del equipo de medición.'
  }
  return 'Esta orden todavía no tiene ninguna lectura aceptada.'
}

function esConflicto(err: unknown): boolean {
  return axios.isAxiosError(err) && err.response?.status === 409
}

function mensajeDeErrorAccion(err: unknown): string {
  if (axios.isAxiosError(err) && err.response?.status === 409) {
    return `La orden ya cambió de estado (otro usuario pudo haber operado primero): ${mensajeDeErrorHttp(err)}`
  }
  if (axios.isAxiosError(err) && err.response?.status === 404) {
    return 'La orden ya no existe.'
  }
  return mensajeDeErrorHttp(err)
}

function mensajeDeError(err: unknown, orderNumber: number): string {
  if (axios.isAxiosError(err) && err.response?.status === 404) {
    return `No existe una orden con número ${orderNumber}.`
  }
  return mensajeDeErrorHttp(err)
}
