import { useEffect, useRef } from 'react'

/**
 * Intervalo de actualización automática para vistas de monitoreo
 * (órdenes, alarmas). Un solo lugar para cambiarlo si hace falta.
 */
export const INTERVALO_POLLING_MS = 3000

/**
 * Algoritmo sin React, expuesto aparte para poder probarlo aislado.
 * Programa la siguiente ejecución recién cuando termina la anterior
 * (éxito o error) - nunca por reloj fijo. Si una consulta tarda más
 * que `intervalMs`, no se cancela ni se superpone con una nueva: se
 * espera a que termine y ahí se cuenta el intervalo antes de lanzar
 * la siguiente. Que `callback` rechace su promesa no interrumpe el
 * ciclo (ver el `finally`), pero las páginas que lo usan ya atrapan
 * sus propios errores internamente y nunca llegan a rechazar.
 */
export function crearCicloDePolling(callback: () => Promise<unknown> | unknown, intervalMs: number): () => void {
  let detenido = false
  let timeoutId: ReturnType<typeof setTimeout> | undefined

  async function ciclo() {
    try {
      await callback()
    } catch {
      // Intencional: un callback que rechace no corta el ciclo, solo
      // se registra que terminó (ver finally) y se sigue igual.
    } finally {
      if (!detenido) {
        timeoutId = setTimeout(ciclo, intervalMs)
      }
    }
  }

  timeoutId = setTimeout(ciclo, intervalMs)

  return function detener() {
    detenido = true
    if (timeoutId !== undefined) {
      clearTimeout(timeoutId)
    }
  }
}

/**
 * Envoltorio para componentes: siempre llama a la última versión de
 * `callback` (vía ref), sin reiniciar el ciclo en cada render. Si se
 * reiniciara cada vez que `callback` cambia de identidad (ej. cada
 * vez que cambia un filtro), se volvería a esperar `intervalMs`
 * completos desde cero en lugar de seguir el ciclo ya en marcha.
 */
export function usePolling(callback: () => Promise<unknown> | unknown, intervalMs: number): void {
  const callbackRef = useRef(callback)
  callbackRef.current = callback

  useEffect(() => {
    return crearCicloDePolling(() => callbackRef.current(), intervalMs)
  }, [intervalMs])
}
