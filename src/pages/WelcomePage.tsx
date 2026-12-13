import axios from 'axios'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Bar, BarChart, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import {
  obtenerOrdenesRecientes,
  obtenerResumenEstados,
  obtenerResumenTareas,
  type OrdenResumen,
  type ResumenEstados,
  type ResumenTareas,
} from '../api/ordersApi'
import { useAuth } from '../auth/useAuth'
import { AreaHeader } from '../components/AreaHeader'
import { EstadoBadge } from '../components/EstadoBadge'
import { ESTADOS, ESTADO_COLORS, ESTADO_LABELS } from '../domain/estados'
import { INTERVALO_POLLING_MS, usePolling } from '../hooks/usePolling'
import { mensajeDeErrorHttp } from '../utils/erroresApi'
import { calcularPorcentaje, formatearEta, formatearFecha, formatearFechaHora } from '../utils/formato'
import './WelcomePage.css'

const RECIENTES_LIMITE = 5

/**
 * Tarjetas de tareas pendientes (GET .../resumen-tareas): cada
 * categoria viene de los 4 estados existentes + fechaActivacion/
 * fechaInicioCarga, nunca de un estado nuevo. El listado actual solo
 * filtra por estado (no por esas fechas), asi que varias tarjetas
 * apuntan al mismo filtro de estado - el conteo mostrado es mas fino
 * que el filtro al que se navega, y eso se aclara en el panel.
 */
const TAREAS_PANEL: { clave: keyof ResumenTareas; etiqueta: string; href: string }[] = [
  { clave: 'pendientesTara', etiqueta: 'Recibidas: pendientes de tara', href: '/ordenes?estado=1' },
  { clave: 'pendientesActivacion', etiqueta: 'Tara registrada: pendientes de activación', href: '/ordenes?estado=2' },
  { clave: 'activadasSinLectura', etiqueta: 'Activadas: sin primera lectura aceptada', href: '/ordenes?estado=2' },
  { clave: 'conLecturasPendienteCierre', etiqueta: 'Con lecturas: pendientes de cierre', href: '/ordenes?estado=2' },
  { clave: 'pendientesPesajeFinal', etiqueta: 'Cerradas: pendientes de pesaje final', href: '/ordenes?estado=3' },
  { clave: 'finalizadas', etiqueta: 'Finalizadas: acceso a conciliación', href: '/ordenes?estado=4' },
]

/**
 * Inicio: resumen operativo real, con datos del backend
 * (totalElements de GET /api/v1/orders, nunca content.length ni una
 * descarga completa - ver obtenerResumenEstados/obtenerOrdenesRecientes
 * en ordersApi.ts). Se actualiza sola cada INTERVALO_POLLING_MS además
 * del botón manual - cargar() ya cancela la solicitud anterior antes
 * de iniciar una nueva, así que una respuesta vieja nunca pisa una más
 * reciente. Sin panel de alarmas todavia - queda para su propia unidad.
 */
