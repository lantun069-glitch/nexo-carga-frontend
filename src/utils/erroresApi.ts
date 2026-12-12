import axios from 'axios'

/**
 * Tratamiento general de errores de formularios/API: un solo lugar
 * para interpretar cualquier respuesta de error del backend, en vez
 * de repetir (con matices distintos) la misma lógica en cada
 * pantalla. El backend (CampoErrorMapper, ver docs/decisiones.md) ya
 * traduce los errores de validación a español, sin nombres técnicos
 * de propiedad ni texto de Bean Validation en inglés - este módulo
 * nunca reconoce frases en inglés ni intenta adivinar nada: solo lee
 * el campo `message`/`errores` que el backend ya entrega listo.
 */

export interface ErrorDeCampo {
  /** Nombre real del campo (con notación punto para objetos anidados, ej. "camion.patente"). */
  campo: string
  /** Etiqueta visible en español (ej. "Patente del camión"). */
  etiqueta: string
  /** Mensaje ya listo para mostrar, en español. */
  mensaje: string
}

interface CuerpoErrorBackend {
  message?: string
  errores?: ErrorDeCampo[]
}

function cuerpoDe(err: unknown): CuerpoErrorBackend | undefined {
  if (!axios.isAxiosError(err)) return undefined
  return err.response?.data as CuerpoErrorBackend | undefined
}

/**
 * Errores por campo de una respuesta 400 de Bean Validation (puede
 * venir vacío: no todo 400 es de validación de campos, ver
 * InvalidQueryParamException/InvalidActivationKeyException, que no
 * tienen un campo de formulario asociado).
 */
export function erroresDeCampo(err: unknown): ErrorDeCampo[] {
  return cuerpoDe(err)?.errores ?? []
}

/**
 * Los mismos errores, como Record campo->mensaje: cada formulario los
 * combina con su propio estado local `erroresCampo` (mismas claves
 * que ya usaba: coinciden con el nombre real de cada campo del body
 * que ese formulario envía).
 */
export function erroresDeCampoPorNombre(err: unknown): Record<string, string> {
  const resultado: Record<string, string> = {}
  for (const e of erroresDeCampo(err)) {
    resultado[e.campo] = e.mensaje
  }
  return resultado
}

/**
 * Mensaje general legible en español para cualquier error de una
 * solicitud HTTP. 400/401/403/404/409 usan el mensaje que ya arma el
 * backend (siempre en español, nunca un nombre de propiedad ni texto
 * en inglés) con un texto de reserva solo por si faltara; sin
 * respuesta (red/servidor caído) y 5xx tienen mensajes fijos propios.
 * Nunca muestra `devInfo`, una traza ni el texto de una excepción de
 * JavaScript sin filtrar.
 */
export function mensajeDeErrorHttp(err: unknown): string {
  if (axios.isCancel(err)) {
    return ''
  }
  if (axios.isAxiosError(err)) {
    if (!err.response) {
      return 'No se pudo conectar con el servidor. Verifique su conexión e intente de nuevo.'
    }
    const mensajeBackend = cuerpoDe(err)?.message
    switch (err.response.status) {
      case 400:
        return mensajeBackend || 'Revise los datos ingresados.'
      case 401:
        return mensajeBackend || 'No está autenticado o la sesión no es válida. Inicie sesión nuevamente.'
      case 403:
        return mensajeBackend || 'No tiene permiso para esta operación.'
      case 404:
        return mensajeBackend || 'No se encontró el recurso solicitado.'
      case 409:
        return mensajeBackend || 'La operación no se puede completar en el estado actual.'
      default:
        return 'Ocurrió un error inesperado en el servidor. Intente nuevamente más tarde.'
    }
  }
  // Nunca se muestra el mensaje crudo de una excepción de JavaScript:
  // podría describir un detalle interno no pensado para la interfaz.
  return 'Ocurrió un error inesperado. Intente nuevamente.'
}
