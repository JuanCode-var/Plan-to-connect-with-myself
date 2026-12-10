import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import { registerSW } from 'virtual:pwa-register'
import './index.css'
import App from './App.tsx'
import { ThemeProvider } from './lib/theme.tsx'
import { BackgroundProvider } from './lib/background.tsx'
import { AuthProvider } from './lib/auth.tsx'

// `immediate: true` registra el service worker apenas carga la página (no
// espera a un evento de "load" como el script inyectado por defecto) y,
// clave para "autoUpdate": cuando detecta una versión nueva, la activa y
// RECARGA la página sola — sin esto, una PWA ya instalada se queda pegada
// en la versión de cuando se instaló, por más que se suban cambios nuevos
// al repo (pasó en un celular real probando esto).
registerSW({ immediate: true })

const queryClient = new QueryClient()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ThemeProvider>
          <BackgroundProvider>
            {/* HashRouter (no BrowserRouter): la consola nueva de AWS Amplify
                (Gen 2/3) no expone un panel de rewrites/redirects para
                servir index.html en rutas internas al refrescar — con
                HashRouter el navegador nunca le pide esa ruta al servidor
                (todo después del "#" es client-side), así que no hace
                falta ninguna regla de servidor. */}
            <HashRouter>
              <App />
            </HashRouter>
          </BackgroundProvider>
        </ThemeProvider>
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
)
