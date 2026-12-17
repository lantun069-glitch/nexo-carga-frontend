import { useLayoutEffect } from 'react'
import { useLocation } from 'react-router-dom'

/**
 * React Router (BrowserRouter/Routes) no resetea el scroll al navegar
 * entre rutas: si una pantalla anterior quedó scrolleada, la pantalla
 * nueva hereda esa misma posición. Como AppHeader es sticky (60px,
 * ver AppHeader.css), eso dejaba el título y las acciones de la
 * pantalla nueva tapados detrás de la barra de navegación hasta que
 * el usuario scrolleaba manualmente hacia arriba - afectaba a
 * cualquier pantalla, no solo a una en particular. Sin dependencias
 * externas: un solo efecto que corre en cada cambio de ruta.
 *
 * useLayoutEffect (no useEffect): corre de forma sincrónica apenas
 * React termina de actualizar el DOM de la ruta nueva, ANTES de que
 * el navegador pinte ese frame - con useEffect (asíncrono, después
 * del pintado) llegaba a pintarse un primer frame todavía con el
 * scroll viejo, que es lo que se seguía viendo como superposición con
 * la barra de navegación.
 */
export function ScrollToTop() {
  const { pathname } = useLocation()

  useLayoutEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])

  return null
}
