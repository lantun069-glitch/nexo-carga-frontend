import axios from 'axios'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { obtenerAlarmas, obtenerHistorialEstados, type HistorialEstadoOrden } from '../api/ordersApi'
import {
  activarOrden,
  cerrarOrden,
  eliminarOrden,
  modificarOrden,
  obtenerDetalleOrden,
  obtenerHistoricoOrden,
  registrarPesajeFinal,
  registrarTara,
  type DetalleHistorico,
  type OrdenDetalle,
} from '../api/ordenDetalleApi'
import { AreaHeader } from '../components/AreaHeader'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { EstadoBadge } from '../components/EstadoBadge'
import { useAuth } from '../auth/useAuth'
import { ESTADO_LABELS } from '../domain/estados'
import { INTERVALO_POLLING_MS, usePolling } from '../hooks/usePolling'
import { erroresDeCampoPorNombre, mensajeDeErrorHttp } from '../utils/erroresApi'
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
  const navigate = useNavigate()
  const { roles } = useAuth()
  const esSupervisor = roles.includes('ROLE_SUPERVISOR')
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
            <SeccionDatosAsociados
              detalle={detalle}
              orderNumber={orderNumber}
              esSupervisor={esSupervisor}
              onCambio={cargar}
              onEliminada={() => navigate(volverA)}
            />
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

/**
 * Datos de recepción de la orden, más la ampliación del ABM (TP nuevo):
 * modificar (solo fechaCargaPrevista/presetKg, igual criterio que
 * OrdenModificacionRequest del backend) y eliminar, ambas exclusivas de
 * ROLE_SUPERVISOR y solo mientras la orden esté en estado 1 - camión/
 * chofer/cliente/producto no se editan acá (camión y chofer tienen su
 * propia gestión en /camiones y /choferes; cliente/producto quedan
 * fuera de esta ampliación).
 */
function SeccionDatosAsociados({
  detalle,
  orderNumber,
  esSupervisor,
  onCambio,
  onEliminada,
}: {
  detalle: OrdenDetalle
  orderNumber: number
  esSupervisor: boolean
  onCambio: () => void
  onEliminada: () => void
}) {
  const [editando, setEditando] = useState(false)
  const [confirmandoEliminacion, setConfirmandoEliminacion] = useState(false)
  const [eliminando, setEliminando] = useState(false)
  const [errorEliminacion, setErrorEliminacion] = useState<string | null>(null)
  const puedeModificar = esSupervisor && detalle.estado === 1

  function pedirEliminacion() {
    setErrorEliminacion(null)
    setConfirmandoEliminacion(true)
  }

  function cancelarEliminacion() {
    if (eliminando) return
    setConfirmandoEliminacion(false)
    setErrorEliminacion(null)
  }

  function confirmarEliminacion() {
    if (eliminando) return
    setEliminando(true)
    setErrorEliminacion(null)
    eliminarOrden(orderNumber)
      .then(() => onEliminada())
      .catch((err) => {
        setErrorEliminacion(mensajeDeErrorHttp(err))
        setEliminando(false)
      })
  }

  return (
    <section className="detalle-bloque">
      <div className="detalle-datos-header">
        <h2>Datos de la orden</h2>
        {puedeModificar && !editando && (
          <div className="detalle-datos-acciones">
            <button type="button" className="btn-link" onClick={() => setEditando(true)}>
              Editar
            </button>
            <button type="button" className="btn-link btn-link-peligro" onClick={pedirEliminacion}>
              Eliminar orden
            </button>
          </div>
        )}
      </div>

      <ConfirmDialog
        abierto={confirmandoEliminacion}
        titulo="¿Eliminar orden?"
        descripcion={`Se eliminará la orden ${orderNumber}.`}
        confirmando={eliminando}
        error={errorEliminacion}
        onConfirmar={confirmarEliminacion}
        onCancelar={cancelarEliminacion}
      />

      {editando ? (
        <FormularioModificarOrden
          detalle={detalle}
          orderNumber={orderNumber}
          onGuardado={() => {
            setEditando(false)
            onCambio()
          }}
          onCancelar={() => setEditando(false)}
        />
      ) : (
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
      )}
    </section>
  )
}

const HORAS_EDICION = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'))
const MINUTOS_EDICION = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'))

/**
 * Formulario de modificación de fechaCargaPrevista/presetKg (PUT
 * .../orders/{orderNumber}, ampliación del ABM). Precarga los valores
 * actuales de la orden. Hora con dos <select> (no <input type="time">),
 * mismo motivo que SelectorHora en NuevaOrdenPage: evita que el control
 * nativo muestre 12 h con AM/PM según el idioma del navegador.
 */
