import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import './index.css'
import App from './App.tsx'
import { ThemeProvider } from './lib/theme.tsx'
import { BackgroundProvider } from './lib/background.tsx'
import { AuthProvider } from './lib/auth.tsx'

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
