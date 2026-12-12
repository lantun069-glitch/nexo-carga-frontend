import axios from 'axios'
import { Fragment, useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { crearCamion, listarCamiones, obtenerCamion, type CamionDetalle, type CamionResumen } from '../api/referenciasApi'
import { AreaHeader } from '../components/AreaHeader'
import { useAuth } from '../auth/useAuth'
import { erroresDeCampoPorNombre, mensajeDeErrorHttp } from '../utils/erroresApi'
import { ayudaDecimal, validarDecimal } from '../utils/validacion'
import './CamionesPage.css'

/**
 * Gestión de camiones: listado paginado, búsqueda, consulta de
 * detalle (expandible inline, sin ruta propia) y alta para
 * supervisor. Reutiliza la misma entidad/repositorio que la
 * recepción de órdenes - no hay edición ni borrado en este bloque.
 */
export function CamionesPage() {
  const { roles } = useAuth()
  const esSupervisor = roles.includes('ROLE_SUPERVISOR')

  const [buscar, setBuscar] = useState('')
  const [page, setPage] = useState(0)
  const [content, setContent] = useState<CamionResumen[]>([])
  const [totalPages, setTotalPages] = useState(0)
  const [totalElements, setTotalElements] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [expandidoId, setExpandidoId] = useState<number | null>(null)
  const [detalle, setDetalle] = useState<CamionDetalle | null>(null)
  const [mostrarAlta, setMostrarAlta] = useState(false)

  const abortRef = useRef<AbortController | null>(null)

  const cargar = useCallback(() => {
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setLoading(true)
    setError(null)

    return listarCamiones(buscar, page, controller.signal)
      .then((pagina) => {
        setContent(pagina.content)
        setTotalPages(pagina.totalPages)
        setTotalElements(pagina.totalElements)
      })
      .catch((err) => {
        if (axios.isCancel(err)) return
        setError(mensajeDeErrorHttp(err))
      })
      .finally(() => {
        if (abortRef.current === controller) setLoading(false)
      })
  }, [buscar, page])

  useEffect(() => {
    cargar()
    return () => abortRef.current?.abort()
  }, [cargar])

  function handleBuscarSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setPage(0)
    cargar()
  }

  function expandir(id: number) {
    if (expandidoId === id) {
      setExpandidoId(null)
      setDetalle(null)
      return
    }
    setExpandidoId(id)
    setDetalle(null)
    obtenerCamion(id).then(setDetalle)
  }

  return (
    <>
      <AreaHeader area="Circuito de órdenes" ruta={[{ etiqueta: 'Panel', to: '/panel' }, { etiqueta: 'Camiones' }]} />
      <main className="camiones-page" id="contenido">
        <div className="camiones-header">
          <h1>Camiones</h1>
          {esSupervisor && (
            <button type="button" className="btn btn-primary" onClick={() => setMostrarAlta((m) => !m)}>
              {mostrarAlta ? 'Cancelar' : '+ Nuevo camión'}
            </button>
          )}
        </div>

        {!esSupervisor && (
          <p className="asistente-nota">
            Solo un supervisor puede registrar camiones nuevos. Como operador, podés consultarlos.
          </p>
        )}

        {mostrarAlta && esSupervisor && <FormularioAltaCamion onCreado={() => { setMostrarAlta(false); cargar() }} />}

        <form className="camiones-buscador" onSubmit={handleBuscarSubmit}>
          <label htmlFor="buscar-camion" className="visually-hidden">
            Buscar camión
          </label>
          <input
            id="buscar-camion"
            placeholder="Buscar por código externo o patente"
            value={buscar}
            onChange={(e) => setBuscar(e.target.value)}
          />
          <button type="submit" className="btn btn-secondary" disabled={loading}>
            {loading ? 'Buscando…' : 'Buscar'}
          </button>
        </form>

        {error && (
          <p className="state-error" role="alert">
            {error}
          </p>
        )}

        {!error && !loading && content.length === 0 && <p className="state-empty">No hay camiones para mostrar.</p>}

        {content.length > 0 && (
          <div className="tabla-datos-wrap">
          <table className="tabla-datos">
            <caption className="visually-hidden">Listado de camiones</caption>
            <thead>
              <tr>
                <th>Código externo</th>
                <th>Patente</th>
                <th className="num">Capacidad (kg)</th>
                <th>Detalle</th>
              </tr>
            </thead>
            <tbody>
              {content.map((c) => (
                <Fragment key={c.id}>
                  <tr>
                    <td>{c.externalCode}</td>
                    <td>{c.patente}</td>
                    <td className="num">{c.capacidadKg}</td>
                    <td>
                      <button type="button" className="btn-link" onClick={() => expandir(c.id)}>
                        {expandidoId === c.id ? 'Ocultar' : 'Ver detalle'}
                      </button>
                    </td>
                  </tr>
                  {expandidoId === c.id && (
                    <tr>
                      <td colSpan={4} className="camiones-detalle-fila">
                        {detalle ? (
                          <>
                            <strong>Descripción:</strong> {detalle.descripcion ?? 'Sin descripción'}
                          </>
                        ) : (
                          'Cargando…'
                        )}
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
          </div>
        )}

        {totalPages > 0 && (
          <div className="orders-pagination">
            <button type="button" className="btn btn-secondary" onClick={() => setPage((p) => p - 1)} disabled={loading || page <= 0}>
              Anterior
            </button>
            <span>
              Página {page + 1} de {totalPages} ({totalElements} camiones)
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
      </main>
    </>
  )
}

function FormularioAltaCamion({ onCreado }: { onCreado: () => void }) {
  const [externalCode, setExternalCode] = useState('')
  const [patente, setPatente] = useState('')
  const [descripcion, setDescripcion] = useState('')
  const [capacidadKg, setCapacidadKg] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [erroresCampo, setErroresCampo] = useState<Record<string, string>>({})

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (enviando) return
    const errores: Record<string, string> = {}
    if (!externalCode.trim()) errores.externalCode = 'Ingrese el código externo.'
    if (!patente.trim()) errores.patente = 'Ingrese la patente.'
    const errorCapacidad = validarDecimal(capacidadKg, 'La capacidad', { enteros: 12, decimales: 3, mayorQueCero: true })
    if (errorCapacidad) errores.capacidadKg = errorCapacidad
    setErroresCampo(errores)
    if (Object.keys(errores).length > 0) {
      const primerCampo = errores.externalCode ? 'alta-camion-code' : errores.patente ? 'alta-camion-patente' : 'alta-camion-capacidad'
      document.getElementById(primerCampo)?.focus()
      return
    }
    setEnviando(true)
    setError(null)
    crearCamion({
      externalCode: externalCode.trim(),
      patente: patente.trim(),
      descripcion: descripcion.trim() || undefined,
      capacidadKg: Number(capacidadKg),
    })
      .then(() => {
        setExternalCode('')
        setPatente('')
        setDescripcion('')
        setCapacidadKg('')
        onCreado()
      })
      .catch((err) => {
        setErroresCampo(erroresDeCampoPorNombre(err))
        setError(mensajeDeErrorHttp(err))
      })
      .finally(() => setEnviando(false))
  }

  return (
    <form className="camiones-alta-form" onSubmit={handleSubmit} noValidate>
      <div className="form-campo">
        <label htmlFor="alta-camion-code">Código externo</label>
        <input
          id="alta-camion-code"
          value={externalCode}
          maxLength={100}
          onChange={(e) => {
            setExternalCode(e.target.value)
            if (erroresCampo.externalCode) setErroresCampo((p) => ({ ...p, externalCode: '' }))
          }}
          disabled={enviando}
          aria-invalid={Boolean(erroresCampo.externalCode)}
          aria-describedby={erroresCampo.externalCode ? 'alta-camion-code-error' : undefined}
        />
        {erroresCampo.externalCode && (
          <p className="campo-error" id="alta-camion-code-error" role="alert">
            {erroresCampo.externalCode}
          </p>
        )}
      </div>
      <div className="form-campo">
        <label htmlFor="alta-camion-patente">Patente</label>
        <input
          id="alta-camion-patente"
          value={patente}
          maxLength={20}
          onChange={(e) => {
            setPatente(e.target.value)
            if (erroresCampo.patente) setErroresCampo((p) => ({ ...p, patente: '' }))
          }}
          disabled={enviando}
          aria-invalid={Boolean(erroresCampo.patente)}
          aria-describedby={erroresCampo.patente ? 'alta-camion-patente-error' : undefined}
        />
        {erroresCampo.patente && (
          <p className="campo-error" id="alta-camion-patente-error" role="alert">
            {erroresCampo.patente}
          </p>
        )}
      </div>
      <div className="form-campo">
        <label htmlFor="alta-camion-descripcion">Descripción (opcional)</label>
        <input
          id="alta-camion-descripcion"
          value={descripcion}
          maxLength={255}
          onChange={(e) => {
            setDescripcion(e.target.value)
            if (erroresCampo.descripcion) setErroresCampo((p) => ({ ...p, descripcion: '' }))
          }}
          disabled={enviando}
          aria-invalid={Boolean(erroresCampo.descripcion)}
          aria-describedby={erroresCampo.descripcion ? 'alta-camion-descripcion-error' : undefined}
        />
        {erroresCampo.descripcion && (
          <p className="campo-error" id="alta-camion-descripcion-error" role="alert">
            {erroresCampo.descripcion}
          </p>
        )}
      </div>
      <div className="form-campo">
        <label htmlFor="alta-camion-capacidad">Capacidad (kg)</label>
        <input
          id="alta-camion-capacidad"
          type="number"
          step="0.001"
          value={capacidadKg}
          onChange={(e) => {
            setCapacidadKg(e.target.value)
            if (erroresCampo.capacidadKg) setErroresCampo((p) => ({ ...p, capacidadKg: '' }))
          }}
          disabled={enviando}
          aria-invalid={Boolean(erroresCampo.capacidadKg)}
          aria-describedby={
            erroresCampo.capacidadKg ? 'alta-camion-capacidad-ayuda alta-camion-capacidad-error' : 'alta-camion-capacidad-ayuda'
          }
        />
        <p className="form-campo-ayuda" id="alta-camion-capacidad-ayuda">
          {ayudaDecimal({ enteros: 12, decimales: 3, mayorQueCero: true })}
        </p>
        {erroresCampo.capacidadKg && (
          <p className="campo-error" id="alta-camion-capacidad-error" role="alert">
            {erroresCampo.capacidadKg}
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
          {enviando ? 'Registrando…' : 'Registrar camión'}
        </button>
      </div>
    </form>
  )
}

