import axios from 'axios'
import { Fragment, useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import {
  crearChofer,
  eliminarChofer,
  listarChoferes,
  modificarChofer,
  obtenerChofer,
  type ChoferDetalle,
  type ChoferResumen,
} from '../api/referenciasApi'
import { AreaHeader } from '../components/AreaHeader'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { useAuth } from '../auth/useAuth'
import { erroresDeCampoPorNombre, mensajeDeErrorHttp } from '../utils/erroresApi'
import './CamionesPage.css'

type FormularioChoferEstado = { modo: 'alta' } | { modo: 'editar'; chofer: ChoferDetalle } | null

/** Gestión de choferes: mismo criterio que CamionesPage (incluida la ampliación de modificar/eliminar). */
export function ChoferesPage() {
  const { roles } = useAuth()
  const esSupervisor = roles.includes('ROLE_SUPERVISOR')

  const [buscar, setBuscar] = useState('')
  const [page, setPage] = useState(0)
  const [content, setContent] = useState<ChoferResumen[]>([])
  const [totalPages, setTotalPages] = useState(0)
  const [totalElements, setTotalElements] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [expandidoId, setExpandidoId] = useState<number | null>(null)
  const [detalle, setDetalle] = useState<ChoferDetalle | null>(null)
  const [formulario, setFormulario] = useState<FormularioChoferEstado>(null)
  const [eliminarObjetivo, setEliminarObjetivo] = useState<ChoferResumen | null>(null)
  const [eliminando, setEliminando] = useState(false)
  const [errorEliminacion, setErrorEliminacion] = useState<string | null>(null)
  const [avisoAccion, setAvisoAccion] = useState('')

  const abortRef = useRef<AbortController | null>(null)

  const cargar = useCallback(() => {
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setLoading(true)
    setError(null)

    return listarChoferes(buscar, page, controller.signal)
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
    obtenerChofer(id).then(setDetalle)
  }

  function iniciarEdicion(id: number) {
    setErrorEliminacion(null)
    obtenerChofer(id).then((c) => setFormulario({ modo: 'editar', chofer: c }))
  }

  function pedirEliminacion(c: ChoferResumen) {
    setErrorEliminacion(null)
    setEliminarObjetivo(c)
  }

  function cancelarEliminacion() {
    if (eliminando) return
    setEliminarObjetivo(null)
    setErrorEliminacion(null)
  }

  function confirmarEliminacion() {
    if (!eliminarObjetivo || eliminando) return
    const objetivo = eliminarObjetivo
    setEliminando(true)
    setErrorEliminacion(null)
    eliminarChofer(objetivo.id)
      .then(() => {
        setAvisoAccion(`Chofer ${objetivo.externalCode} eliminado.`)
        if (expandidoId === objetivo.id) {
          setExpandidoId(null)
          setDetalle(null)
        }
        setEliminarObjetivo(null)
        cargar()
      })
      .catch((err) => setErrorEliminacion(mensajeDeErrorHttp(err)))
      .finally(() => setEliminando(false))
  }

  return (
    <>
      <AreaHeader area="Circuito de órdenes" ruta={[{ etiqueta: 'Panel', to: '/panel' }, { etiqueta: 'Choferes' }]} />
      <main className="camiones-page" id="contenido">
        <div className="camiones-header">
          <h1>Choferes</h1>
          {esSupervisor && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setFormulario((f) => (f?.modo === 'alta' ? null : { modo: 'alta' }))}
            >
              {formulario?.modo === 'alta' ? 'Cancelar' : '+ Nuevo chofer'}
            </button>
          )}
        </div>

        {!esSupervisor && (
          <p className="asistente-nota">
            Solo un supervisor puede registrar, modificar o eliminar choferes. Como operador, podés consultarlos.
          </p>
        )}

        <span className="visually-hidden" role="status" aria-live="polite">
          {avisoAccion}
        </span>

        {formulario && esSupervisor && (
          <FormularioChofer
            modo={formulario.modo}
            chofer={formulario.modo === 'editar' ? formulario.chofer : undefined}
            onGuardado={() => {
              setFormulario(null)
              setAvisoAccion(formulario.modo === 'editar' ? 'Chofer modificado.' : 'Chofer registrado.')
              cargar()
            }}
            onCancelar={() => setFormulario(null)}
          />
        )}

        <form className="camiones-buscador" onSubmit={handleBuscarSubmit}>
          <label htmlFor="buscar-chofer" className="visually-hidden">
            Buscar chofer
          </label>
          <input
            id="buscar-chofer"
            placeholder="Buscar por código, nombre o apellido"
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

        {!error && !loading && content.length === 0 && <p className="state-empty">No hay choferes para mostrar.</p>}

        {content.length > 0 && (
          <div className="tabla-datos-wrap">
          <table className="tabla-datos">
            <caption className="visually-hidden">Listado de choferes</caption>
            <thead>
              <tr>
                <th>Código externo</th>
                <th>Nombre</th>
                <th>Apellido</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {content.map((c) => (
                <Fragment key={c.id}>
                  <tr>
                    <td>{c.externalCode}</td>
                    <td>{c.nombre}</td>
                    <td>{c.apellido}</td>
                    <td>
                      <div className="camiones-acciones">
                        <button type="button" className="btn-link" onClick={() => expandir(c.id)}>
                          {expandidoId === c.id ? 'Ocultar' : 'Ver detalle'}
                        </button>
                        {esSupervisor && (
                          <>
                            <button type="button" className="btn-link" onClick={() => iniciarEdicion(c.id)}>
                              Editar
                            </button>
                            <button type="button" className="btn-link btn-link-peligro" onClick={() => pedirEliminacion(c)}>
                              Eliminar
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                  {expandidoId === c.id && (
                    <tr>
                      <td colSpan={4} className="camiones-detalle-fila">
                        {detalle ? (
                          <>
                            <strong>Documento:</strong> {detalle.documento ?? 'Sin dato'}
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
              Página {page + 1} de {totalPages} ({totalElements} choferes)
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

      <ConfirmDialog
        abierto={eliminarObjetivo !== null}
        titulo="¿Eliminar chofer?"
        descripcion={
          eliminarObjetivo
            ? `Se eliminará al chofer ${eliminarObjetivo.nombre} ${eliminarObjetivo.apellido} (${eliminarObjetivo.externalCode}).`
            : ''
        }
        confirmando={eliminando}
        error={errorEliminacion}
        onConfirmar={confirmarEliminacion}
        onCancelar={cancelarEliminacion}
      />
    </>
  )
}

/**
 * Alta o modificación de un chofer (ampliación del ABM), mismo criterio
 * que FormularioCamion en CamionesPage.tsx.
 */
function FormularioChofer({
  modo,
  chofer,
  onGuardado,
  onCancelar,
}: {
  modo: 'alta' | 'editar'
  chofer?: ChoferDetalle
  onGuardado: () => void
  onCancelar: () => void
}) {
  const [externalCode, setExternalCode] = useState(chofer?.externalCode ?? '')
  const [nombre, setNombre] = useState(chofer?.nombre ?? '')
  const [apellido, setApellido] = useState(chofer?.apellido ?? '')
  const [documento, setDocumento] = useState(chofer?.documento ?? '')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [erroresCampo, setErroresCampo] = useState<Record<string, string>>({})

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (enviando) return
    const errores: Record<string, string> = {}
    if (!externalCode.trim()) errores.externalCode = 'Ingrese el código externo.'
    if (!nombre.trim()) errores.nombre = 'Ingrese el nombre.'
    if (!apellido.trim()) errores.apellido = 'Ingrese el apellido.'
    setErroresCampo(errores)
    if (Object.keys(errores).length > 0) {
      const primerCampo = errores.externalCode ? 'alta-chofer-code' : errores.nombre ? 'alta-chofer-nombre' : 'alta-chofer-apellido'
      document.getElementById(primerCampo)?.focus()
      return
    }
    setEnviando(true)
    setError(null)
    const datos = {
      externalCode: externalCode.trim(),
      nombre: nombre.trim(),
      apellido: apellido.trim(),
      documento: documento.trim() || undefined,
    }
    const solicitud = modo === 'editar' && chofer ? modificarChofer(chofer.id, datos) : crearChofer(datos)
    solicitud
      .then(() => onGuardado())
      .catch((err) => {
        setErroresCampo(erroresDeCampoPorNombre(err))
        setError(mensajeDeErrorHttp(err))
      })
      .finally(() => setEnviando(false))
  }

  return (
    <form className="camiones-alta-form" onSubmit={handleSubmit} noValidate aria-label={modo === 'editar' ? 'Editar chofer' : 'Nuevo chofer'}>
      <h2>{modo === 'editar' ? `Editar chofer (${chofer?.externalCode})` : 'Nuevo chofer'}</h2>
      <div className="form-campo">
        <label htmlFor="alta-chofer-code">Código externo</label>
        <input
          id="alta-chofer-code"
          value={externalCode}
          maxLength={100}
          onChange={(e) => {
            setExternalCode(e.target.value)
            if (erroresCampo.externalCode) setErroresCampo((p) => ({ ...p, externalCode: '' }))
          }}
          disabled={enviando}
          aria-invalid={Boolean(erroresCampo.externalCode)}
          aria-describedby={erroresCampo.externalCode ? 'alta-chofer-code-error' : undefined}
        />
        {erroresCampo.externalCode && (
          <p className="campo-error" id="alta-chofer-code-error" role="alert">
            {erroresCampo.externalCode}
          </p>
        )}
      </div>
      <div className="form-campo">
        <label htmlFor="alta-chofer-nombre">Nombre</label>
        <input
          id="alta-chofer-nombre"
          value={nombre}
          maxLength={100}
          onChange={(e) => {
            setNombre(e.target.value)
            if (erroresCampo.nombre) setErroresCampo((p) => ({ ...p, nombre: '' }))
          }}
          disabled={enviando}
          aria-invalid={Boolean(erroresCampo.nombre)}
          aria-describedby={erroresCampo.nombre ? 'alta-chofer-nombre-error' : undefined}
        />
        {erroresCampo.nombre && (
          <p className="campo-error" id="alta-chofer-nombre-error" role="alert">
            {erroresCampo.nombre}
          </p>
        )}
      </div>
      <div className="form-campo">
        <label htmlFor="alta-chofer-apellido">Apellido</label>
        <input
          id="alta-chofer-apellido"
          value={apellido}
          maxLength={100}
          onChange={(e) => {
            setApellido(e.target.value)
            if (erroresCampo.apellido) setErroresCampo((p) => ({ ...p, apellido: '' }))
          }}
          disabled={enviando}
          aria-invalid={Boolean(erroresCampo.apellido)}
          aria-describedby={erroresCampo.apellido ? 'alta-chofer-apellido-error' : undefined}
        />
        {erroresCampo.apellido && (
          <p className="campo-error" id="alta-chofer-apellido-error" role="alert">
            {erroresCampo.apellido}
          </p>
        )}
      </div>
      <div className="form-campo">
        <label htmlFor="alta-chofer-documento">Documento (opcional)</label>
        <input
          id="alta-chofer-documento"
          inputMode="numeric"
          maxLength={50}
          value={documento}
          onChange={(e) => {
            setDocumento(e.target.value)
            if (erroresCampo.documento) setErroresCampo((p) => ({ ...p, documento: '' }))
          }}
          disabled={enviando}
          aria-invalid={Boolean(erroresCampo.documento)}
          aria-describedby={erroresCampo.documento ? 'alta-chofer-documento-ayuda alta-chofer-documento-error' : 'alta-chofer-documento-ayuda'}
        />
        <p className="form-campo-ayuda" id="alta-chofer-documento-ayuda">
          Se guarda como texto, para conservar ceros iniciales. Hasta 50 caracteres.
        </p>
        {erroresCampo.documento && (
          <p className="campo-error" id="alta-chofer-documento-error" role="alert">
            {erroresCampo.documento}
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
          {enviando
            ? modo === 'editar'
              ? 'Guardando…'
              : 'Registrando…'
            : modo === 'editar'
              ? 'Guardar cambios'
              : 'Registrar chofer'}
        </button>
        <button type="button" className="btn btn-secondary" onClick={onCancelar} disabled={enviando}>
          Cancelar
        </button>
      </div>
    </form>
  )
}

