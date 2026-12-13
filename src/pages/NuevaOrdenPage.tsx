import axios from 'axios'
import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  buscarClientes,
  buscarProductos,
  crearCamion,
  crearChofer,
  listarCamiones,
  listarChoferes,
  obtenerCamion,
  obtenerChofer,
  type CamionDetalle,
  type ChoferDetalle,
  type ClienteResumen,
  type ProductoResumen,
} from '../api/referenciasApi'
import { recibirOrden } from '../api/ordenDetalleApi'
import { AreaHeader } from '../components/AreaHeader'
import { erroresDeCampoPorNombre, mensajeDeErrorHttp } from '../utils/erroresApi'
import { ayudaDecimal, validarDecimal } from '../utils/validacion'
import './NuevaOrdenPage.css'

interface DatosPaso1 {
  orderNumber: string
  /** yyyy-MM-dd (valor nativo de <input type="date">), vacío = sin elegir. */
  fecha: string
  /** HH:mm en 24 horas (valor nativo de <input type="time">), vacío = sin elegir. */
  hora: string
  presetKg: string
  cliente: ClienteResumen | null
  clienteNuevoExternalCode: string
  clienteNuevoRazonSocial: string
  clienteEsNuevo: boolean
  producto: ProductoResumen | null
  productoNuevoExternalCode: string
  productoNuevoNombre: string
  productoEsNuevo: boolean
}

interface DatosPaso2 {
  camion: CamionDetalle | null
  camionBuscandoNuevo: boolean
  chofer: ChoferDetalle | null
  choferBuscandoNuevo: boolean
}

const PASO1_VACIO: DatosPaso1 = {
  orderNumber: '',
  fecha: '',
  hora: '',
  presetKg: '',
  cliente: null,
  clienteNuevoExternalCode: '',
  clienteNuevoRazonSocial: '',
  clienteEsNuevo: false,
  producto: null,
  productoNuevoExternalCode: '',
  productoNuevoNombre: '',
  productoEsNuevo: false,
}

const PASO2_VACIO: DatosPaso2 = {
  camion: null,
  camionBuscandoNuevo: false,
  chofer: null,
  choferBuscandoNuevo: false,
}

/**
 * Recepción de una orden nueva, en 3 pasos (ROLE_SUPERVISOR exclusivo,
 * igual que el backend). Los 3 pasos son del FORMULARIO, no estados
 * nuevos del circuito: la orden se crea una sola vez, al confirmar el
 * paso 3, con el mismo POST /orders de siempre.
 *
 * Camión/chofer/cliente/producto: todo registro ya existente (elegido
 * por búsqueda, o recién registrado por alta) se referencia por `id` -
 * el backend lo resuelve TAL CUAL está guardado y no lee ni actualiza
 * ningún otro campo de ese objeto (ver OrdenBusiness.resolverCamion y
 * análogos). Esto evita que un dato desactualizado del formulario
 * sobrescriba silenciosamente un registro compartido, incluso si otra
 * solicitud lo modificó mientras el asistente ya lo tenía seleccionado:
 * la orden usa el registro tal como está al confirmar, sin revertir esa
 * actualización. Los campos de un registro ya seleccionado se muestran
 * de solo lectura (nunca editables) porque elegirlo no habilita su
 * edición - no porque de ahí dependa evitar la sobrescritura (eso ya lo
 * garantiza el backend). Solo un cliente/producto genuinamente NUEVO
 * (sin id todavía) sigue el contrato de sincronización por externalCode
 * de siempre, que crea el registro. "Registrar nuevo" (camión/chofer)
 * sigue un camino aparte, con sus propios campos editables; el registro
 * recién creado por alta ya tiene su `id` real y se referencia igual.
 *
 * Nada de este formulario se guarda en localStorage/sessionStorage:
 * vive solo en memoria de este componente.
 */
/** Orden en el que se enfoca el primer campo invalido, por paso. */
const ORDEN_CAMPOS_PASO1 = ['orderNumber', 'fecha', 'presetKg', 'cliente', 'producto']
const ORDEN_CAMPOS_PASO2 = ['camion', 'chofer']

/**
 * Campos con id propio (orderNumber, presetKg) se enfocan directo;
 * el resto (fecha/cliente/producto/camion/chofer) vive dentro de un
 * fieldset con id `campo-<clave>` - se enfoca el primer control
 * focuseable que tenga adentro en ESE momento (cambia segun el modo:
 * buscador, "nuevo", o ya seleccionado).
 */
function enfocarCampo(clave: string) {
  const idsDirectos: Record<string, string> = { orderNumber: 'orderNumber', presetKg: 'presetKg' }
  setTimeout(() => {
    const el = idsDirectos[clave]
      ? document.getElementById(idsDirectos[clave])
      : document.getElementById(`campo-${clave}`)?.querySelector<HTMLElement>('input, select, textarea, button')
    el?.focus()
  }, 0)
}

