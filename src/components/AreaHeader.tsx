import { Link } from 'react-router-dom'
import './AreaHeader.css'

export interface MigaDePan {
  etiqueta: string
  to?: string
}

/**
 * Encabezado de orientación: a qué área funcional pertenece la
 * pantalla actual y la ruta de navegación hasta llegar ahí. "Área
 * funcional" a propósito, no "módulo" ni "servicio": son agrupaciones
 * de pantallas dentro de la misma aplicación, no sistemas separados.
 * No decide ni muestra nada del estado de la orden - eso es
 * responsabilidad de cada página (ver EstadoBadge, ProgresoCircuito).
 */
export function AreaHeader({ area, ruta }: { area: string; ruta: MigaDePan[] }) {
  return (
    <div className="area-header">
      <span className="area-header-area">{area}</span>
      <nav className="area-header-ruta" aria-label="Ruta de navegación">
        {ruta.map((paso, i) => (
          <span key={i} className="area-header-paso">
            {i > 0 && <span className="area-header-separador" aria-hidden="true">›</span>}
            {paso.to ? <Link to={paso.to}>{paso.etiqueta}</Link> : <span aria-current="page">{paso.etiqueta}</span>}
          </span>
        ))}
      </nav>
    </div>
  )
}
