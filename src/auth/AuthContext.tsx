import axios from 'axios'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { login as loginRequest } from '../api/authApi'
import { setAuthToken, setOnSessionExpired } from '../api/httpClient'
import { AuthContext, type AuthContextValue } from './context'
import { decodeToken, estaExpirado, TokenInvalidoError, type DecodedToken } from './jwt'
import { mensajeDeErrorHttp } from '../utils/erroresApi'

/**
 * Token en memoria unicamente (F7, primera unidad, decision del
 * equipo): recargar la pagina cierra la sesion. No se usa
 * localStorage/sessionStorage para el token. No se guarda ninguna
 * contrasena en ningun momento, ni siquiera en memoria mas alla del
 * tiempo del propio submit.
 *
 * Este archivo exporta UNICAMENTE el componente AuthProvider (el
 * contexto vive en ./context, el hook useAuth en ./useAuth) para que
 * Fast Refresh pueda tratarlo como un modulo de componentes puro.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [decoded, setDecoded] = useState<DecodedToken | null>(null)
  const [loginError, setLoginError] = useState<string | null>(null)
  const [loginLoading, setLoginLoading] = useState(false)
  const [sessionNotice, setSessionNotice] = useState<string | null>(null)

  const logout = useCallback((motivo?: string) => {
    setAuthToken(null)
    setDecoded(null)
    if (motivo) {
      setSessionNotice(motivo)
    }
  }, [])

  useEffect(() => {
    // Un 401 en un recurso protegido (no el propio login) llega aca:
    // la sesion efectivamente vencio o el token quedo invalido. Se
    // informa el motivo en /login (ver LoginPage) en vez de dejar al
    // usuario ahi sin ninguna explicacion.
    setOnSessionExpired(() => logout('Su sesión expiró. Inicie sesión nuevamente.'))
    return () => setOnSessionExpired(null)
  }, [logout])

  const login = useCallback(async (username: string, password: string) => {
    setLoginLoading(true)
    setLoginError(null)
    setSessionNotice(null)
    try {
      const token = await loginRequest(username, password)

      let nuevoDecoded: DecodedToken
      try {
        nuevoDecoded = decodeToken(token)
      } catch (e) {
        if (e instanceof TokenInvalidoError) {
          throw new Error('El servidor devolvió un token con formato inválido.')
        }
        throw e
      }
      if (estaExpirado(nuevoDecoded)) {
        throw new Error('El token recibido ya está vencido.')
      }

      setAuthToken(token)
      setDecoded(nuevoDecoded)
    } catch (err) {
      setAuthToken(null)
      setDecoded(null)
      setLoginError(mensajeDeError(err))
      throw err
    } finally {
      setLoginLoading(false)
    }
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({
      isAuthenticated: decoded !== null,
      username: decoded?.sub ?? null,
      roles: decoded?.roles ?? [],
      loginError,
      loginLoading,
      sessionNotice,
      login,
      logout,
    }),
    [decoded, loginError, loginLoading, sessionNotice, login, logout],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

/**
 * Para axios, delega en el mensaje que ya arma el backend (TP27,
 * tratamiento general de errores): "Usuario o contraseña
 * incorrectos." para credenciales invalidas, o el mensaje especifico
 * de cuenta deshabilitada/bloqueada/vencida cuando corresponda - en
 * ningun caso un texto en ingles de Spring Security. Las dos
 * excepciones locales (token con formato invalido/vencido) no vienen
 * de una respuesta HTTP: su mensaje ya lo escribe esta misma funcion
 * mas arriba, siempre en español, por eso se muestran tal cual.
 */
function mensajeDeError(err: unknown): string {
  if (axios.isAxiosError(err)) {
    return mensajeDeErrorHttp(err)
  }
  if (err instanceof Error) {
    return err.message
  }
  return 'Error desconocido al iniciar sesión.'
}