export function NuevaOrdenPage() {
  const navigate = useNavigate()
  const [paso, setPaso] = useState<1 | 2 | 3>(1)
  const [datos1, setDatos1] = useState<DatosPaso1>(PASO1_VACIO)
  const [datos2, setDatos2] = useState<DatosPaso2>(PASO2_VACIO)
  const [erroresPaso, setErroresPaso] = useState<string[]>([])
  // No se marca ningun campo invalido solo por abrir el paso: recien
  // se activa la primera vez que "Siguiente" falla EN ESE paso, y a
  // partir de ahi los errores se recalculan solos con cada cambio de
  // datos (ver el useEffect de abajo), para que corregir un campo lo
  // limpie sin esperar a un nuevo intento de avance.
  const [intentoAvance, setIntentoAvance] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [errorEnvio, setErrorEnvio] = useState<string | null>(null)

  function validarPaso1(): string[] {
    const errores: string[] = []
    if (!datos1.orderNumber.trim() || Number.isNaN(Number(datos1.orderNumber))) errores.push('orderNumber')
    if (!datos1.fecha || !datos1.hora) errores.push('fecha')
    if (validarDecimal(datos1.presetKg, 'el preset', { enteros: 12, decimales: 3, mayorQueCero: true }))
      errores.push('presetKg')
    if (datos1.clienteEsNuevo) {
      if (!datos1.clienteNuevoExternalCode.trim() || !datos1.clienteNuevoRazonSocial.trim()) errores.push('cliente')
    } else if (!datos1.cliente) {
      errores.push('cliente')
    }
    if (datos1.productoEsNuevo) {
      if (!datos1.productoNuevoExternalCode.trim() || !datos1.productoNuevoNombre.trim()) errores.push('producto')
    } else if (!datos1.producto) {
      errores.push('producto')
    }
    return errores
  }

  function validarPaso2(): string[] {
    const errores: string[] = []
    if (!datos2.camion) errores.push('camion')
    if (!datos2.chofer) errores.push('chofer')
    return errores
  }

  // Recalcula los errores del paso actual con cada cambio de datos,
  // pero solo despues del primer intento fallido de avanzar - antes
  // de eso, erroresPaso se mantiene vacio (ver irSiguiente/el efecto
  // de cambio de paso, mas abajo).
  useEffect(() => {
    if (!intentoAvance) return
    const errores = paso === 1 ? validarPaso1() : paso === 2 ? validarPaso2() : []
    setErroresPaso(errores)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [datos1, datos2, intentoAvance, paso])

  function irSiguiente() {
    const errores = paso === 1 ? validarPaso1() : paso === 2 ? validarPaso2() : []
    setErroresPaso(errores)
    if (errores.length > 0) {
      setIntentoAvance(true)
      const orden = paso === 1 ? ORDEN_CAMPOS_PASO1 : ORDEN_CAMPOS_PASO2
      const primero = orden.find((c) => errores.includes(c))
      if (primero) enfocarCampo(primero)
      return
    }
    setIntentoAvance(false)
    setErroresPaso([])
    setPaso((p) => (p === 1 ? 2 : p === 2 ? 3 : p))
  }

  function irAnterior() {
    setIntentoAvance(false)
    setErroresPaso([])
    setPaso((p) => (p === 3 ? 2 : p === 2 ? 1 : p))
  }

  /**
   * Contrato de fechaCargaPrevista (OrdenRecepcionRequest): ISO-8601
   * local SIN offset, ej. "2026-11-03T08:30". datos1.fecha/datos1.hora
   * ya vienen en ese formato directo de los controles nativos
   * (<input type="date">/<input type="time">) - no hay conversión de
   * zona horaria en ningún paso, nunca se interpreta como UTC.
   */
  function fechaCargaISO(): string {
    return `${datos1.fecha}T${datos1.hora}`
  }

  function handleConfirmar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (enviando) return
    if (!datos2.camion || !datos2.chofer) return // ya validado en el paso 2
    setEnviando(true)
    setErrorEnvio(null)

    recibirOrden({
      orderNumber: Number(datos1.orderNumber),
      fechaCargaPrevista: fechaCargaISO(),
      presetKg: Number(datos1.presetKg),
      // camion/chofer siempre llegan con id real (ya sea de una busqueda o
      // de un alta recien hecha): se referencian, nunca se sincronizan.
      camion: {
        id: datos2.camion.id,
        externalCode: datos2.camion.externalCode,
        patente: datos2.camion.patente,
        descripcion: datos2.camion.descripcion ?? undefined,
        capacidadKg: datos2.camion.capacidadKg,
      },
      chofer: {
        id: datos2.chofer.id,
        externalCode: datos2.chofer.externalCode,
        nombre: datos2.chofer.nombre,
        apellido: datos2.chofer.apellido,
        documento: datos2.chofer.documento ?? undefined,
      },
      // cliente/producto: con id si se eligio uno existente (referencia);
      // sin id si es "nuevo" (sincroniza y lo crea, contrato de siempre).
      cliente: datos1.clienteEsNuevo
        ? { externalCode: datos1.clienteNuevoExternalCode.trim(), razonSocial: datos1.clienteNuevoRazonSocial.trim() }
        : { id: datos1.cliente!.id, externalCode: datos1.cliente!.externalCode, razonSocial: datos1.cliente!.razonSocial },
      producto: datos1.productoEsNuevo
        ? { externalCode: datos1.productoNuevoExternalCode.trim(), nombre: datos1.productoNuevoNombre.trim() }
        : { id: datos1.producto!.id, externalCode: datos1.producto!.externalCode, nombre: datos1.producto!.nombre },
    })
      .then((resultado) => {
        navigate(`/ordenes/${resultado.orderNumber}`)
      })
      .catch((err) => {
        // Los datos del formulario no se tocan: el usuario puede
        // corregir y reintentar sin volver a escribir todo.
        setErrorEnvio(mensajeDeError(err))
        setEnviando(false)
      })
  }

  return (
    <>
      <AreaHeader
        area="Circuito de órdenes"
        ruta={[{ etiqueta: 'Panel', to: '/panel' }, { etiqueta: 'Órdenes', to: '/ordenes' }, { etiqueta: 'Nueva orden' }]}
      />
      <main className="nueva-orden-page" id="contenido">
        <h1>Recepción de orden</h1>

        <ol className="asistente-pasos" aria-label="Paso actual">
          {['Datos de la orden', 'Transporte', 'Revisar y confirmar'].map((etiqueta, i) => (
            <li
              key={etiqueta}
              className={paso === i + 1 ? 'asistente-paso asistente-paso-actual' : paso > i + 1 ? 'asistente-paso asistente-paso-hecho' : 'asistente-paso'}
              aria-current={paso === i + 1 ? 'step' : undefined}
            >
              <span className="asistente-paso-numero">{i + 1}</span>
              {etiqueta}
            </li>
          ))}
        </ol>

        {erroresPaso.length > 0 && (
          <div className="state-error" role="alert">
            Complete los campos marcados antes de continuar.
          </div>
        )}

        {paso === 1 && <Paso1 datos={datos1} onCambiar={setDatos1} errores={erroresPaso} />}
        {paso === 2 && <Paso2 datos={datos2} onCambiar={setDatos2} errores={erroresPaso} />}
        {paso === 3 && (
          <Paso3Confirmar
            datos1={datos1}
            datos2={datos2}
            fechaIso={fechaCargaISO()}
            enviando={enviando}
            errorEnvio={errorEnvio}
            onSubmit={handleConfirmar}
          />
        )}

        <div className="asistente-navegacion">
          {paso > 1 && (
            <button type="button" className="btn btn-secondary" onClick={irAnterior} disabled={enviando}>
              ← Anterior
            </button>
          )}
          {paso < 3 && (
            <button type="button" className="btn btn-primary" onClick={irSiguiente}>
              Siguiente →
            </button>
          )}
        </div>
      </main>
    </>
  )
}

