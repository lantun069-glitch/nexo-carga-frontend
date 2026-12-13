import axios from 'axios'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { listarOrdenes, type OrdenResumen } from '../api/ordersApi'
import { useAuth } from '../auth/useAuth'
import { AreaHeader } from '../components/AreaHeader'
import { EstadoBadge } from '../components/EstadoBadge'
import { ESTADO_LABELS } from '../domain/estados'
import { INTERVALO_POLLING_MS, usePolling } from '../hooks/usePolling'
import { mensajeDeErrorHttp } from '../utils/erroresApi'
import { formatearDensidad, formatearEta, formatearFecha, formatearNumero, formatearTranscurrido } from '../utils/formato'
import './OrdersListPage.css'

/**
 * Campos de ordenamiento admitidos (TP31, F7) en la pestaña En curso:
 * misma lista cerrada que CAMPOS_ORDENABLES en OrdenBusiness.listarOrdenes
 * del backend - un valor fuera de esta lista ya no llega a pedirse, pero
 * el backend la vuelve a validar igual (nunca confiar solo en el cliente).
 *
 * `clase` fija la alineación de este encabezado para que coincida con
 * sus celdas (identificadores/texto a la izquierda por default, sin
 * clase; `num` a la derecha; `centro` centrado) - ver OrdersListPage.css.
 */
const CAMPOS_ORDENABLES: { campo: string; etiqueta: string; clase?: string }[] = [
  { campo: 'orderNumber', etiqueta: 'Orden' },
  { campo: 'estado', etiqueta: 'Estado', clase: 'centro' },
  { campo: 'presetKg', etiqueta: 'Preset (kg)', clase: 'num' },
  { campo: 'masaAcumuladaKg', etiqueta: 'Masa acumulada (kg)', clase: 'num' },
  { campo: 'fechaUltimaLectura', etiqueta: 'Última lectura' },
]

const SIZE_DEFAULT = 20

type Direccion = 'asc' | 'desc'
type Pestania = 'en-curso' | 'historial'

/**
 * Listado de órdenes en dos pestañas: En curso (estados 1-3, monitoreo
 * con telemetría/ETA/tiempo transcurrido) e Historial (estado 4,
 * búsqueda y rango de fecha de finalización). Reutilizan el mismo
 * endpoint GET /api/v1/orders - no hay una segunda tabla ni una copia
 * de órdenes; "estados"/"buscar"/"finalizadaDesde"/"finalizadaHasta"
 * son parámetros nuevos del mismo listado paginado de siempre. La
 * pestaña activa vive en la URL (?tab=historial) solo para que un
 * enlace "volver" desde el detalle/alarmas/conciliación pueda
 * reabrirla en la pestaña correcta - no se sincroniza en cada cambio
 * de filtro (mismo criterio que ya usaba este archivo para estado/
 * page/sort: se lee una vez al montar, y se reconstruye a mano en
 * construirUrlListado/construirUrlHistorial para los enlaces "volver").
 */
export function OrdersListPage() {
  const { roles } = useAuth()
  const esSupervisor = roles.includes('ROLE_SUPERVISOR')
  const [searchParams, setSearchParams] = useSearchParams()
  const [pestania, setPestania] = useState<Pestania>(() => (searchParams.get('tab') === 'historial' ? 'historial' : 'en-curso'))

  function cambiarPestania(nueva: Pestania) {
    setPestania(nueva)
    const params = new URLSearchParams()
    if (nueva === 'historial') params.set('tab', 'historial')
    setSearchParams(params, { replace: true })
  }

  return (
    <>
      <AreaHeader area="Circuito de órdenes" ruta={[{ etiqueta: 'Panel', to: '/panel' }, { etiqueta: 'Órdenes' }]} />
      <main className="orders-list-page" id="contenido">
        <div className="orders-page-header">
          <h1>Órdenes</h1>
          {esSupervisor && (
            <Link to="/ordenes/nueva" className="btn btn-primary">
              + Nueva orden
            </Link>
          )}
        </div>

        <div className="orders-tabs" role="tablist" aria-label="Vista de órdenes">
          <button
            type="button"
            role="tab"
            id="tab-en-curso"
            aria-selected={pestania === 'en-curso'}
            aria-controls="panel-en-curso"
            className={pestania === 'en-curso' ? 'orders-tab orders-tab-activa' : 'orders-tab'}
            onClick={() => cambiarPestania('en-curso')}
          >
            En curso
          </button>
          <button
            type="button"
            role="tab"
            id="tab-historial"
            aria-selected={pestania === 'historial'}
            aria-controls="panel-historial"
            className={pestania === 'historial' ? 'orders-tab orders-tab-activa' : 'orders-tab'}
            onClick={() => cambiarPestania('historial')}
          >
            Historial
          </button>
        </div>

        {pestania === 'en-curso' ? (
          <div role="tabpanel" id="panel-en-curso" aria-labelledby="tab-en-curso">
            <OrdenesEnCursoTab />
          </div>
        ) : (
          <div role="tabpanel" id="panel-historial" aria-labelledby="tab-historial">
            <HistorialTab />
          </div>
        )}
      </main>
    </>
  )
}