function FormularioModificarOrden({
  detalle,
  orderNumber,
  onGuardado,
  onCancelar,
}: {
  detalle: OrdenDetalle
  orderNumber: number
  onGuardado: () => void
  onCancelar: () => void
}) {
  const [fechaParte, horaParteInicial, minutoParteInicial] = partirFechaHora(detalle.fechaCargaPrevista)
  const [fecha, setFecha] = useState(fechaParte)
  const [horaParte, setHoraParte] = useState(horaParteInicial)
  const [minutoParte, setMinutoParte] = useState(minutoParteInicial)
  const [presetKg, setPresetKg] = useState(String(detalle.presetKg))
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [erroresCampo, setErroresCampo] = useState<Record<string, string>>({})

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (enviando) return
    const errores: Record<string, string> = {}
    if (!fecha || !horaParte || !minutoParte) errores.fecha = 'Complete la fecha y la hora.'
    const errorPreset = validarDecimal(presetKg, 'el preset', { enteros: 12, decimales: 3, mayorQueCero: true })
    if (errorPreset) errores.presetKg = errorPreset
    setErroresCampo(errores)
    if (Object.keys(errores).length > 0) return

    setEnviando(true)
    setError(null)
    modificarOrden(orderNumber, {
      fechaCargaPrevista: `${fecha}T${horaParte}:${minutoParte}`,
      presetKg: Number(presetKg),
    })
      .then(() => onGuardado())
      .catch((err) => {
        setErroresCampo(erroresDeCampoPorNombre(err))
        setError(mensajeDeErrorHttp(err))
      })
      .finally(() => setEnviando(false))
  }

  return (
    <form className="detalle-form" onSubmit={handleSubmit} noValidate aria-label="Editar datos de la orden">
      <fieldset className="asistente-fecha">
        <legend>Fecha y hora previstas de carga</legend>
        <div className="asistente-fecha-fila">
          <div className="form-campo">
            <label htmlFor="editar-orden-fecha">Fecha</label>
            <input
              id="editar-orden-fecha"
              type="date"
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
              disabled={enviando}
              aria-invalid={Boolean(erroresCampo.fecha)}
              aria-describedby={erroresCampo.fecha ? 'editar-orden-fecha-error' : undefined}
            />
          </div>
          <div className="form-campo">
            <label htmlFor="editar-orden-hora-h">Hora (0-23)</label>
            <select
              id="editar-orden-hora-h"
              value={horaParte}
              onChange={(e) => setHoraParte(e.target.value)}
              disabled={enviando}
            >
              <option value="">Elegir hora</option>
              {HORAS_EDICION.map((h) => (
                <option key={h} value={h}>
                  {h}
                </option>
              ))}
            </select>
          </div>
          <div className="form-campo">
            <label htmlFor="editar-orden-hora-m">Minuto (0-59)</label>
            <select
              id="editar-orden-hora-m"
              value={minutoParte}
              onChange={(e) => setMinutoParte(e.target.value)}
              disabled={enviando}
            >
              <option value="">Elegir minuto</option>
              {MINUTOS_EDICION.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
        </div>
        {erroresCampo.fecha && (
          <p className="campo-error" id="editar-orden-fecha-error" role="alert">
            {erroresCampo.fecha}
          </p>
        )}
      </fieldset>

      <div className="form-campo">
        <label htmlFor="editar-orden-preset">Cantidad prevista de carga (kg)</label>
        <input
          id="editar-orden-preset"
          type="number"
          step="0.001"
          value={presetKg}
          onChange={(e) => {
            setPresetKg(e.target.value)
            if (erroresCampo.presetKg) setErroresCampo((p) => ({ ...p, presetKg: '' }))
          }}
          disabled={enviando}
          aria-invalid={Boolean(erroresCampo.presetKg)}
          aria-describedby={erroresCampo.presetKg ? 'editar-orden-preset-ayuda editar-orden-preset-error' : 'editar-orden-preset-ayuda'}
        />
        <p className="form-campo-ayuda" id="editar-orden-preset-ayuda">
          {ayudaDecimal({ enteros: 12, decimales: 3, mayorQueCero: true })}
        </p>
        {erroresCampo.presetKg && (
          <p className="campo-error" id="editar-orden-preset-error" role="alert">
            {erroresCampo.presetKg}
          </p>
        )}
      </div>

      {error && (
        <p className="state-error" role="alert">
          {error}
        </p>
      )}

      <div className="form-acciones">
        <button type="submit" className="btn btn-primary" disabled={enviando}>
          {enviando ? 'Guardando…' : 'Guardar cambios'}
        </button>
        <button type="button" className="btn btn-secondary" onClick={onCancelar} disabled={enviando}>
          Cancelar
        </button>
      </div>
    </form>
  )
}

/** "yyyy-MM-ddTHH:mm[:ss...]" (contrato de fechaCargaPrevista, sin offset) a sus 3 partes para precargar el formulario. */
function partirFechaHora(fechaCargaPrevista: string): [string, string, string] {
  const [fecha, horaCompleta] = fechaCargaPrevista.split('T')
  const [hora, minuto] = (horaCompleta ?? '').split(':')
  return [fecha ?? '', hora ?? '', minuto ?? '']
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
