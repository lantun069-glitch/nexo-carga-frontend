import { Navigate, Route, BrowserRouter, Routes } from 'react-router-dom'
import { AuthProvider } from './auth/AuthContext'
import { ProtectedRoute } from './auth/ProtectedRoute'
import { ScrollToTop } from './components/ScrollToTop'
import { AlarmasPage } from './pages/AlarmasPage'
import { CamionesPage } from './pages/CamionesPage'
import { ChoferesPage } from './pages/ChoferesPage'
import { ConciliacionPage } from './pages/ConciliacionPage'
import { ConfiguracionAlarmaPage } from './pages/ConfiguracionAlarmaPage'
import { LandingPage } from './pages/LandingPage'
import { LoginPage } from './pages/LoginPage'
import { NuevaOrdenPage } from './pages/NuevaOrdenPage'
import { OrderDetailPage } from './pages/OrderDetailPage'
import { OrdersListPage } from './pages/OrdersListPage'
import { WelcomePage } from './pages/WelcomePage'

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ScrollToTop />
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route
            path="/panel"
            element={
              <ProtectedRoute>
                <WelcomePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ordenes"
            element={
              <ProtectedRoute>
                <OrdersListPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/camiones"
            element={
              <ProtectedRoute>
                <CamionesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/choferes"
            element={
              <ProtectedRoute>
                <ChoferesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ordenes/nueva"
            element={
              <ProtectedRoute requiredRole="ROLE_SUPERVISOR">
                <NuevaOrdenPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ordenes/:orderNumber"
            element={
              <ProtectedRoute>
                <OrderDetailPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ordenes/:orderNumber/conciliacion"
            element={
              <ProtectedRoute>
                <ConciliacionPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ordenes/:orderNumber/alarmas"
            element={
              <ProtectedRoute>
                <AlarmasPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/alarmas/configuracion"
            element={
              <ProtectedRoute requiredRole="ROLE_SUPERVISOR">
                <ConfiguracionAlarmaPage />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  )
}

export default App