/** Estados que se consideran "en curso": todo lo que todavía no finalizó (TP22-TP35, alcance de este reparto). */
const ESTADOS_EN_CURSO = [1, 2, 3] as const

/**
 * Pestaña En curso: mismo contenido que tenía esta pantalla antes de
 * dividirse en pestañas (monitoreo con telemetría, ETA y tiempo
 * transcurrido), restringido a los estados 1-3 - una orden finalizada
 * (estado 4) ya no aparece aquí, se consulta en Historial. El filtro
 * "Estado" de este formulario nunca ofrece la opción 4.
 */
function OrdenesEnCursoTab() {
  const [searchParams] = useSearchParams()
  const [estadoFiltro, setEstadoFiltro] = useState<string>(() => {
    const desdeUrl = searchParams.get('estado')
    return desdeUrl !== null && ESTADOS_EN_CURSO.some((e) => String(e) === desdeUrl) ? desdeUrl : ''
  })
  const [page, setPage] = useState<number>(() => {
    const desdeUrl = Number(searchParams.get('page'))
    return Number.isInteger(desdeUrl) && desdeUrl >= 0 ? desdeUrl : 0
  })
  const [sortCampo, setSortCampo] = useState<string>(() => {
    const campo = searchParams.get('sort')?.split(',')[0]
    return campo && CAMPOS_ORDENABLES.some((c) => c.campo === campo) ? campo : 'orderNumber'
  })
  const [sortDireccion, setSortDireccion] = useState<Direccion>(() => {
    return searchParams.get('sort')?.split(',')[1] === 'desc' ? 'desc' : 'asc'
  })

  const [content, setContent] = useState<OrdenResumen[]>([])
  const [totalPages, setTotalPages] = useState(0)
  const [totalElements, setTotalElements] = useState(0)
  const [loading, setLoading] = useState(false)
  const [avisoActualizacion, setAvisoActualizacion] = useState('')
  const [error, setError] = useState<string | null>(null)

  const abortRef = useRef<AbortController | null>(null)

  // TP33: tick de 1 segundo solo para forzar el re-render del contador
  // de tiempo transcurrido (formatearTranscurrido calcula contra
  // Date.now() en cada render). No dispara ninguna solicitud de red ni
  // modifica el contenido de la tabla.
  const [, setTick] = useState(0)
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 1000)
    return () => clearInterval(id)
  }, [])

  const cargar = useCallback((opts?: { silencioso?: boolean }) => {
    // Cancela la solicitud anterior si todavia esta en vuelo: cubre
    // tanto un cambio de filtro/pagina/orden como un ciclo de polling
    // que todavia no habia terminado (ver usePolling mas abajo) -
    // en los dos casos, lo que importa es que la respuesta que
    // termine ganando sea siempre la de la solicitud mas reciente.
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller

    // silencioso: el ciclo de polling en segundo plano (ver usePolling
    // mas abajo) nunca toca `loading` - si lo hiciera, el boton
    // "Actualizar" y los controles deshabilitados por `loading`
    // parpadearian solos cada INTERVALO_POLLING_MS. Una carga inicial,
    // un cambio de filtro/pagina/orden o un click en "Actualizar" sí
    // son carga/actualización "visibles" y mantienen el comportamiento
    // de siempre.
    const silencioso = opts?.silencioso ?? false
    if (!silencioso) setLoading(true)
    setError(null)

    // Siempre se filtra por estados (nunca "todas las ordenes", que
    // incluiria finalizadas): "Todas" en este formulario significa
    // 1,2,3; un estado puntual (1/2/3) se envia igual como lista de un
    // elemento, el backend acepta ambas formas igual.
    const estados = estadoFiltro === '' ? ESTADOS_EN_CURSO.join(',') : estadoFiltro
    return listarOrdenes(
      { estados, page, size: SIZE_DEFAULT, sort: `${sortCampo},${sortDireccion}` },
      controller.signal,
    )
      .then((listado) => {
        setContent(listado.content)
        setTotalPages(listado.totalPages)
        setTotalElements(listado.totalElements)
      })
      .catch((err) => {
        if (axios.isCancel(err)) {
          return
        }
        setError(mensajeDeError(err))
      })
      .finally(() => {
        if (abortRef.current === controller && !silencioso) {
          setLoading(false)
        }
      })
  }, [estadoFiltro, page, sortCampo, sortDireccion])

  useEffect(() => {
    cargar()
    return () => abortRef.current?.abort()
  }, [cargar])

  usePolling(() => cargar({ silencioso: true }), INTERVALO_POLLING_MS)

  function handleEstadoChange(nuevoEstado: string) {
    setEstadoFiltro(nuevoEstado)
    setPage(0) // cambiar el filtro reinicia la pagina
  }

  function handleOrdenarPor(campo: string) {
    if (campo === sortCampo) {
      setSortDireccion((dir) => (dir === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortCampo(campo)
      setSortDireccion('asc')
    }
    setPage(0)
  }

  /**
   * URL de esta pestaña con el filtro/página/orden actuales (TP35): se
   * pasa como estado de navegación al abrir el detalle/una alarma/una
   * conciliación, para que "volver" no pierda con qué se llegó hasta
   * ahí.
   */
  function construirUrlListado(): string {
    const params = new URLSearchParams()
    if (estadoFiltro !== '') {
      params.set('estado', estadoFiltro)
    }
    if (page > 0) {
      params.set('page', String(page))
    }
    if (sortCampo !== 'orderNumber' || sortDireccion !== 'asc') {
      params.set('sort', `${sortCampo},${sortDireccion}`)
    }
    const query = params.toString()
    return query ? `/ordenes?${query}` : '/ordenes'
  }

  return (
    <>
      <div className="orders-toolbar">
        <div className="orders-filtro">
          <label htmlFor="filtro-estado">Estado</label>
          <select id="filtro-estado" value={estadoFiltro} onChange={(e) => handleEstadoChange(e.target.value)}>
            <option value="">Todas (1-3)</option>
            {ESTADOS_EN_CURSO.map((valor) => (
              <option key={valor} value={valor}>
                {valor} - {ESTADO_LABELS[valor]}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          className="btn btn-secondary btn-ancho-estable"
          onClick={() => {
            setAvisoActualizacion('Actualizando la lista de órdenes…')
            cargar().then(() => setAvisoActualizacion('Lista de órdenes actualizada.'))
          }}
          disabled={loading}
        >
          {loading ? 'Actualizando…' : 'Actualizar'}
        </button>

        {/* Solo se anuncia la actualizacion manual (boton de arriba), nunca
            el ciclo de polling en segundo plano - evita que un lector de
            pantalla repita este aviso cada pocos segundos sin que el
            usuario haya pedido nada. */}
        <span className="visually-hidden" role="status" aria-live="polite">
          {avisoActualizacion}
        </span>
      </div>

      {error && (
        <p className="orders-error" role="alert">
          {error}
        </p>
      )}

      {!error && !loading && content.length === 0 && (
        <p className="orders-empty">No hay órdenes en curso para mostrar.</p>
      )}

      {content.length > 0 && (
        <div className="orders-table-wrap" aria-busy={loading}>
          <table className="orders-table">
            <caption className="visually-hidden">Órdenes en curso (estados 1 a 3), paginado y filtrable</caption>
            <thead>
              <tr>
                {CAMPOS_ORDENABLES.map(({ campo, etiqueta, clase }) => (
                  <th
                    key={campo}
                    className={clase}
                    aria-sort={sortCampo === campo ? (sortDireccion === 'asc' ? 'ascending' : 'descending') : 'none'}
                  >
                    <button type="button" className="orders-sort-button" onClick={() => handleOrdenarPor(campo)}>
                      {etiqueta}
                      {sortCampo === campo ? (sortDireccion === 'asc' ? ' ▲' : ' ▼') : ''}
                    </button>
                  </th>
                ))}
                <th>Patente</th>
                <th className="num">Temperatura (°C)</th>
                <th className="num">Densidad (g/cm³)</th>
                <th className="num">Caudal (kg/h)</th>
                <th className="num">Tiempo transcurrido</th>
                <th className="num">ETA</th>
                <th className="centro">Alarmas</th>
              </tr>
            </thead>
            <tbody>
              {content.map((orden) => (
                <tr key={orden.orderNumber}>
                  <td>
                    <Link to={`/ordenes/${orden.orderNumber}`} state={{ volver: construirUrlListado() }}>
                      {orden.orderNumber}
                    </Link>
                  </td>
                  <td className="centro">
                    <EstadoBadge estado={orden.estado} />
                  </td>
                  <td className="num">{formatearNumero(orden.presetKg)}</td>
                  <td className="num">{formatearNumero(orden.masaAcumuladaKg)}</td>
                  <td>{formatearFecha(orden.fechaUltimaLectura)}</td>
                  <td>{orden.patenteCamion}</td>
                  <td className="num">{formatearNumero(orden.ultimaTemperaturaC)}</td>
                  <td className="num">{formatearDensidad(orden.ultimaDensidad)}</td>
                  <td className="num">{formatearNumero(orden.ultimoCaudalKgH)}</td>
                  <td className="num">{formatearTranscurrido(orden.estado, orden.fechaInicioCarga)}</td>
                  <td className="num">{formatearEta(orden.estado, orden.etaMinutos)}</td>
                  <td className="centro">
                    <Link
                      to={`/ordenes/${orden.orderNumber}/alarmas`}
                      state={{ volver: construirUrlListado() }}
                      className="btn-link"
                    >
                      Ver alarmas
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {content.length > 0 && (
        <p className="orders-nota-eta">Estimación según última lectura; se actualiza sola cada pocos segundos.</p>
      )}

      {totalPages > 0 && (
        <div className="orders-pagination">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setPage((p) => p - 1)}
            disabled={loading || page <= 0}
          >
            Anterior
          </button>
          <span className="orders-pagination-info">
            Página {page + 1} de {totalPages} ({totalElements} órdenes)
          </span>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setPage((p) => p + 1)}
            disabled={loading || page + 1 >= totalPages}
          >
            Siguiente
          </button>
        </div>
      )}
    </>
  )
}

interface FiltrosHistorial {
  buscar: string
  desde: string
  hasta: string
  page: number
}

const FILTROS_HISTORIAL_VACIOS: FiltrosHistorial = { buscar: '', desde: '', hasta: '', page: 0 }

function leerFiltrosHistorialDeUrl(searchParams: URLSearchParams): FiltrosHistorial {
  const page = Number(searchParams.get('hPage'))
  return {
    buscar: searchParams.get('hBuscar') ?? '',
    desde: searchParams.get('hDesde') ?? '',
    hasta: searchParams.get('hHasta') ?? '',
    page: Number.isInteger(page) && page >= 0 ? page : 0,
  }
}

/**
 * Pestaña Historial: órdenes finalizadas (estado 4) exclusivamente -
 * las que llegaron a 3 y esperan pesaje final siguen en "En curso"
 * (TP16/TP17). Búsqueda por número/cliente/patente/producto y rango de fecha de
 * finalización (fechaPesajeFinal), paginado real sobre el conjunto
 * completo (el backend filtra/pagina en la base, nunca sobre una
 * página ya descargada - ver OrdenBusiness.listarOrdenes). Sin
 * polling: una orden finalizada no cambia su telemetría ni su
 * conciliación; "Actualizar" es manual.
 */
function HistorialTab() {
  const [searchParams] = useSearchParams()
  const [filtrosAplicados, setFiltrosAplicados] = useState<FiltrosHistorial>(() => leerFiltrosHistorialDeUrl(searchParams))
  // Campos de texto del formulario: se editan libres y solo se
  // "aplican" (pasan a filtrosAplicados, que dispara la consulta) al
  // enviar el formulario - igual criterio que los buscadores de
  // cliente/producto/camion/chofer del resto de la aplicación, para no
  // golpear al backend en cada tecla.
  const [buscarTexto, setBuscarTexto] = useState(filtrosAplicados.buscar)
  const [desdeTexto, setDesdeTexto] = useState(filtrosAplicados.desde)
  const [hastaTexto, setHastaTexto] = useState(filtrosAplicados.hasta)
  const [errorFechas, setErrorFechas] = useState<string | null>(null)

  const [content, setContent] = useState<OrdenResumen[]>([])
  const [totalPages, setTotalPages] = useState(0)
  const [totalElements, setTotalElements] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const abortRef = useRef<AbortController | null>(null)
  const filtrosActivos = filtrosAplicados.buscar !== '' || filtrosAplicados.desde !== '' || filtrosAplicados.hasta !== ''

  const cargar = useCallback(() => {
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller

    setLoading(true)
    setError(null)

    return listarOrdenes(
      {
        estados: '4',
        page: filtrosAplicados.page,
        size: SIZE_DEFAULT,
        sort: 'fechaFinalizacion,desc',
        buscar: filtrosAplicados.buscar || undefined,
        finalizadaDesde: filtrosAplicados.desde || undefined,
        finalizadaHasta: filtrosAplicados.hasta || undefined,
      },
      controller.signal,
    )
      .then((listado) => {
        setContent(listado.content)
        setTotalPages(listado.totalPages)
        setTotalElements(listado.totalElements)
      })
      .catch((err) => {
        if (axios.isCancel(err)) {
          return
        }
        setError(mensajeDeError(err))
      })
      .finally(() => {
        if (abortRef.current === controller) {
          setLoading(false)
        }
      })
  }, [filtrosAplicados])

  useEffect(() => {
    cargar()
    return () => abortRef.current?.abort()
  }, [cargar])

  function handleBuscarSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (desdeTexto !== '' && hastaTexto !== '' && desdeTexto > hastaTexto) {
      setErrorFechas('"Finalizada desde" no puede ser posterior a "Finalizada hasta".')
      return
    }
    setErrorFechas(null)
    setFiltrosAplicados({ buscar: buscarTexto.trim(), desde: desdeTexto, hasta: hastaTexto, page: 0 })
  }

  function limpiarFiltros() {
    setBuscarTexto('')
    setDesdeTexto('')
    setHastaTexto('')
    setErrorFechas(null)
    setFiltrosAplicados(FILTROS_HISTORIAL_VACIOS)
  }

  function cambiarPagina(nuevaPagina: number) {
    setFiltrosAplicados((f) => ({ ...f, page: nuevaPagina }))
  }

  /** URL de esta pestaña con los filtros/página actuales, para "volver" desde el detalle/alarmas/conciliación. */
  function construirUrlHistorial(): string {
    const params = new URLSearchParams()
    params.set('tab', 'historial')
    if (filtrosAplicados.buscar !== '') params.set('hBuscar', filtrosAplicados.buscar)
    if (filtrosAplicados.desde !== '') params.set('hDesde', filtrosAplicados.desde)
    if (filtrosAplicados.hasta !== '') params.set('hHasta', filtrosAplicados.hasta)
    if (filtrosAplicados.page > 0) params.set('hPage', String(filtrosAplicados.page))
    return `/ordenes?${params.toString()}`
  }

  return (
    <>
      <form className="orders-toolbar historial-filtros" onSubmit={handleBuscarSubmit}>
        <div className="orders-filtro historial-filtro-buscar">
          <label htmlFor="historial-buscar">Buscar órdenes</label>
          <input
            id="historial-buscar"
            placeholder="Ej.: agua"
            value={buscarTexto}
            onChange={(e) => setBuscarTexto(e.target.value)}
            aria-describedby="historial-buscar-ayuda"
          />
          <p className="form-campo-ayuda" id="historial-buscar-ayuda">
            Buscá por número de orden, cliente, patente o producto
          </p>
        </div>
        <div className="orders-filtro">
          <label htmlFor="historial-desde">Finalizada desde</label>
          <input
            id="historial-desde"
            type="date"
            value={desdeTexto}
            onChange={(e) => setDesdeTexto(e.target.value)}
            aria-invalid={Boolean(errorFechas)}
            aria-describedby={errorFechas ? 'historial-fechas-error' : undefined}
          />
        </div>
        <div className="orders-filtro">
          <label htmlFor="historial-hasta">Finalizada hasta</label>
          <input
            id="historial-hasta"
            type="date"
            value={hastaTexto}
            onChange={(e) => setHastaTexto(e.target.value)}
            aria-invalid={Boolean(errorFechas)}
            aria-describedby={errorFechas ? 'historial-fechas-error' : undefined}
          />
        </div>
        <div className="historial-filtros-acciones">
          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading ? 'Buscando…' : 'Buscar'}
          </button>
          <button type="button" className="btn btn-secondary" onClick={limpiarFiltros} disabled={loading && !filtrosActivos}>
            Limpiar filtros
          </button>
        </div>
      </form>

      {errorFechas && (
        <p className="campo-error" id="historial-fechas-error" role="alert">
          {errorFechas}
        </p>
      )}

      {error && (
        <p className="orders-error" role="alert">
          {error}
        </p>
      )}

      {!error && !loading && content.length === 0 && (
        <p className="orders-empty" role={filtrosActivos ? 'status' : undefined}>
          {filtrosActivos
            ? 'No se encontraron órdenes finalizadas que coincidan con el filtro.'
            : 'No hay órdenes finalizadas todavía.'}
        </p>
      )}

      {content.length > 0 && (
        <div className="orders-table-wrap" aria-busy={loading}>
          <table className="orders-table historial-table">
            <caption className="visually-hidden">Órdenes finalizadas, más recientes primero, paginado y filtrable</caption>
            <thead>
              <tr>
                <th>Orden</th>
                <th>Fecha de finalización</th>
                <th>Cliente</th>
                <th>Patente</th>
                <th className="historial-col-producto">Producto</th>
                <th className="num">Cantidad cargada (kg)</th>
                <th className="centro">Conciliación</th>
                <th className="centro">Alarmas</th>
              </tr>
            </thead>
            <tbody>
              {content.map((orden) => (
                <tr key={orden.orderNumber}>
                  <td>
                    <Link to={`/ordenes/${orden.orderNumber}`} state={{ volver: construirUrlHistorial() }}>
                      {orden.orderNumber}
                    </Link>
                  </td>
                  <td>{formatearFecha(orden.fechaFinalizacion)}</td>
                  <td>{orden.clienteRazonSocial}</td>
                  <td>{orden.patenteCamion}</td>
                  <td className="historial-col-producto">{orden.productoNombre}</td>
                  <td className="num">{formatearNumero(orden.masaAcumuladaKg)}</td>
                  <td className="centro">
                    <Link
                      to={`/ordenes/${orden.orderNumber}/conciliacion`}
                      state={{ volver: construirUrlHistorial() }}
                      className="btn-link"
                    >
                      Ver conciliación
                    </Link>
                  </td>
                  <td className="centro">
                    <Link
                      to={`/ordenes/${orden.orderNumber}/alarmas`}
                      state={{ volver: construirUrlHistorial() }}
                      className="btn-link"
                    >
                      Ver alarmas
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {totalPages > 0 && (
        <div className="orders-pagination">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => cambiarPagina(filtrosAplicados.page - 1)}
            disabled={loading || filtrosAplicados.page <= 0}
          >
            Anterior
          </button>
          <span className="orders-pagination-info">
            Página {filtrosAplicados.page + 1} de {totalPages} ({totalElements} órdenes finalizadas)
          </span>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => cambiarPagina(filtrosAplicados.page + 1)}
            disabled={loading || filtrosAplicados.page + 1 >= totalPages}
          >
            Siguiente
          </button>
        </div>
      )}
    </>
  )
}

function mensajeDeError(err: unknown): string {
  return mensajeDeErrorHttp(err)
}
