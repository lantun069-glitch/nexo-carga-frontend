import { httpClient } from './httpClient'

/**
 * Configuracion global de alarmas de temperatura (TP28, F6). Coincide
 * con ConfiguracionAlarmaRequest/Response del backend: una sola fila
 * para todo el sistema, no por orden. Exclusiva de ROLE_SUPERVISOR en
 * el backend (@PreAuthorize en ConfiguracionAlarmaRestController) -
 * este archivo no agrega ningun permiso nuevo, solo llama al mismo
 * contrato que ya exige ese rol del lado del servidor.
 */
export interface ConfiguracionAlarma {
  umbralTemperaturaC: number
  destinatarios: string
}

/**
 * GET /api/v1/alarmas/configuracion. 404 si todavia no se configuro
 * nada (sin umbral por defecto) - se propaga para que el llamador lo
 * distinga de un error real (ver ConfiguracionAlarmaPage).
 */
export async function obtenerConfiguracionAlarma(signal?: AbortSignal): Promise<ConfiguracionAlarma> {
  const response = await httpClient.get<ConfiguracionAlarma>('/api/v1/alarmas/configuracion', { signal })
  return response.data
}

/**
 * PUT /api/v1/alarmas/configuracion (upsert: crea si no existe,
 * actualiza si ya existe). La validacion de formato real (precision
 * del umbral, formato de cada email en destinatarios) la hace el
 * backend; el formulario solo valida lo minimo (campos no vacios).
 */
export async function guardarConfiguracionAlarma(
  config: ConfiguracionAlarma,
  signal?: AbortSignal,
): Promise<ConfiguracionAlarma> {
  const response = await httpClient.put<ConfiguracionAlarma>('/api/v1/alarmas/configuracion', config, { signal })
  return response.data
}
