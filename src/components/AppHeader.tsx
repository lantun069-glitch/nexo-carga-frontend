import { NavLink } from 'react-router-dom'
import { useAuth } from '../auth/useAuth'
import './AppHeader.css'

/**
 * Encabezado de las pantallas protegidas (navegacion, usuario,
 * logout). Vive en ProtectedRoute para no duplicarlo en cada pagina;
 * no decide permisos de operacion, solo lee lo que ya expone useAuth
 * para decidir que mostrar en la navegacion. El link de configuracion
 * de alarmas es unicamente para ROLE_SUPERVISOR (igual que exige el
 * backend en ese endpoint) - ocultarlo acá es presentacion, no
 * reemplaza el bloqueo real de ProtectedRoute ni del servidor.
 */
export function AppHeader() {
  const { username, roles, logout } = useAuth()
  const esSupervisor = roles.includes('ROLE_SUPERVISOR')
  const etiquetaRol = esSupervisor ? 'Supervisor' : 'Operador'

  // Cierre de sesion voluntario (este boton): va a la portada publica,
  // no a /login - distinto de la sesion vencida (ver AuthContext), que
  // sigue yendo a /login con su aviso.
  //
  // Navegacion nativa (location.replace), no useNavigate: con
  // BrowserRouter clasico, limpiar la sesion y navegar con el router en
  // el mismo ciclo deja una renderizacion intermedia donde
  // ProtectedRoute todavia esta montado para la ruta protegida actual
  // con isAuthenticated ya en false (son dos fuentes de estado de React
  // distintas - el Context de auth y la ubicacion del router - sin
  // garantia de orden entre si), y su propio <Navigate to="/login">
  // termina pisando esta navegacion. location.replace fuerza una
  // recarga real: no hay ninguna instancia vieja de ProtectedRoute que
  // pueda reaccionar, y coincide con que la sesion vive solo en memoria
  // (ver AuthContext) - recargar ya la borra por diseno.
  function handleLogout() {
    logout()
    window.location.replace('/')
  }

  return (
    <header className="app-header">
      <span className="app-header-brand">Nexo Carga</span>

      <nav className="app-header-nav" aria-label="Principal">
        <NavLink to="/panel" end className={({ isActive }) => (isActive ? 'app-header-link is-active' : 'app-header-link')}>
          Panel
        </NavLink>
        <NavLink
          to="/ordenes"
          className={({ isActive }) => (isActive ? 'app-header-link is-active' : 'app-header-link')}
        >
          Órdenes
        </NavLink>
        <NavLink
          to="/camiones"
          className={({ isActive }) => (isActive ? 'app-header-link is-active' : 'app-header-link')}
        >
          Camiones
        </NavLink>
        <NavLink
          to="/choferes"
          className={({ isActive }) => (isActive ? 'app-header-link is-active' : 'app-header-link')}
        >
          Choferes
        </NavLink>
        {esSupervisor && (
          <NavLink
            to="/alarmas/configuracion"
            className={({ isActive }) => (isActive ? 'app-header-link is-active' : 'app-header-link')}
          >
            Configuración de alarmas
          </NavLink>
        )}
      </nav>

      <div className="app-header-user">
        <span className="app-header-rol" title="Rol activo">
          {etiquetaRol}
        </span>
        <span className="app-header-username">{username}</span>
        <button type="button" className="btn btn-secondary app-header-logout" onClick={handleLogout}>
          Cerrar sesión
        </button>
      </div>
    </header>
  )
}