function Paso1({
  datos,
  onCambiar,
  errores,
}: {
  datos: DatosPaso1
  onCambiar: (d: DatosPaso1) => void
  errores: string[]
}) {
  return (
    <section className="asistente-seccion">
      <h2>Paso 1 — Datos de la orden</h2>

      <div className="form-campo">
        <label htmlFor="orderNumber">Número de orden</label>
        <input
          id="orderNumber"
          type="number"
          value={datos.orderNumber}
          onChange={(e) => onCambiar({ ...datos, orderNumber: e.target.value })}
          aria-invalid={errores.includes('orderNumber')}
          aria-describedby={errores.includes('orderNumber') ? 'orderNumber-error' : undefined}
        />
        {errores.includes('orderNumber') && (
          <p className="campo-error" id="orderNumber-error" role="alert">
            Ingrese un número de orden válido.
          </p>
        )}
      </div>

      <fieldset className="asistente-fecha" id="campo-fecha">
        <legend>Fecha y hora previstas de carga</legend>

        <div className="asistente-fecha-fila">
          <div className="form-campo">
            <label htmlFor="fecha-fecha">Fecha</label>
            <input
              id="fecha-fecha"
              type="date"
              value={datos.fecha}
              onChange={(e) => onCambiar({ ...datos, fecha: e.target.value })}
              aria-invalid={errores.includes('fecha')}
              aria-describedby={errores.includes('fecha') ? 'fecha-error' : undefined}
            />
          </div>
          <SelectorHora
            hora={datos.hora}
            onCambiar={(hora) => onCambiar({ ...datos, hora })}
            invalido={errores.includes('fecha')}
          />
        </div>

        <p className="asistente-nota">
          Hora local de Argentina, siempre en formato 24 horas (no depende del idioma del navegador).
        </p>
        {errores.includes('fecha') && (
          <p className="campo-error" id="fecha-error" role="alert">
            Complete la fecha y la hora.
          </p>
        )}
      </fieldset>

      <div className="form-campo">
        <label htmlFor="presetKg">Cantidad prevista de carga (kg)</label>
        <input
          id="presetKg"
          type="number"
          step="0.001"
          value={datos.presetKg}
          onChange={(e) => onCambiar({ ...datos, presetKg: e.target.value })}
          aria-invalid={errores.includes('presetKg')}
          aria-describedby={errores.includes('presetKg') ? 'presetKg-ayuda presetKg-error' : 'presetKg-ayuda'}
        />
        {errores.includes('presetKg') && (
          <p className="campo-error" id="presetKg-error" role="alert">
            Ingrese una cantidad mayor a cero, con hasta 12 cifras enteras y 3 decimales.
          </p>
        )}
        <p className="form-campo-ayuda" id="presetKg-ayuda">
          Preset: la cantidad objetivo que se espera cargar en esta orden, en kilogramos.{' '}
          {ayudaDecimal({ enteros: 12, decimales: 3, mayorQueCero: true })}
        </p>
      </div>

      <SelectorCliente datos={datos} onCambiar={onCambiar} invalido={errores.includes('cliente')} />
      <SelectorProducto datos={datos} onCambiar={onCambiar} invalido={errores.includes('producto')} />
    </section>
  )
}

const HORAS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'))
const MINUTOS = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'))

/**
 * Hora prevista con dos <select> (hora 00-23, minuto 00-59) en vez de
 * <input type="time">: el control nativo muestra 12 h con AM/PM o
 * 24 h segun el idioma/sistema de quien lo use (comprobado en
 * Firefox con locale en-US) - no hay forma de forzar 24 h desde la
 * aplicacion con ese control. Los <select> con opciones "00".."23"/
 * "00".."59" son texto literal: siempre inequivoco, sin importar el
 * navegador. datos.hora sigue siendo "HH:mm" o "" (mismo contrato que
 * antes, mismo fechaCargaISO); el estado local (horaParte/minutoParte)
 * existe solo para no perder la hora ya elegida mientras el minuto
 * todavia no se eligio (y viceversa) - si se derivaran directo de
 * datos.hora, elegir la hora antes del minuto la "borraria" en
 * pantalla porque el string combinado todavia no es valido.
 */
