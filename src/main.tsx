import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import { App } from './App'
import { AuthProvider } from './auth/AuthProvider'
import { ToastProvider } from './components/toast'
import { registerSW } from 'virtual:pwa-register'
import { startSelfUpdate } from './lib/selfUpdate'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider><App /></ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
)

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  const hadController = !!navigator.serviceWorker.controller
  let registration: ServiceWorkerRegistration | undefined
  registerSW({ immediate: true, onRegisteredSW: (_url, reg) => { registration = reg } })
  startSelfUpdate({
    checkForUpdate: () => registration?.update(),
    reload: () => window.location.reload(),
    hadController,
    sw: navigator.serviceWorker,
  })
}
