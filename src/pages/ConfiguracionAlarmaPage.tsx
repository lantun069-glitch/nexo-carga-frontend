import axios from 'axios'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { guardarConfiguracionAlarma, obtenerConfiguracionAlarma } from '../api/alarmasConfigApi'
import { AreaHeader } from '../components/AreaHeader'
import { erroresDeCampoPorNombre, mensajeDeErrorHttp } from '../utils/erroresApi'
import { ayudaDecimal, validarDecimal } from '../utils/validacion'
import './ConfiguracionAlarmaPage.css'

/**
 * Configuracion global de alarmas de temperatura (TP28, F6/F7).
 * Pantalla exclusiva de ROLE_SUPERVISOR - el bloqueo real de acceso
 * esta en ProtectedRoute (requiredRole) y, sobre todo, en el backend
 * (@PreAuthorize); esta pantalla asume que ya se pasó ese control y
 * solo se preocupa de cargar, mostrar, validar y guardar.
 *
 * Si todavia no existe ninguna configuracion, el GET responde 404
 * (ver docs del backend) - se trata como "sin configurar todavia", no
 * como un error: se muestra el mismo formulario vacio, listo para
 * crear la primera configuracion con el mismo PUT (upsert).
 */
export function ConfiguracionAlarmaPage() {
  const [existeConfiguracion, setExisteConfiguracion] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [umbral, setUmbral] = useState('')
  const [destinatarios, setDestinatarios] = useState('')
  const [camposInvalidos, setCamposInvalidos] = useState<{ umbral?: string; destinatarios?: string }>({})

  const [guardando, setGuardando] = useState(false)
  const [guardadoError, setGuardadoError] = useState<string | null>(null)
  const [guardadoOk, setGuardadoOk] = useState(false)

  const abortRef = useRef<AbortController | null>(null)

  const cargar = useCallback(() => {
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setLoading(true)
    setError(null)

    obtenerConfiguracionAlarma(controller.signal)
      .then((config) => {
        setExisteConfiguracion(true)
        setUmbral(String(config.umbralTemperaturaC))
        setDestinatarios(config.destinatarios)
      })
      .catch((err) => {
        if (axios.isCancel(err)) {
          return
        }
        if (axios.isAxiosError(err) && err.response?.status === 404) {
          // Sin configurar todavia: no es un error, es el estado
          // inicial esperado. El formulario queda vacio para crearla.
          setExisteConfiguracion(false)
          return
        }
        setError(mensajeDeErrorHttp(err))
      })
      .finally(() => {
        if (abortRef.current === controller) {
          setLoading(false)
        }
      })
  }, [])

  useEffect(() => {
    cargar()
    return () => abortRef.current?.abort()
  }, [cargar])

  function validar(): boolean {
    const errores: { umbral?: string; destinatarios?: string } = {}
    const errorUmbral = validarDecimal(umbral, 'El umbral de temperatura', { enteros: 4, decimales: 2 })
    if (errorUmbral) errores.umbral = errorUmbral
    if (!destinatarios.trim()) {
      errores.destinatarios = 'Ingrese al menos un destinatario.'
    }
    setCamposInvalidos(errores)
    if (errores.umbral) {
      document.getElementById('umbral')?.focus()
    } else if (errores.destinatarios) {
      document.getElementById('destinatarios')?.focus()
    }
    return Object.keys(errores).length === 0
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (guardando) return
    setGuardadoOk(false)
    setGuardadoError(null)
    if (!validar()) {
      return
    }

    setGuardando(true)
    guardarConfiguracionAlarma({ umbralTemperaturaC: Number(umbral), destinatarios: destinatarios.trim() })
      .then((config) => {
        setExisteConfiguracion(true)
        setUmbral(String(config.umbralTemperaturaC))
        setDestinatarios(config.destinatarios)
        setGuardadoOk(true)
      })
      .catch((err) => {
        const porCampo = erroresDeCampoPorNombre(err)
        if (porCampo.umbralTemperaturaC || porCampo.destinatarios) {
          setCamposInvalidos({ umbral: porCampo.umbralTemperaturaC, destinatarios: porCampo.destinatarios })
        }
        setGuardadoError(mensajeDeErrorHttp(err))
      })
      .finally(() => {
        setGuardando(false)
      })
  }

  return (
    <>
      <AreaHeader area="Configuración" ruta={[{ etiqueta: 'Panel', to: '/panel' }, { etiqueta: 'Configuración de alarmas' }]} />
    <main className="config-alarma-page" id="contenido">
      <h1>Configuración de alarmas de temperatura</h1>
      <p className="config-alarma-descripcion">
        Umbral de temperatura y destinatarios de correo para las alarmas de todas las órdenes. Solo visible y
        editable por supervisores.
      </p>

      {loading && <p className="config-alarma-cargando">Cargando…</p>}

      {error && (
        <p className="state-error" role="alert">
          {error}
        </p>
      )}

      {!loading && !error && (
        <form className="config-alarma-form" onSubmit={handleSubmit} noValidate>
          {!existeConfiguracion && (
            <p className="config-alarma-nota" role="status">
              Todavía no hay una configuración de alarmas definida. Complete los campos para crear la primera.
            </p>
          )}

          <label htmlFor="umbral">Umbral de temperatura (°C)</label>
          <input
            id="umbral"
            name="umbral"
            type="number"
            step="0.01"
            inputMode="decimal"
            value={umbral}
            onChange={(e) => {
              setUmbral(e.target.value)
              if (camposInvalidos.umbral) setCamposInvalidos((p) => ({ ...p, umbral: undefined }))
            }}
            disabled={guardando}
            aria-invalid={Boolean(camposInvalidos.umbral)}
            aria-describedby={camposInvalidos.umbral ? 'umbral-ayuda umbral-error' : 'umbral-ayuda'}
          />
          <p className="form-campo-ayuda" id="umbral-ayuda">
            {ayudaDecimal({ enteros: 4, decimales: 2 })}
          </p>
          {camposInvalidos.umbral && (
            <p className="campo-error" id="umbral-error" role="alert">
              {camposInvalidos.umbral}
            </p>
          )}

          <label htmlFor="destinatarios">Destinatarios (emails separados por coma)</label>
          <input
            id="destinatarios"
            name="destinatarios"
            type="text"
            placeholder="alertas@example.com, turno@example.com"
            maxLength={500}
            value={destinatarios}
            onChange={(e) => {
              setDestinatarios(e.target.value)
              if (camposInvalidos.destinatarios) setCamposInvalidos((p) => ({ ...p, destinatarios: undefined }))
            }}
            disabled={guardando}
            aria-invalid={Boolean(camposInvalidos.destinatarios)}
            aria-describedby={camposInvalidos.destinatarios ? 'destinatarios-ayuda destinatarios-error' : 'destinatarios-ayuda'}
          />
          <p className="form-campo-ayuda" id="destinatarios-ayuda">
            Una o más direcciones de correo, separadas por coma. Hasta 500 caracteres en total.
          </p>
          {camposInvalidos.destinatarios && (
            <p className="campo-error" id="destinatarios-error" role="alert">
              {camposInvalidos.destinatarios}
            </p>
          )}

          {guardadoError && (
            <p className="state-error" role="alert">
              {guardadoError}
            </p>
          )}

          {guardadoOk && (
            <p className="state-success" role="status">
              Configuración guardada correctamente.
            </p>
          )}

          <button type="submit" className="btn btn-primary config-alarma-submit" disabled={guardando}>
            {guardando ? 'Guardando…' : 'Guardar'}
          </button>
        </form>
      )}
    </main>
    </>
  )
}

