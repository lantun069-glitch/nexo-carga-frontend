import type { SVGProps } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/useAuth'
import './LandingPage.css'

const PASOS_CIRCUITO = [
  {
    titulo: 'Recepción',
    texto: 'Se registra la orden con los datos del camión, chofer, cliente y producto, y el preset de carga.',
    icono: 'recepcion' as const,
  },
  {
    titulo: 'Pesaje inicial',
    texto: 'Se registra la tara (camión vacío) y se habilita la activación del instrumento de carga.',
    icono: 'pesaje' as const,
  },
  {
    titulo: 'Carga',
    texto: 'El instrumento activado reporta la telemetría de la carga en curso: masa acumulada, temperatura, densidad (g/cm³) y caudal.',
    icono: 'carga' as const,
  },
  {
    titulo: 'Cierre',
    texto: 'Se cierra la carga de forma explícita una vez recibida telemetría válida.',
    icono: 'cierre' as const,
  },
  {
    titulo: 'Conciliación',
    texto: 'Se registra el pesaje final (camión cargado) y se calcula la conciliación: neto, diferencia y promedios de la carga.',
    icono: 'conciliacion' as const,
  },
]

const CAPACIDADES = [
  {
    titulo: 'Gestión de órdenes',
    texto:
      'Recepción de órdenes con los datos de camión, chofer, cliente y producto; búsqueda y consulta por estado, con listados paginados.',
    icono: 'ordenes' as const,
  },
  {
    titulo: 'Monitoreo de carga',
    texto:
      'Seguimiento de la telemetría de la carga en curso -masa acumulada, temperatura, densidad (g/cm³) y caudal- con actualización automática.',
    icono: 'monitoreo' as const,
  },
  {
    titulo: 'Alarmas',
    texto: 'Alarmas de temperatura configurables por umbral, con aceptación explícita y registro de quién la atendió.',
    icono: 'alarmas' as const,
  },
  {
    titulo: 'Conciliación',
    texto: 'Cálculo de neto, diferencia y promedios de la carga al finalizar la orden, a partir del detalle registrado.',
    icono: 'conciliacion' as const,
  },
]

type NombreIcono = 'recepcion' | 'pesaje' | 'carga' | 'cierre' | 'conciliacion' | 'ordenes' | 'monitoreo' | 'alarmas'

/**
 * Set reducido de iconos de línea, dibujados a mano con primitivas
 * SVG (sin librería de iconos: no se instaló ninguna dependencia
 * nueva). Puramente decorativos - aria-hidden, el texto de cada
 * tarjeta ya describe el contenido sin depender del icono.
 */
function Icono({ nombre, ...props }: { nombre: NombreIcono } & SVGProps<SVGSVGElement>) {
  const base = {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.6,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
    focusable: false,
  }
  switch (nombre) {
    case 'recepcion':
      return (
        <svg {...base} {...props}>
          <polyline points="12 3 12 13" />
          <polyline points="7 9 12 14 17 9" />
          <rect x="4" y="16" width="16" height="4" rx="1" />
        </svg>
      )
    case 'pesaje':
      return (
        <svg {...base} {...props}>
          <circle cx="12" cy="5" r="2" />
          <line x1="12" y1="7" x2="12" y2="19" />
          <line x1="4" y1="11" x2="20" y2="11" />
          <line x1="5" y1="19" x2="19" y2="19" />
          <circle cx="4" cy="14" r="2.3" />
          <circle cx="20" cy="14" r="2.3" />
        </svg>
      )
    case 'carga':
      return (
        <svg {...base} {...props}>
          <rect x="2" y="9" width="11" height="7" rx="1" />
          <path d="M13 11h4l3 3v2h-7z" />
          <circle cx="6" cy="18" r="1.5" />
          <circle cx="17" cy="18" r="1.5" />
        </svg>
      )
    case 'cierre':
      return (
        <svg {...base} {...props}>
          <rect x="5" y="11" width="14" height="9" rx="1.5" />
          <path d="M8 11V8a4 4 0 0 1 8 0v3" />
        </svg>
      )
    case 'conciliacion':
      return (
        <svg {...base} {...props}>
          <circle cx="12" cy="12" r="9" />
          <polyline points="8 12 11 15 16 9" />
        </svg>
      )
    case 'ordenes':
      return (
        <svg {...base} {...props}>
          <rect x="5" y="4" width="14" height="17" rx="1.5" />
          <line x1="8" y1="9" x2="16" y2="9" />
          <line x1="8" y1="13" x2="16" y2="13" />
          <line x1="8" y1="17" x2="13" y2="17" />
        </svg>
      )
    case 'monitoreo':
      return (
        <svg {...base} {...props}>
          <polyline points="3 17 9 11 13 15 21 6" />
        </svg>
      )
    case 'alarmas':
      return (
        <svg {...base} {...props}>
          <circle cx="12" cy="12" r="9" />
          <line x1="12" y1="8" x2="12" y2="13" />
          <circle cx="12" cy="16.3" r="0.4" fill="currentColor" stroke="none" />
        </svg>
      )
  }
}