export function WelcomePage() {
  const navigate = useNavigate()
  const { roles } = useAuth()
  const esSupervisor = roles.includes('ROLE_SUPERVISOR')

  const [resumen, setResumen] = useState<ResumenEstados | null>(null)
  const [tareas, setTareas] = useState<ResumenTareas | null>(null)
  const [recientes, setRecientes] = useState<OrdenResumen[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [actualizadoEn, setActualizadoEn] = useState<Date | null>(null)

  // Siempre hay como mucho una consulta en vuelo: tanto el ciclo de
  // polling (ver usePolling mas abajo) como un click en "Actualizar"
  // llaman a este mismo cargar(), que primero cancela lo que hubiera
  // quedado pendiente. Eso es lo que evita que una respuesta vieja
  // pise a una mas nueva en cualquiera de los dos casos.
  const abortRef = useRef<AbortController | null>(null)

  const cargar = useCallback((opts?: { silencioso?: boolean }) => {
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller

    // silencioso: igual criterio que OrdersListPage - el ciclo de
    // polling en segundo plano (ver usePolling mas abajo) nunca toca
    // `loading`, para que el boton "Actualizar" no parpadee solo cada
    // INTERVALO_POLLING_MS. La carga inicial y el click en
    // "Actualizar" siguen mostrando el mismo feedback de siempre.
    const silencioso = opts?.silencioso ?? false
    if (!silencioso) setLoading(true)
    setError(null)

    return Promise.all([
      obtenerResumenEstados(controller.signal),
      obtenerOrdenesRecientes(RECIENTES_LIMITE, controller.signal),
      obtenerResumenTareas(controller.signal),
    ])
      .then(([resumenNuevo, recientesNuevo, tareasNuevo]) => {
        setResumen(resumenNuevo)
        setRecientes(recientesNuevo)
        setTareas(tareasNuevo)
        setActualizadoEn(new Date())
      })
      .catch((err) => {
        if (axios.isCancel(err)) {
          return
        }
        // Una consulta fallida nunca completa el resumen con ceros: si
        // ya habia datos previos validos, se conservan en pantalla
        // (con el aviso de error arriba) en vez de borrarlos.
        setError(mensajeDeError(err))
      })
      .finally(() => {
        if (abortRef.current === controller && !silencioso) {
          setLoading(false)
        }
      })
  }, [])

  useEffect(() => {
    cargar()
    return () => abortRef.current?.abort()
  }, [cargar])

  usePolling(() => cargar({ silencioso: true }), INTERVALO_POLLING_MS)

  const total = resumen?.total ?? 0
  const datos = ESTADOS.map((estado) => {
    const cantidad = resumen?.porEstado[estado] ?? 0
    const porcentaje = calcularPorcentaje(cantidad, total)
    return {
      estado,
      etiqueta: ESTADO_LABELS[estado],
      cantidad,
      porcentaje,
      etiquetaValor: `${cantidad} (${porcentaje}%)`,
    }
  })

  return (
    <>
      <AreaHeader area="Circuito de órdenes" ruta={[{ etiqueta: 'Panel' }]} />
      <main className="welcome-page" id="contenido">
      <div className="welcome-header">
        <h1>Resumen de órdenes</h1>
        <div className="welcome-actions">
          {esSupervisor && (
            <Link to="/ordenes/nueva" className="btn btn-primary">
              + Nueva orden
            </Link>
          )}
          <button type="button" className="btn btn-secondary btn-ancho-estable" onClick={() => cargar()} disabled={loading}>
            {loading ? 'Actualizando…' : 'Actualizar'}
          </button>
          {/* Se renderiza siempre (no solo cuando hay actualizadoEn) para
              que el ancho de esta fila no salte al llegar la primera
              respuesta - antes de esa primera respuesta queda vacio. */}
          <span className="welcome-actualizado">
            {actualizadoEn ? `Actualizado: ${formatearFechaHora(actualizadoEn)}` : ''}
          </span>
        </div>
      </div>

      {!esSupervisor && (
        <p className="welcome-nota-rol">
          La recepción de órdenes nuevas es una tarea de supervisor. Como operador podés consultar, registrar tara,
          activar y seguir la carga de las órdenes existentes.
        </p>
      )}

      {error && (
        <p className="state-error" role="alert">
          {error}
        </p>
      )}

      {!loading && resumen && resumen.total === 0 && <p className="state-empty">No hay órdenes registradas todavía.</p>}

      {resumen && resumen.total > 0 && (
        <>
          <div className="welcome-cards">
            <Link to="/ordenes" className="welcome-card">
              <span className="welcome-card-valor">{resumen.total}</span>
              <span className="welcome-card-etiqueta">Total</span>
            </Link>
            {datos.map(({ estado, etiqueta, cantidad }) => (
              <Link
                key={estado}
                to={`/ordenes?estado=${estado}`}
                className="welcome-card"
                style={{ borderTopColor: ESTADO_COLORS[estado] }}
              >
                <span className="welcome-card-valor" style={{ color: ESTADO_COLORS[estado] }}>
                  {cantidad}
                </span>
                <span className="welcome-card-etiqueta">{etiqueta}</span>
              </Link>
            ))}
          </div>

          <div className="welcome-middle">
            <section className="welcome-panel welcome-panel-chart">
              <h2>Órdenes por estado</h2>
              <p className="welcome-panel-sub">Porcentaje sobre el total de órdenes ({resumen.total}).</p>
              <div
                className="welcome-chart"
                role="img"
                aria-label={`Órdenes por estado: ${datos.map((d) => `${d.etiqueta}, ${d.cantidad} (${d.porcentaje}%)`).join('; ')}.`}
              >
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={datos} layout="vertical" margin={{ top: 4, right: 68, bottom: 4, left: 4 }}>
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12 }} />
                    <YAxis type="category" dataKey="etiqueta" width={110} tick={{ fontSize: 12 }} />
                    <Tooltip
                      formatter={(value: number, _nombre, item) => [
                        `${value} de ${resumen.total} (${item.payload.porcentaje}%)`,
                        'Órdenes',
                      ]}
                      cursor={{ fill: 'var(--color-bg)' }}
                    />
                    <Bar
                      dataKey="cantidad"
                      radius={[0, 4, 4, 0]}
                      cursor="pointer"
                      // Se navega por indice sobre el mismo array "datos", no
                      // por el shape interno que recharts pasa al callback.
                      onClick={(_datoInterno, index) => navigate(`/ordenes?estado=${datos[index].estado}`)}
                    >
                      {datos.map((d) => (
                        <Cell key={d.estado} fill={ESTADO_COLORS[d.estado]} />
                      ))}
                      <LabelList dataKey="etiquetaValor" position="right" style={{ fontSize: 12, fill: 'var(--color-text-muted)' }} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="welcome-panel welcome-panel-pendientes">
              <h2>Tareas pendientes</h2>
              <p className="welcome-panel-sub">
                Cada tarjeta abre el listado filtrado por el estado correspondiente; el conteo distingue etapas
                dentro de un mismo estado según fecha de activación e inicio de carga.
              </p>
              {tareas ? (
                <ul className="welcome-pendientes">
                  {TAREAS_PANEL.map(({ clave, etiqueta, href }) => (
                    <li key={clave}>
                      <Link to={href} className="welcome-pendiente">
                        <span className="welcome-pendiente-valor">{tareas[clave]}</span>
                        <span className="welcome-pendiente-etiqueta">{etiqueta}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="state-empty">Cargando tareas…</p>
              )}
            </section>
          </div>

          <section className="welcome-panel">
            <h2>Lecturas más recientes</h2>
            {recientes.length === 0 ? (
              <p className="state-empty">Ninguna orden tiene lecturas registradas todavía.</p>
            ) : (
              <div className="welcome-recientes-wrap">
                <table className="welcome-recientes-table">
                  <caption className="visually-hidden">
                    Hasta {RECIENTES_LIMITE} órdenes con la lectura más reciente, de más nueva a más vieja
                  </caption>
                  <thead>
                    <tr>
                      <th>Orden</th>
                      <th>Patente</th>
                      <th>Estado</th>
                      <th>Última lectura</th>
                      <th>ETA</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recientes.map((orden) => (
                      <tr key={orden.orderNumber}>
                        <td>
                          <Link to={`/ordenes/${orden.orderNumber}`}>{orden.orderNumber}</Link>
                        </td>
                        <td>{orden.patenteCamion}</td>
                        <td>
                          <EstadoBadge estado={orden.estado} />
                        </td>
                        <td>{formatearFecha(orden.fechaUltimaLectura)}</td>
                        <td>{formatearEta(orden.estado, orden.etaMinutos)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
      </main>
    </>
  )
}

function mensajeDeError(err: unknown): string {
  return mensajeDeErrorHttp(err)
}
