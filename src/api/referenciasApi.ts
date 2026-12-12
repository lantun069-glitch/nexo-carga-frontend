import { httpClient } from './httpClient'

/**
 * Gestión de camiones/choferes y búsqueda de clientes/productos
 * (asistente de nueva orden). Ambos roles consultan; el alta de
 * camión/chofer es exclusiva de ROLE_SUPERVISOR en el backend - este
 * archivo no agrega ningún permiso nuevo, solo llama al contrato que
 * ya lo exige.
 */
export interface CamionResumen {
  id: number
  externalCode: string
  patente: string
  capacidadKg: number
}

export interface CamionDetalle {
  id: number
  externalCode: string
  patente: string
  descripcion: string | null
  capacidadKg: number
}

export interface Pagina<T> {
  content: T[]
  page: number
  size: number
  totalElements: number
  totalPages: number
}

export async function listarCamiones(
  buscar: string,
  page: number,
  signal?: AbortSignal,
): Promise<Pagina<CamionResumen>> {
  const response = await httpClient.get<Pagina<CamionResumen>>('/api/v1/camiones', {
    params: { buscar: buscar || undefined, page },
    signal,
  })
  return response.data
}

export async function obtenerCamion(id: number, signal?: AbortSignal): Promise<CamionDetalle> {
  const response = await httpClient.get<CamionDetalle>(`/api/v1/camiones/${id}`, { signal })
  return response.data
}

export interface CamionAltaInput {
  externalCode: string
  patente: string
  descripcion?: string
  capacidadKg: number
}

export async function crearCamion(input: CamionAltaInput, signal?: AbortSignal): Promise<CamionDetalle> {
  const response = await httpClient.post<CamionDetalle>('/api/v1/camiones', input, { signal })
  return response.data
}

export interface ChoferResumen {
  id: number
  externalCode: string
  nombre: string
  apellido: string
}

export interface ChoferDetalle {
  id: number
  externalCode: string
  nombre: string
  apellido: string
  documento: string | null
}

export async function listarChoferes(
  buscar: string,
  page: number,
  signal?: AbortSignal,
): Promise<Pagina<ChoferResumen>> {
  const response = await httpClient.get<Pagina<ChoferResumen>>('/api/v1/choferes', {
    params: { buscar: buscar || undefined, page },
    signal,
  })
  return response.data
}

export async function obtenerChofer(id: number, signal?: AbortSignal): Promise<ChoferDetalle> {
  const response = await httpClient.get<ChoferDetalle>(`/api/v1/choferes/${id}`, { signal })
  return response.data
}

export interface ChoferAltaInput {
  externalCode: string
  nombre: string
  apellido: string
  documento?: string
}

export async function crearChofer(input: ChoferAltaInput, signal?: AbortSignal): Promise<ChoferDetalle> {
  const response = await httpClient.post<ChoferDetalle>('/api/v1/choferes', input, { signal })
  return response.data
}

export interface ClienteResumen {
  id: number
  externalCode: string
  razonSocial: string
  contacto: string | null
}

export async function buscarClientes(buscar: string, signal?: AbortSignal): Promise<ClienteResumen[]> {
  const response = await httpClient.get<ClienteResumen[]>('/api/v1/clientes', {
    params: { buscar: buscar || undefined },
    signal,
  })
  return response.data
}

export interface ProductoResumen {
  id: number
  externalCode: string
  nombre: string
  descripcion: string | null
}

export async function buscarProductos(buscar: string, signal?: AbortSignal): Promise<ProductoResumen[]> {
  const response = await httpClient.get<ProductoResumen[]>('/api/v1/productos', {
    params: { buscar: buscar || undefined },
    signal,
  })
  return response.data
}