/**
 * Portada pública (no requiere sesión). Sin estadísticas, testimonios,
 * clientes, certificaciones ni datos privados: solo el nombre, qué
 * hace el sistema y una explicación del circuito real que ya
 * implementa el resto de la aplicación - nada de esto describe una
 * funcionalidad que no exista. Para un usuario ya autenticado, el
 * llamado a la acción cambia a "Ir al panel" en vez de "Iniciar
 * sesión" (no se redirige solo: esta misma portada sigue siendo
 * visitable con sesión activa).
 */
export function LandingPage() {
  const { isAuthenticated } = useAuth()

  return (
    <div className="landing-page">
      <header className="landing-topbar">
        <span className="landing-brand">Nexo Carga</span>
        {isAuthenticated ? (
          <Link to="/panel" className="landing-topbar-link">
            Ir al panel
          </Link>
        ) : (
          <Link to="/login" className="landing-topbar-link">
            Iniciar sesión
          </Link>
        )}
      </header>

      <main id="contenido">
        <section className="landing-hero">
          <h1 className="landing-hero-titulo">Nexo Carga</h1>
          <p className="landing-hero-lead">Gestión y monitoreo de órdenes de carga.</p>
          <p className="landing-hero-frase">
            Gestioná cada orden, desde la recepción hasta la conciliación.
          </p>
          {isAuthenticated ? (
            <Link to="/panel" className="btn btn-primary landing-cta">
              Ir al panel
            </Link>
          ) : (
            <Link to="/login" className="btn btn-primary landing-cta">
              Iniciar sesión
            </Link>
          )}
        </section>

        <section className="landing-circuito">
          <h2 className="landing-circuito-titulo">El circuito de una orden</h2>
          <ol className="landing-circuito-lista">
            {PASOS_CIRCUITO.map((paso, i) => (
              <li key={paso.titulo} className="landing-circuito-item">
                <Icono nombre={paso.icono} className="landing-circuito-icono" />
                <span className="landing-circuito-numero">{i + 1}</span>
                <h3 className="landing-circuito-item-titulo">{paso.titulo}</h3>
                <p className="landing-circuito-item-texto">{paso.texto}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="landing-capacidades">
          <h2 className="landing-capacidades-titulo">Qué permite gestionar</h2>
          <div className="landing-capacidades-grid">
            {CAPACIDADES.map((cap) => (
              <article key={cap.titulo} className="landing-capacidad">
                <Icono nombre={cap.icono} className="landing-capacidad-icono" />
                <h3 className="landing-capacidad-titulo">{cap.titulo}</h3>
                <p className="landing-capacidad-texto">{cap.texto}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="landing-cierre">
          <h2 className="landing-cierre-titulo">Accedé con tu usuario de operador o supervisor</h2>
          <p className="landing-cierre-texto">
            Cada rol ve las acciones del circuito que le corresponden; el acceso y los permisos se validan también en
            el servidor.
          </p>
        </section>
      </main>
    </div>
  )
}
