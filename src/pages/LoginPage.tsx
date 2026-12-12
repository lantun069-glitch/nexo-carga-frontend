import { useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/useAuth'
import './LoginPage.css'

interface LocationState {
  from?: { pathname: string }
}

export function LoginPage() {
  const { login, loginLoading, loginError, sessionNotice } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  // Vacio hasta el primer intento de envio (no se marca nada invalido
  // solo por abrir la pantalla); a partir de ahi, cada campo se
  // revalida solo al tipear en ESE campo (ver los onChange), para que
  // el error desaparezca en cuanto se corrige sin esperar a un nuevo
  // envio.
  const [camposInvalidos, setCamposInvalidos] = useState<{ username?: string; password?: string }>({})

  function validar(): boolean {
    const errores: { username?: string; password?: string } = {}
    if (!username.trim()) {
      errores.username = 'Ingrese el usuario.'
    }
    if (!password) {
      errores.password = 'Ingrese la contraseña.'
    }
    setCamposInvalidos(errores)
    if (errores.username) {
      document.getElementById('username')?.focus()
    } else if (errores.password) {
      document.getElementById('password')?.focus()
    }
    return Object.keys(errores).length === 0
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (loginLoading) return
    if (!validar()) {
      return
    }
    try {
      await login(username, password)
      const destino = (location.state as LocationState | null)?.from?.pathname ?? '/panel'
      navigate(destino, { replace: true })
    } catch {
      // loginError ya queda seteado en el contexto; nada mas que hacer
      // aca (no repetir el mensaje ni navegar). No se borra lo
      // ingresado: el usuario puede corregir sin volver a escribir.
    }
  }

  return (
    <main className="login-page">
      <div className="login-card">
        <Link to="/" className="login-brand">
          Nexo Carga
        </Link>
        <form className="login-form" onSubmit={handleSubmit} noValidate>
          <h1>Iniciar sesión</h1>

          {sessionNotice && !loginError && (
            <p className="state-info login-notice" role="status">
              {sessionNotice}
            </p>
          )}

          <label htmlFor="username">Usuario</label>
          <input
            id="username"
            name="username"
            autoComplete="username"
            value={username}
            onChange={(e) => {
              setUsername(e.target.value)
              if (camposInvalidos.username) setCamposInvalidos((prev) => ({ ...prev, username: undefined }))
            }}
            disabled={loginLoading}
            aria-invalid={Boolean(camposInvalidos.username)}
            aria-describedby={camposInvalidos.username ? 'username-error' : undefined}
          />
          {camposInvalidos.username && (
            <p className="campo-error" id="username-error" role="alert">
              {camposInvalidos.username}
            </p>
          )}

          <label htmlFor="password">Contraseña</label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value)
              if (camposInvalidos.password) setCamposInvalidos((prev) => ({ ...prev, password: undefined }))
            }}
            disabled={loginLoading}
            aria-invalid={Boolean(camposInvalidos.password)}
            aria-describedby={camposInvalidos.password ? 'password-error' : undefined}
          />
          {camposInvalidos.password && (
            <p className="campo-error" id="password-error" role="alert">
              {camposInvalidos.password}
            </p>
          )}

          {loginError && (
            <p className="state-error login-error" role="alert">
              {loginError}
            </p>
          )}

          <button type="submit" className="btn btn-primary login-submit" disabled={loginLoading}>
            {loginLoading ? 'Ingresando…' : 'Ingresar'}
          </button>
        </form>
      </div>
    </main>
  )
}
