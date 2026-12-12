/**
 * Validación de campo numérico equivalente a la del backend
 * (`@Digits(integer, fraction)` + opcionalmente `@Positive`), para
 * detectar del lado del cliente los mismos casos que el servidor
 * rechazaría (cifras enteras/decimales de más, o un valor que debe
 * ser mayor a 0) - nunca un límite más permisivo ni más estricto que
 * el real. El servidor sigue validando igual: esto solo evita un
 * viaje de red para el caso obvio y explica el límite en el mismo
 * lugar donde se completa el campo.
 */
export function validarDecimal(
  valorTexto: string,
  etiqueta: string,
  opciones: { enteros: number; decimales: number; mayorQueCero?: boolean },
): string | null {
  const texto = valorTexto.trim()
  if (texto === '') {
    return `Ingrese ${etiqueta}.`
  }
  const valor = Number(texto)
  if (Number.isNaN(valor)) {
    return `${etiqueta} debe ser un número.`
  }
  if (opciones.mayorQueCero && valor <= 0) {
    return `${etiqueta} debe ser mayor que 0.`
  }
  const sinSigno = texto.replace(/^-/, '')
  const [parteEntera, parteDecimal = ''] = sinSigno.split('.')
  const digitosEnteros = parteEntera.replace(/^0+(?=\d)/, '').length
  if (digitosEnteros > opciones.enteros) {
    return `${etiqueta} admite como máximo ${opciones.enteros} cifras enteras.`
  }
  if (parteDecimal.length > opciones.decimales) {
    return `${etiqueta} admite como máximo ${opciones.decimales} decimales.`
  }
  return null
}

/** Texto permanente con el límite real, para mostrar junto al campo antes de que haya ningún error. */
export function ayudaDecimal(opciones: { enteros: number; decimales: number; mayorQueCero?: boolean }): string {
  const minimo = opciones.mayorQueCero ? 'mayor que 0, ' : ''
  return `Valor ${minimo}con hasta ${opciones.enteros} cifras enteras y ${opciones.decimales} decimales.`
}

/** Validación de un entero dentro de un rango (equivalente a `@Min`/`@Max` del backend). */
export function validarEntero(
  valorTexto: string,
  etiqueta: string,
  opciones: { minimo: number; maximo: number },
): string | null {
  const texto = valorTexto.trim()
  if (texto === '') {
    return `Ingrese ${etiqueta}.`
  }
  const valor = Number(texto)
  if (!Number.isInteger(valor)) {
    return `${etiqueta} debe ser un número entero.`
  }
  if (valor < opciones.minimo || valor > opciones.maximo) {
    return `${etiqueta} debe estar entre ${opciones.minimo} y ${opciones.maximo}.`
  }
  return null
}
