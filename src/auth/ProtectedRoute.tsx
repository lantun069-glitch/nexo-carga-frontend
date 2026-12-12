import type { ReactNode } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { AppHeader } from '../components/AppHeader'
import { useAuth } from './useAuth'

/**
 * Ruta protegida (F7): sin sesion activa, redirige a /login.
 * isAuthenticated depende de que exista un token ya decodificado y no
 * vencido al momento de iniciar sesion (ver AuthContext); una
 * expiracion DURANTE la sesion se detecta recien en la siguiente
 * llamada a la API que reciba 401 (ver httpClient), no con un timer
 * propio - decision del equipo, para no anticipar infraestructura no
 * pedida.
 *
 * requiredRole (nuevo, configuracion de alarmas): si se indica y el
 * usuario autenticado no tiene ese rol, no se renderiza `children` -
 * se muestra un bloqueo explicito en su lugar, sin cerrar la sesion
 * ni redirigir a /login (el usuario SI esta autenticado, solo le
 * falta el permiso para esta seccion puntual). Es un control de
 * presentacion nada mas: el backend ya exige el mismo rol con
 * @PreAuthorize en el endpoint real: aunque alguien se salte este
 * chequeo de UI, el servidor igual rechaza la operacion.
 *
 * Tambien renderiza el encabezado comun (nav/usuario/logout) para no
 * repetirlo en cada pantalla protegida - es presentacion, no agrega
 * ninguna decision de permisos o sesion nueva.
 */
export function ProtectedRoute({
  children,
  requiredRole,
}: {
  children: ReactNode
  requiredRole?: string
}) {
  const { isAuthenticated, roles } = useAuth()
  const location = useLocation()

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />
  }

  const tienePermiso = requiredRole === undefined || roles.includes(requiredRole)

  return (
    <>
      <a href="#contenido" className="skip-link">
        Saltar al contenido
      </a>
      <AppHeader />
      {tienePermiso ? children : <AccesoDenegado />}
    </>
  )
}

function AccesoDenegado() {
  return (
    <main id="contenido" className="acceso-denegado">
      <p className="state-error" role="alert">
        No tiene permiso para acceder a esta sección.
      </p>
      <Link to="/panel" className="btn-link">
        ← Volver al inicio
      </Link>
    </main>
  )
}
