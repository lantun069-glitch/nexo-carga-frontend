import { useEffect, useRef } from 'react'
import './ConfirmDialog.css'

/**
 * Modal de confirmación reutilizable (ampliación del ABM): reemplaza
 * `window.confirm()` para las eliminaciones de órdenes/camiones/
 * choferes, con la estética propia de la aplicación. Sin dependencias
 * externas ni portal: `position: fixed` alcanza para cubrir el
 * viewport sin importar dónde viva este componente en el árbol.
 *
 * Controlado por el padre (abierto/confirmando/error son props, no
 * estado propio): cada pantalla que lo usa ya tiene su propio flujo
 * de eliminación (estado de error, de "procesando", etc.) - este
 * componente solo decide qué mostrar y cuándo disparar
 * onConfirmar/onCancelar, nunca llama a la API directamente.
 */
export interface ConfirmDialogProps {
  abierto: boolean
  titulo: string
  descripcion: string
  advertencia?: string
  textoConfirmar?: string
  confirmando?: boolean
  error?: string | null
  onConfirmar: () => void
  onCancelar: () => void
}

export function ConfirmDialog({
  abierto,
  titulo,
  descripcion,
  advertencia = 'Esta acción no se puede deshacer.',
  textoConfirmar = 'Eliminar',
  confirmando = false,
  error = null,
  onConfirmar,
  onCancelar,
}: ConfirmDialogProps) {
  const botonCancelarRef = useRef<HTMLButtonElement>(null)

  // Cierre con Escape, salvo mientras se está procesando la
  // confirmación (misma protección contra confirmaciones múltiples
  // que ya tienen los botones, para que Escape no corte una
  // solicitud en vuelo a mitad de camino).
  useEffect(() => {
    if (!abierto) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !confirmando) {
        onCancelar()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [abierto, confirmando, onCancelar])

  // Foco inicial en "Cancelar" (no en "Eliminar"): que un Enter
  // involuntario justo al abrirse el modal no dispare la eliminación.
  useEffect(() => {
    if (abierto) {
      botonCancelarRef.current?.focus()
    }
  }, [abierto])

  if (!abierto) return null

  return (
    <div className="confirm-dialog-overlay">
      <div
        className="confirm-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-titulo"
        aria-describedby="confirm-dialog-descripcion"
      >
        <h2 id="confirm-dialog-titulo" className="confirm-dialog-titulo">
          {titulo}
        </h2>
        <p id="confirm-dialog-descripcion" className="confirm-dialog-descripcion">
          {descripcion}
        </p>
        {advertencia && <p className="confirm-dialog-advertencia">{advertencia}</p>}
        {error && (
          <p className="state-error" role="alert">
            {error}
          </p>
        )}
        <div className="confirm-dialog-acciones">
          <button
            ref={botonCancelarRef}
            type="button"
            className="btn btn-secondary"
            onClick={onCancelar}
            disabled={confirmando}
          >
            Cancelar
          </button>
          <button
            type="button"
            className="btn confirm-dialog-btn-eliminar"
            onClick={onConfirmar}
            disabled={confirmando}
          >
            {confirmando ? 'Eliminando…' : textoConfirmar}
          </button>
        </div>
      </div>
    </div>
  )
}
