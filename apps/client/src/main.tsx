import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { startRoomTheme } from './ui/roomTheme'

// The theme goes on before the first render, so no screen ever paints in the wrong one.
startRoomTheme()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