function SelectorHora({
  hora,
  onCambiar,
  invalido,
}: {
  hora: string
  onCambiar: (hora: string) => void
  invalido: boolean
}) {
  const [horaParte, setHoraParte] = useState(() => hora.split(':')[0] ?? '')
  const [minutoParte, setMinutoParte] = useState(() => hora.split(':')[1] ?? '')

  function cambiarHora(nuevaHora: string) {
    setHoraParte(nuevaHora)
    onCambiar(nuevaHora && minutoParte ? `${nuevaHora}:${minutoParte}` : '')
  }

  function cambiarMinuto(nuevoMinuto: string) {
    setMinutoParte(nuevoMinuto)
    onCambiar(horaParte && nuevoMinuto ? `${horaParte}:${nuevoMinuto}` : '')
  }

  return (
    <fieldset className="asistente-hora-prevista" id="campo-hora-prevista">
      <legend>Hora prevista</legend>
      <div className="asistente-fecha-fila">
        <div className="form-campo">
          <label htmlFor="fecha-hora-h">Hora (0-23)</label>
          <select
            id="fecha-hora-h"
            value={horaParte}
            onChange={(e) => cambiarHora(e.target.value)}
            aria-invalid={invalido}
            aria-describedby={invalido ? 'fecha-error' : undefined}
          >
            <option value="">Elegir hora</option>
            {HORAS.map((h) => (
              <option key={h} value={h}>
                {h}
              </option>
            ))}
          </select>
        </div>
        <div className="form-campo">
          <label htmlFor="fecha-hora-m">Minuto (0-59)</label>
          <select
            id="fecha-hora-m"
            value={minutoParte}
            onChange={(e) => cambiarMinuto(e.target.value)}
            aria-invalid={invalido}
            aria-describedby={invalido ? 'fecha-error' : undefined}
          >
            <option value="">Elegir minuto</option>
            {MINUTOS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>
      </div>
    </fieldset>
  )
}

function SelectorCliente({
  datos,
  onCambiar,
  invalido,
}: {
  datos: DatosPaso1
  onCambiar: (d: DatosPaso1) => void
  invalido: boolean
}) {
  const [texto, setTexto] = useState('')
  const [resultados, setResultados] = useState<ClienteResumen[]>([])
  const [buscando, setBuscando] = useState(false)
  const [buscado, setBuscado] = useState(false)
  const [errorBusqueda, setErrorBusqueda] = useState<string | null>(null)

  function buscar() {
    setBuscando(true)
    setErrorBusqueda(null)
    buscarClientes(texto)
      .then((r) => {
        setResultados(r)
        setBuscado(true)
      })
      .catch((err) => setErrorBusqueda(mensajeDeErrorBusqueda(err)))
      .finally(() => setBuscando(false))
  }

  if (datos.clienteEsNuevo) {
    const faltaCode = invalido && !datos.clienteNuevoExternalCode.trim()
    const faltaRazon = invalido && !datos.clienteNuevoRazonSocial.trim()
    return (
      <fieldset
        id="campo-cliente"
        className={invalido ? 'asistente-fieldset asistente-invalido' : 'asistente-fieldset'}
      >
        <legend>Cliente (nuevo)</legend>
        <div className="form-campo">
          <label htmlFor="cliente-nuevo-code">Código externo</label>
          <input
            id="cliente-nuevo-code"
            value={datos.clienteNuevoExternalCode}
            maxLength={100}
            onChange={(e) => onCambiar({ ...datos, clienteNuevoExternalCode: e.target.value })}
            aria-invalid={faltaCode}
            aria-describedby={invalido ? 'cliente-nuevo-error' : undefined}
          />
        </div>
        <div className="form-campo">
          <label htmlFor="cliente-nuevo-razon">Razón social</label>
          <input
            id="cliente-nuevo-razon"
            value={datos.clienteNuevoRazonSocial}
            maxLength={150}
            onChange={(e) => onCambiar({ ...datos, clienteNuevoRazonSocial: e.target.value })}
            aria-invalid={faltaRazon}
            aria-describedby={invalido ? 'cliente-nuevo-error' : undefined}
          />
        </div>
        {invalido && (
          <p className="campo-error" id="cliente-nuevo-error" role="alert">
            Complete el código externo y la razón social.
          </p>
        )}
        <div className="form-acciones">
          <button type="button" className="btn-link" onClick={() => onCambiar({ ...datos, clienteEsNuevo: false })}>
            Seleccionar uno existente en su lugar
          </button>
        </div>
      </fieldset>
    )
  }

  if (datos.cliente) {
    return (
      <fieldset id="campo-cliente" className="asistente-fieldset">
        <legend>Cliente</legend>
        <p className="asistente-nota">Registro seleccionado (solo lectura):</p>
        <div className="asistente-resumen-registro">
          <strong>{datos.cliente.razonSocial}</strong> ({datos.cliente.externalCode})
        </div>
        <div className="form-acciones">
          <button type="button" className="btn-link" onClick={() => onCambiar({ ...datos, cliente: null })}>
            Cambiar selección
          </button>
        </div>
      </fieldset>
    )
  }

  return (
    <fieldset
      id="campo-cliente"
      className={invalido ? 'asistente-fieldset asistente-invalido' : 'asistente-fieldset'}
    >
      <legend>Cliente</legend>
      <p className="asistente-nota">
        Buscar no selecciona el cliente: elija "Seleccionar" en el resultado que corresponda.
      </p>
      <div className="asistente-buscador">
        <label htmlFor="cliente-buscar" className="visually-hidden">
          Buscar cliente por código o razón social
        </label>
        <input
          id="cliente-buscar"
          placeholder="Buscar por código o razón social"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          aria-invalid={invalido}
          aria-describedby={invalido ? 'cliente-error' : undefined}
        />
        <button type="button" className="btn btn-secondary" onClick={buscar} disabled={buscando}>
          {buscando ? 'Buscando…' : 'Buscar'}
        </button>
      </div>
      {errorBusqueda && (
        <p className="campo-error" role="alert">
          {errorBusqueda}
        </p>
      )}
      {!errorBusqueda && !buscado && !buscando && (
        <p className="asistente-nota">Ingrese un texto y presione "Buscar".</p>
      )}
      {!errorBusqueda && buscado && resultados.length === 0 && (
        <p className="asistente-nota" role="status">
          No se encontraron coincidencias para "{texto}".
        </p>
      )}
      {resultados.length > 0 && (
        <ul className="asistente-resultados">
          {resultados.map((c) => (
            <li key={c.id}>
              <span>
                {c.razonSocial} ({c.externalCode})
              </span>
              <button type="button" className="btn-link" onClick={() => onCambiar({ ...datos, cliente: c })}>
                Seleccionar
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="form-acciones">
        <button type="button" className="btn-link" onClick={() => onCambiar({ ...datos, clienteEsNuevo: true })}>
          Ingresar un cliente nuevo
        </button>
      </div>
      {invalido && (
        <p className="campo-error" id="cliente-error" role="alert">
          Seleccione un cliente existente o ingrese uno nuevo.
        </p>
      )}
    </fieldset>
  )
}

function SelectorProducto({
  datos,
  onCambiar,
  invalido,
}: {
  datos: DatosPaso1
  onCambiar: (d: DatosPaso1) => void
  invalido: boolean
}) {
  const [texto, setTexto] = useState('')
  const [resultados, setResultados] = useState<ProductoResumen[]>([])
  const [buscando, setBuscando] = useState(false)
  const [buscado, setBuscado] = useState(false)
  const [errorBusqueda, setErrorBusqueda] = useState<string | null>(null)

  function buscar() {
    setBuscando(true)
    setErrorBusqueda(null)
    buscarProductos(texto)
      .then((r) => {
        setResultados(r)
        setBuscado(true)
      })
      .catch((err) => setErrorBusqueda(mensajeDeErrorBusqueda(err)))
      .finally(() => setBuscando(false))
  }

  if (datos.productoEsNuevo) {
    const faltaCode = invalido && !datos.productoNuevoExternalCode.trim()
    const faltaNombre = invalido && !datos.productoNuevoNombre.trim()
    return (
      <fieldset
        id="campo-producto"
        className={invalido ? 'asistente-fieldset asistente-invalido' : 'asistente-fieldset'}
      >
        <legend>Producto (nuevo)</legend>
        <div className="form-campo">
          <label htmlFor="producto-nuevo-code">Código externo</label>
          <input
            id="producto-nuevo-code"
            value={datos.productoNuevoExternalCode}
            maxLength={100}
            onChange={(e) => onCambiar({ ...datos, productoNuevoExternalCode: e.target.value })}
            aria-invalid={faltaCode}
            aria-describedby={invalido ? 'producto-nuevo-error' : undefined}
          />
        </div>
        <div className="form-campo">
          <label htmlFor="producto-nuevo-nombre">Nombre</label>
          <input
            id="producto-nuevo-nombre"
            value={datos.productoNuevoNombre}
            maxLength={150}
            onChange={(e) => onCambiar({ ...datos, productoNuevoNombre: e.target.value })}
            aria-invalid={faltaNombre}
            aria-describedby={invalido ? 'producto-nuevo-error' : undefined}
          />
        </div>
        {invalido && (
          <p className="campo-error" id="producto-nuevo-error" role="alert">
            Complete el código externo y el nombre.
          </p>
        )}
        <div className="form-acciones">
          <button type="button" className="btn-link" onClick={() => onCambiar({ ...datos, productoEsNuevo: false })}>
            Seleccionar uno existente en su lugar
          </button>
        </div>
      </fieldset>
    )
  }

  if (datos.producto) {
    return (
      <fieldset id="campo-producto" className="asistente-fieldset">
        <legend>Producto</legend>
        <p className="asistente-nota">Registro seleccionado (solo lectura):</p>
        <div className="asistente-resumen-registro">
          <strong>{datos.producto.nombre}</strong> ({datos.producto.externalCode})
        </div>
        <div className="form-acciones">
          <button type="button" className="btn-link" onClick={() => onCambiar({ ...datos, producto: null })}>
            Cambiar selección
          </button>
        </div>
      </fieldset>
    )
  }

  return (
    <fieldset
      id="campo-producto"
      className={invalido ? 'asistente-fieldset asistente-invalido' : 'asistente-fieldset'}
    >
      <legend>Producto</legend>
      <p className="asistente-nota">
        Buscar no selecciona el producto: elija "Seleccionar" en el resultado que corresponda.
      </p>
      <div className="asistente-buscador">
        <label htmlFor="producto-buscar" className="visually-hidden">
          Buscar producto por código o nombre
        </label>
        <input
          id="producto-buscar"
          placeholder="Buscar por código o nombre"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          aria-invalid={invalido}
          aria-describedby={invalido ? 'producto-error' : undefined}
        />
        <button type="button" className="btn btn-secondary" onClick={buscar} disabled={buscando}>
          {buscando ? 'Buscando…' : 'Buscar'}
        </button>
      </div>
      {errorBusqueda && (
        <p className="campo-error" role="alert">
          {errorBusqueda}
        </p>
      )}
      {!errorBusqueda && !buscado && !buscando && (
        <p className="asistente-nota">Ingrese un texto y presione "Buscar".</p>
      )}
      {!errorBusqueda && buscado && resultados.length === 0 && (
        <p className="asistente-nota" role="status">
          No se encontraron coincidencias para "{texto}".
        </p>
      )}
      {resultados.length > 0 && (
        <ul className="asistente-resultados">
          {resultados.map((p) => (
            <li key={p.id}>
              <span>
                {p.nombre} ({p.externalCode})
              </span>
              <button type="button" className="btn-link" onClick={() => onCambiar({ ...datos, producto: p })}>
                Seleccionar
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="form-acciones">
        <button type="button" className="btn-link" onClick={() => onCambiar({ ...datos, productoEsNuevo: true })}>
          Ingresar un producto nuevo
        </button>
      </div>
      {invalido && (
        <p className="campo-error" id="producto-error" role="alert">
          Seleccione un producto existente o ingrese uno nuevo.
        </p>
      )}
    </fieldset>
  )
}

function Paso2({
  datos,
  onCambiar,
  errores,
}: {
  datos: DatosPaso2
  onCambiar: (d: DatosPaso2) => void
  errores: string[]
}) {
  return (
    <section className="asistente-seccion">
      <h2>Paso 2 — Transporte</h2>
      <SelectorCamion datos={datos} onCambiar={onCambiar} invalido={errores.includes('camion')} />
      <SelectorChofer datos={datos} onCambiar={onCambiar} invalido={errores.includes('chofer')} />
    </section>
  )
}

function SelectorCamion({
  datos,
  onCambiar,
  invalido,
}: {
  datos: DatosPaso2
  onCambiar: (d: DatosPaso2) => void
  invalido: boolean
}) {
  const [texto, setTexto] = useState('')
  const [resultados, setResultados] = useState<CamionDetalle[]>([])
  const [buscando, setBuscando] = useState(false)
  const [buscado, setBuscado] = useState(false)
  const [nuevoExternalCode, setNuevoExternalCode] = useState('')
  const [nuevoPatente, setNuevoPatente] = useState('')
  const [nuevaDescripcion, setNuevaDescripcion] = useState('')
  const [nuevoCapacidad, setNuevoCapacidad] = useState('')
  const [registrando, setRegistrando] = useState(false)
  const [errorAlta, setErrorAlta] = useState<string | null>(null)
  const [erroresAlta, setErroresAlta] = useState<Record<string, string>>({})
  const [errorBusqueda, setErrorBusqueda] = useState<string | null>(null)
  const [errorSeleccion, setErrorSeleccion] = useState<string | null>(null)

  function buscar() {
    setBuscando(true)
    setErrorBusqueda(null)
    listarCamiones(texto, 0)
      .then((p) => {
        setResultados(p.content.map((c) => ({ ...c, descripcion: null })))
        setBuscado(true)
      })
      .catch((err) => setErrorBusqueda(mensajeDeErrorBusqueda(err)))
      .finally(() => setBuscando(false))
  }

  function seleccionar(id: number) {
    setErrorSeleccion(null)
    obtenerCamion(id)
      .then((c) => onCambiar({ ...datos, camion: c }))
      .catch((err) => setErrorSeleccion(mensajeDeErrorBusqueda(err)))
  }

  function registrarNuevo() {
    if (registrando) return
    const errores: Record<string, string> = {}
    if (!nuevoExternalCode.trim()) errores.externalCode = 'Ingrese el código externo.'
    if (!nuevoPatente.trim()) errores.patente = 'Ingrese la patente.'
    const errorCapacidad = validarDecimal(nuevoCapacidad, 'La capacidad', { enteros: 12, decimales: 3, mayorQueCero: true })
    if (errorCapacidad) errores.capacidad = errorCapacidad
    setErroresAlta(errores)
    if (Object.keys(errores).length > 0) {
      const primerCampo = errores.externalCode ? 'camion-nuevo-code' : errores.patente ? 'camion-nuevo-patente' : 'camion-nuevo-capacidad'
      document.getElementById(primerCampo)?.focus()
      return
    }
    setRegistrando(true)
    setErrorAlta(null)
    crearCamion({
      externalCode: nuevoExternalCode.trim(),
      patente: nuevoPatente.trim(),
      descripcion: nuevaDescripcion.trim() || undefined,
      capacidadKg: Number(nuevoCapacidad),
    })
      .then((c) => {
        onCambiar({ ...datos, camion: c, camionBuscandoNuevo: false })
      })
      .catch((err) => {
        const porCampo = erroresDeCampoPorNombre(err)
        setErroresAlta({
          externalCode: porCampo.externalCode ?? '',
          patente: porCampo.patente ?? '',
          descripcion: porCampo.descripcion ?? '',
          capacidad: porCampo.capacidadKg ?? '',
        })
        setErrorAlta(mensajeDeErrorAlta(err))
      })
      .finally(() => setRegistrando(false))
  }

  if (datos.camion) {
    return (
      <fieldset id="campo-camion" className="asistente-fieldset">
        <legend>Camión</legend>
        <p className="asistente-nota">Registro seleccionado (solo lectura):</p>
        <div className="asistente-resumen-registro">
          <strong>{datos.camion.patente}</strong> ({datos.camion.externalCode}) — capacidad {datos.camion.capacidadKg} kg
          <br />
          Descripción: {datos.camion.descripcion ?? 'No informada'}
        </div>
        <div className="form-acciones">
          <button type="button" className="btn-link" onClick={() => onCambiar({ ...datos, camion: null })}>
            Cambiar selección
          </button>
        </div>
      </fieldset>
    )
  }

  if (datos.camionBuscandoNuevo) {
    return (
      <fieldset id="campo-camion" className={invalido ? 'asistente-fieldset asistente-invalido' : 'asistente-fieldset'}>
        <legend>Camión (nuevo)</legend>
        <p className="asistente-nota">
          Al registrar, el camión queda guardado de inmediato, aunque después no termine de completar la orden.
        </p>
        <div className="form-campo">
          <label htmlFor="camion-nuevo-code">Código externo</label>
          <input
            id="camion-nuevo-code"
            value={nuevoExternalCode}
            maxLength={100}
            onChange={(e) => {
              setNuevoExternalCode(e.target.value)
              if (erroresAlta.externalCode) setErroresAlta((p) => ({ ...p, externalCode: '' }))
            }}
            aria-invalid={Boolean(erroresAlta.externalCode)}
            aria-describedby={erroresAlta.externalCode ? 'camion-nuevo-code-error' : undefined}
          />
          {erroresAlta.externalCode && (
            <p className="campo-error" id="camion-nuevo-code-error" role="alert">
              {erroresAlta.externalCode}
            </p>
          )}
        </div>
        <div className="form-campo">
          <label htmlFor="camion-nuevo-patente">Patente</label>
          <input
            id="camion-nuevo-patente"
            value={nuevoPatente}
            maxLength={20}
            onChange={(e) => {
              setNuevoPatente(e.target.value)
              if (erroresAlta.patente) setErroresAlta((p) => ({ ...p, patente: '' }))
            }}
            aria-invalid={Boolean(erroresAlta.patente)}
            aria-describedby={erroresAlta.patente ? 'camion-nuevo-patente-error' : undefined}
          />
          {erroresAlta.patente && (
            <p className="campo-error" id="camion-nuevo-patente-error" role="alert">
              {erroresAlta.patente}
            </p>
          )}
        </div>
        <div className="form-campo">
          <label htmlFor="camion-nuevo-descripcion">Descripción (opcional)</label>
          <input
            id="camion-nuevo-descripcion"
            value={nuevaDescripcion}
            maxLength={255}
            onChange={(e) => {
              setNuevaDescripcion(e.target.value)
              if (erroresAlta.descripcion) setErroresAlta((p) => ({ ...p, descripcion: '' }))
            }}
            aria-invalid={Boolean(erroresAlta.descripcion)}
            aria-describedby={erroresAlta.descripcion ? 'camion-nuevo-descripcion-error' : undefined}
          />
          {erroresAlta.descripcion && (
            <p className="campo-error" id="camion-nuevo-descripcion-error" role="alert">
              {erroresAlta.descripcion}
            </p>
          )}
        </div>
        <div className="form-campo">
          <label htmlFor="camion-nuevo-capacidad">Capacidad (kg)</label>
          <input
            id="camion-nuevo-capacidad"
            type="number"
            step="0.001"
            value={nuevoCapacidad}
            onChange={(e) => {
              setNuevoCapacidad(e.target.value)
              if (erroresAlta.capacidad) setErroresAlta((p) => ({ ...p, capacidad: '' }))
            }}
            aria-invalid={Boolean(erroresAlta.capacidad)}
            aria-describedby={erroresAlta.capacidad ? 'camion-nuevo-capacidad-ayuda camion-nuevo-capacidad-error' : 'camion-nuevo-capacidad-ayuda'}
          />
          <p className="form-campo-ayuda" id="camion-nuevo-capacidad-ayuda">
            {ayudaDecimal({ enteros: 12, decimales: 3, mayorQueCero: true })}
          </p>
          {erroresAlta.capacidad && (
            <p className="campo-error" id="camion-nuevo-capacidad-error" role="alert">
              {erroresAlta.capacidad}
            </p>
          )}
        </div>
        {errorAlta && (
          <p className="state-error" role="alert">
            {errorAlta}
          </p>
        )}
        <div className="form-acciones">
          <button type="button" className="btn btn-primary" onClick={registrarNuevo} disabled={registrando}>
            {registrando ? 'Registrando…' : 'Registrar camión'}
          </button>
          <button type="button" className="btn-link" onClick={() => onCambiar({ ...datos, camionBuscandoNuevo: false })}>
            Buscar uno existente en su lugar
          </button>
        </div>
      </fieldset>
    )
  }

  return (
    <fieldset id="campo-camion" className={invalido ? 'asistente-fieldset asistente-invalido' : 'asistente-fieldset'}>
      <legend>Camión</legend>
      <p className="asistente-nota">
        Buscar no selecciona el camión: elija "Seleccionar" en el resultado que corresponda.
      </p>
      <div className="asistente-buscador">
        <label htmlFor="camion-buscar" className="visually-hidden">
          Buscar camión por código externo o patente
        </label>
        <input
          id="camion-buscar"
          placeholder="Buscar por código externo o patente"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          aria-invalid={invalido}
          aria-describedby={invalido ? 'camion-error' : undefined}
        />
        <button type="button" className="btn btn-secondary" onClick={buscar} disabled={buscando}>
          {buscando ? 'Buscando…' : 'Buscar'}
        </button>
      </div>
      {errorBusqueda && (
        <p className="campo-error" role="alert">
          {errorBusqueda}
        </p>
      )}
      {errorSeleccion && (
        <p className="campo-error" role="alert">
          {errorSeleccion}
        </p>
      )}
      {!errorBusqueda && !buscado && !buscando && (
        <p className="asistente-nota">Ingrese un texto y presione "Buscar".</p>
      )}
      {!errorBusqueda && buscado && resultados.length === 0 && (
        <p className="asistente-nota" role="status">
          No se encontraron coincidencias para "{texto}".
        </p>
      )}
      {resultados.length > 0 && (
        <ul className="asistente-resultados">
          {resultados.map((c) => (
            <li key={c.id}>
              <span>
                {c.patente} ({c.externalCode})
              </span>
              <button type="button" className="btn-link" onClick={() => seleccionar(c.id)}>
                Seleccionar
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="form-acciones">
        <button type="button" className="btn-link" onClick={() => onCambiar({ ...datos, camionBuscandoNuevo: true })}>
          Registrar nuevo
        </button>
      </div>
      {invalido && (
        <p className="campo-error" id="camion-error" role="alert">
          Seleccione un camión existente o registre uno nuevo.
        </p>
      )}
    </fieldset>
  )
}

function SelectorChofer({
  datos,
  onCambiar,
  invalido,
}: {
  datos: DatosPaso2
  onCambiar: (d: DatosPaso2) => void
  invalido: boolean
}) {
  const [texto, setTexto] = useState('')
  const [resultados, setResultados] = useState<ChoferDetalle[]>([])
  const [buscando, setBuscando] = useState(false)
  const [buscado, setBuscado] = useState(false)
  const [nuevoExternalCode, setNuevoExternalCode] = useState('')
  const [nuevoNombre, setNuevoNombre] = useState('')
  const [nuevoApellido, setNuevoApellido] = useState('')
  const [nuevoDocumento, setNuevoDocumento] = useState('')
  const [registrando, setRegistrando] = useState(false)
  const [errorAlta, setErrorAlta] = useState<string | null>(null)
  const [erroresAlta, setErroresAlta] = useState<Record<string, string>>({})
  const [errorBusqueda, setErrorBusqueda] = useState<string | null>(null)
  const [errorSeleccion, setErrorSeleccion] = useState<string | null>(null)

  function buscar() {
    setBuscando(true)
    setErrorBusqueda(null)
    listarChoferes(texto, 0)
      .then((p) => {
        setResultados(p.content.map((c) => ({ ...c, documento: null })))
        setBuscado(true)
      })
      .catch((err) => setErrorBusqueda(mensajeDeErrorBusqueda(err)))
      .finally(() => setBuscando(false))
  }

  function seleccionar(id: number) {
    setErrorSeleccion(null)
    obtenerChofer(id)
      .then((c) => onCambiar({ ...datos, chofer: c }))
      .catch((err) => setErrorSeleccion(mensajeDeErrorBusqueda(err)))
  }

  function registrarNuevo() {
    if (registrando) return
    const errores: Record<string, string> = {}
    if (!nuevoExternalCode.trim()) errores.externalCode = 'Ingrese el código externo.'
    if (!nuevoNombre.trim()) errores.nombre = 'Ingrese el nombre.'
    if (!nuevoApellido.trim()) errores.apellido = 'Ingrese el apellido.'
    setErroresAlta(errores)
    if (Object.keys(errores).length > 0) {
      const primerCampo = errores.externalCode ? 'chofer-nuevo-code' : errores.nombre ? 'chofer-nuevo-nombre' : 'chofer-nuevo-apellido'
      document.getElementById(primerCampo)?.focus()
      return
    }
    setRegistrando(true)
    setErrorAlta(null)
    crearChofer({
      externalCode: nuevoExternalCode.trim(),
      nombre: nuevoNombre.trim(),
      apellido: nuevoApellido.trim(),
      documento: nuevoDocumento.trim() || undefined,
    })
      .then((c) => {
        onCambiar({ ...datos, chofer: c, choferBuscandoNuevo: false })
      })
      .catch((err) => {
        const porCampo = erroresDeCampoPorNombre(err)
        setErroresAlta({
          externalCode: porCampo.externalCode ?? '',
          nombre: porCampo.nombre ?? '',
          apellido: porCampo.apellido ?? '',
          documento: porCampo.documento ?? '',
        })
        setErrorAlta(mensajeDeErrorAlta(err))
      })
      .finally(() => setRegistrando(false))
  }

  if (datos.chofer) {
    return (
      <fieldset id="campo-chofer" className="asistente-fieldset">
        <legend>Chofer</legend>
        <p className="asistente-nota">Registro seleccionado (solo lectura):</p>
        <div className="asistente-resumen-registro">
          <strong>
            {datos.chofer.nombre} {datos.chofer.apellido}
          </strong>{' '}
          ({datos.chofer.externalCode})
          <br />
          Documento: {datos.chofer.documento ?? 'No informado'}
        </div>
        <div className="form-acciones">
          <button type="button" className="btn-link" onClick={() => onCambiar({ ...datos, chofer: null })}>
            Cambiar selección
          </button>
        </div>
      </fieldset>
    )
  }

  if (datos.choferBuscandoNuevo) {
    return (
      <fieldset id="campo-chofer" className={invalido ? 'asistente-fieldset asistente-invalido' : 'asistente-fieldset'}>
        <legend>Chofer (nuevo)</legend>
        <p className="asistente-nota">
          Al registrar, el chofer queda guardado de inmediato, aunque después no termine de completar la orden.
        </p>
        <div className="form-campo">
          <label htmlFor="chofer-nuevo-code">Código externo</label>
          <input
            id="chofer-nuevo-code"
            value={nuevoExternalCode}
            maxLength={100}
            onChange={(e) => {
              setNuevoExternalCode(e.target.value)
              if (erroresAlta.externalCode) setErroresAlta((p) => ({ ...p, externalCode: '' }))
            }}
            aria-invalid={Boolean(erroresAlta.externalCode)}
            aria-describedby={erroresAlta.externalCode ? 'chofer-nuevo-code-error' : undefined}
          />
          {erroresAlta.externalCode && (
            <p className="campo-error" id="chofer-nuevo-code-error" role="alert">
              {erroresAlta.externalCode}
            </p>
          )}
        </div>
        <div className="form-campo">
          <label htmlFor="chofer-nuevo-nombre">Nombre</label>
          <input
            id="chofer-nuevo-nombre"
            value={nuevoNombre}
            maxLength={100}
            onChange={(e) => {
              setNuevoNombre(e.target.value)
              if (erroresAlta.nombre) setErroresAlta((p) => ({ ...p, nombre: '' }))
            }}
            aria-invalid={Boolean(erroresAlta.nombre)}
            aria-describedby={erroresAlta.nombre ? 'chofer-nuevo-nombre-error' : undefined}
          />
          {erroresAlta.nombre && (
            <p className="campo-error" id="chofer-nuevo-nombre-error" role="alert">
              {erroresAlta.nombre}
            </p>
          )}
        </div>
        <div className="form-campo">
          <label htmlFor="chofer-nuevo-apellido">Apellido</label>
          <input
            id="chofer-nuevo-apellido"
            value={nuevoApellido}
            maxLength={100}
            onChange={(e) => {
              setNuevoApellido(e.target.value)
              if (erroresAlta.apellido) setErroresAlta((p) => ({ ...p, apellido: '' }))
            }}
            aria-invalid={Boolean(erroresAlta.apellido)}
            aria-describedby={erroresAlta.apellido ? 'chofer-nuevo-apellido-error' : undefined}
          />
          {erroresAlta.apellido && (
            <p className="campo-error" id="chofer-nuevo-apellido-error" role="alert">
              {erroresAlta.apellido}
            </p>
          )}
        </div>
        <div className="form-campo">
          <label htmlFor="chofer-nuevo-documento">Documento (opcional)</label>
          <input
            id="chofer-nuevo-documento"
            inputMode="numeric"
            maxLength={50}
            value={nuevoDocumento}
            onChange={(e) => {
              setNuevoDocumento(e.target.value)
              if (erroresAlta.documento) setErroresAlta((p) => ({ ...p, documento: '' }))
            }}
            aria-invalid={Boolean(erroresAlta.documento)}
            aria-describedby={erroresAlta.documento ? 'chofer-nuevo-documento-ayuda chofer-nuevo-documento-error' : 'chofer-nuevo-documento-ayuda'}
          />
          <p className="form-campo-ayuda" id="chofer-nuevo-documento-ayuda">
            Se guarda como texto, para conservar ceros iniciales. Hasta 50 caracteres.
          </p>
          {erroresAlta.documento && (
            <p className="campo-error" id="chofer-nuevo-documento-error" role="alert">
              {erroresAlta.documento}
            </p>
          )}
        </div>
        {errorAlta && (
          <p className="state-error" role="alert">
            {errorAlta}
          </p>
        )}
        <div className="form-acciones">
          <button type="button" className="btn btn-primary" onClick={registrarNuevo} disabled={registrando}>
            {registrando ? 'Registrando…' : 'Registrar chofer'}
          </button>
          <button type="button" className="btn-link" onClick={() => onCambiar({ ...datos, choferBuscandoNuevo: false })}>
            Buscar uno existente en su lugar
          </button>
        </div>
      </fieldset>
    )
  }

  return (
    <fieldset id="campo-chofer" className={invalido ? 'asistente-fieldset asistente-invalido' : 'asistente-fieldset'}>
      <legend>Chofer</legend>
      <p className="asistente-nota">
        Buscar no selecciona el chofer: elija "Seleccionar" en el resultado que corresponda.
      </p>
      <div className="asistente-buscador">
        <label htmlFor="chofer-buscar" className="visually-hidden">
          Buscar chofer por código, nombre o apellido
        </label>
        <input
          id="chofer-buscar"
          placeholder="Buscar por código, nombre o apellido"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          aria-invalid={invalido}
          aria-describedby={invalido ? 'chofer-error' : undefined}
        />
        <button type="button" className="btn btn-secondary" onClick={buscar} disabled={buscando}>
          {buscando ? 'Buscando…' : 'Buscar'}
        </button>
      </div>
      {errorBusqueda && (
        <p className="campo-error" role="alert">
          {errorBusqueda}
        </p>
      )}
      {errorSeleccion && (
        <p className="campo-error" role="alert">
          {errorSeleccion}
        </p>
      )}
      {!errorBusqueda && !buscado && !buscando && (
        <p className="asistente-nota">Ingrese un texto y presione "Buscar".</p>
      )}
      {!errorBusqueda && buscado && resultados.length === 0 && (
        <p className="asistente-nota" role="status">
          No se encontraron coincidencias para "{texto}".
        </p>
      )}
      {resultados.length > 0 && (
        <ul className="asistente-resultados">
          {resultados.map((c) => (
            <li key={c.id}>
              <span>
                {c.nombre} {c.apellido} ({c.externalCode})
              </span>
              <button type="button" className="btn-link" onClick={() => seleccionar(c.id)}>
                Seleccionar
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="form-acciones">
        <button type="button" className="btn-link" onClick={() => onCambiar({ ...datos, choferBuscandoNuevo: true })}>
          Registrar nuevo
        </button>
      </div>
      {invalido && (
        <p className="campo-error" id="chofer-error" role="alert">
          Seleccione un chofer existente o registre uno nuevo.
        </p>
      )}
    </fieldset>
  )
}

function Paso3Confirmar({
  datos1,
  datos2,
  fechaIso,
  enviando,
  errorEnvio,
  onSubmit,
}: {
  datos1: DatosPaso1
  datos2: DatosPaso2
  fechaIso: string
  enviando: boolean
  errorEnvio: string | null
  onSubmit: (e: FormEvent<HTMLFormElement>) => void
}) {
  return (
    <section className="asistente-seccion">
      <h2>Paso 3 — Revisar y confirmar</h2>
      <form onSubmit={onSubmit}>
        <dl className="asistente-revision">
          <dt>Número de orden</dt>
          <dd>{datos1.orderNumber}</dd>
          <dt>Fecha y hora previstas</dt>
          <dd>{fechaIso.replace('T', ' ')}</dd>
          <dt>Preset</dt>
          <dd>{datos1.presetKg} kg</dd>
          <dt>Cliente</dt>
          <dd>{datos1.clienteEsNuevo ? `${datos1.clienteNuevoRazonSocial} (nuevo)` : datos1.cliente?.razonSocial}</dd>
          <dt>Producto</dt>
          <dd>{datos1.productoEsNuevo ? `${datos1.productoNuevoNombre} (nuevo)` : datos1.producto?.nombre}</dd>
          <dt>Camión</dt>
          <dd>
            {datos2.camion?.patente} ({datos2.camion?.externalCode})
          </dd>
          <dt>Chofer</dt>
          <dd>
            {datos2.chofer?.nombre} {datos2.chofer?.apellido} ({datos2.chofer?.externalCode})
          </dd>
        </dl>

        {errorEnvio && (
          <p className="state-error" role="alert">
            {errorEnvio}
          </p>
        )}

        <div className="form-acciones">
          <button type="submit" className="btn btn-primary" disabled={enviando}>
            {enviando ? 'Recibiendo orden…' : 'Recibir orden'}
          </button>
        </div>
      </form>
    </section>
  )
}

function mensajeDeError(err: unknown): string {
  if (axios.isAxiosError(err) && err.response?.status === 409) {
    return 'Ya existe una orden con ese número.'
  }
  return mensajeDeErrorHttp(err)
}

/**
 * Antes, una búsqueda fallida (backend caído un instante, red
 * cortada, 403, etc.) quedaba indistinguible de "no hay resultados":
 * el catch faltaba y el estado de resultados simplemente no se
 * actualizaba. Este mensaje se muestra junto al buscador para que una
 * falla real nunca se lea como "el registro no existe".
 */
function mensajeDeErrorBusqueda(err: unknown): string {
  return mensajeDeErrorHttp(err)
}

function mensajeDeErrorAlta(err: unknown): string {
  return mensajeDeErrorHttp(err)
}
