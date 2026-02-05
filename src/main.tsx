import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

// Disable scrolling on number inputs
window.addEventListener(
  "wheel",
  (e) => {
    if (
      document.activeElement &&
      (document.activeElement as HTMLInputElement).type === "number" &&
        document.activeElement.contains(e.target as Node)
    ) {
      (document.activeElement as HTMLElement).blur();
    }
  },
  { passive: false }
);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
