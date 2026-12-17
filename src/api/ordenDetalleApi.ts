import { httpClient } from './httpClient'

/**
 * Detalle de una orden (GET /api/v1/orders/{orderNumber}, nuevo).
 * A propósito NO incluye claveActivacion: el backend nunca la expone
 * acá, solo una vez, como respuesta de registrarTara. Los hitos del
 * circuito (recepción/tara/activación/carga/cierre/pesaje final) se
 * derivan de las fechas reales de este objeto, nunca de un estado
 * inventado - ver ProgresoCircuito.
 */
export interface EntidadAsociada {
  externalCode: string
  patente?: string
  nombre?: string
  apellido?: string
  documento?: string
  razonSocial?: string
  contacto?: string
  descripcion?: string
  capacidadKg?: number
}

export interface OrdenDetalle {
  orderNumber: number
  estado: number
  fechaCargaPrevista: string
  presetKg: number
  detalleIntervaloSegundos: number | null

  fechaRecepcion: string
  taraKg: number | null
  fechaTara: string | null
  fechaActivacion: string | null
  fechaInicioCarga: string | null
  fechaFinCarga: string | null
  pesoBrutoKg: number | null
  fechaPesajeFinal: string | null

  masaAcumuladaKg: number | null
  densidad: number | null
  temperaturaC: number | null
  caudalKgH: number | null
  fechaUltimaLectura: string | null

  camion: EntidadAsociada
  chofer: EntidadAsociada
  cliente: EntidadAsociada
  producto: EntidadAsociada
}

export async function obtenerDetalleOrden(orderNumber: number, signal?: AbortSignal): Promise<OrdenDetalle> {
  const response = await httpClient.get<OrdenDetalle>(`/api/v1/orders/${orderNumber}`, { signal })
  return response.data
}

/** Histórico persistido (GET .../historico, nuevo). Solo lecturas aceptadas; puede estar muestreado según detalleIntervaloSegundos. */
export interface DetalleHistorico {
  masaAcumuladaKg: number
  densidad: number
  temperaturaC: number
  caudalKgH: number
  fechaLectura: string
}

export async function obtenerHistoricoOrden(orderNumber: number, signal?: AbortSignal): Promise<DetalleHistorico[]> {
  const response = await httpClient.get<DetalleHistorico[]>(`/api/v1/orders/${orderNumber}/historico`, { signal })
  return response.data
}

/**
 * Recepción (ROLE_SUPERVISOR exclusivo en el backend). Mismo contrato que
 * OrdenRecepcionRequest: si el objeto anidado trae `id`, el backend lo
 * reutiliza por referencia TAL CUAL está guardado (no lee ni actualiza
 * los demás campos de ese objeto); si no trae `id`, sincroniza por
 * externalCode como antes (crea o actualiza). El asistente manda `id`
 * para todo registro ya existente (seleccionado o recién registrado por
 * alta, que ya tiene su id real) y lo omite solo para un cliente/producto
 * genuinamente nuevo que todavía no existe.
 */
export interface RecepcionOrdenInput {
  orderNumber: number
  fechaCargaPrevista: string
  presetKg: number
  camion: { id?: number; externalCode: string; patente: string; descripcion?: string; capacidadKg: number }
  chofer: { id?: number; externalCode: string; nombre: string; apellido: string; documento?: string }
  cliente: { id?: number; externalCode: string; razonSocial: string; contacto?: string }
  producto: { id?: number; externalCode: string; nombre: string; descripcion?: string }
}

export interface RecepcionOrdenResultado {
  id: number
  orderNumber: number
  estado: number
  fechaRecepcion: string
  detalleIntervaloSegundos: number | null
}

export async function recibirOrden(
  input: RecepcionOrdenInput,
  signal?: AbortSignal,
): Promise<RecepcionOrdenResultado> {
  const response = await httpClient.post<RecepcionOrdenResultado>('/api/v1/orders', input, { signal })
  return response.data
}

export interface TaraResultado {
  orderNumber: number
  estado: number
  taraKg: number
  fechaTara: string
  claveActivacion: number
}

export async function registrarTara(orderNumber: number, taraKg: number, signal?: AbortSignal): Promise<TaraResultado> {
  const response = await httpClient.post<TaraResultado>(`/api/v1/orders/${orderNumber}/tara`, { taraKg }, { signal })
  return response.data
}

export interface ActivacionResultado {
  orderNumber: number
  presetKg: number
  fechaActivacion: string
}

export async function activarOrden(
  orderNumber: number,
  clave: number,
  signal?: AbortSignal,
): Promise<ActivacionResultado> {
  const response = await httpClient.post<ActivacionResultado>(`/api/v1/orders/${orderNumber}/activacion`, { clave }, { signal })
  return response.data
}

export interface CierreResultado {
  orderNumber: number
  estado: number
  fechaFinCarga: string
}

export async function cerrarOrden(orderNumber: number, signal?: AbortSignal): Promise<CierreResultado> {
  const response = await httpClient.post<CierreResultado>(`/api/v1/orders/${orderNumber}/cierre`, {}, { signal })
  return response.data
}

export interface ConciliacionResultado {
  orderNumber: number
  taraKg: number | null
  pesoBrutoKg: number | null
  netoKg: number | null
  productoCargadoKg: number | null
  diferenciaKg: number | null
}

export async function registrarPesajeFinal(
  orderNumber: number,
  pesoBrutoKg: number,
  signal?: AbortSignal,
): Promise<ConciliacionResultado> {
  const response = await httpClient.post<ConciliacionResultado>(
    `/api/v1/orders/${orderNumber}/pesaje-final`,
    { pesoBrutoKg },
    { signal },
  )
  return response.data
}

/**
 * Modificacion de los datos de recepcion de una orden (ampliacion del ABM,
 * ROLE_SUPERVISOR exclusivo en el backend), permitida unicamente mientras
 * la orden este en estado 1 - el backend rechaza con 409 fuera de ese
 * estado. No incluye camion/chofer/cliente/producto ni orderNumber: mismo
 * contrato que OrdenModificacionRequest del backend.
 */
export interface ModificarOrdenInput {
  fechaCargaPrevista: string
  presetKg: number
}

export async function modificarOrden(
  orderNumber: number,
  input: ModificarOrdenInput,
  signal?: AbortSignal,
): Promise<OrdenDetalle> {
  const response = await httpClient.put<OrdenDetalle>(`/api/v1/orders/${orderNumber}`, input, { signal })
  return response.data
}

/**
 * Eliminacion de una orden (ampliacion del ABM, ROLE_SUPERVISOR
 * exclusivo), permitida unicamente mientras la orden este en estado 1 -
 * el backend rechaza con 409 fuera de ese estado.
 */
export async function eliminarOrden(orderNumber: number, signal?: AbortSignal): Promise<void> {
  await httpClient.delete(`/api/v1/orders/${orderNumber}`, { signal })
}
