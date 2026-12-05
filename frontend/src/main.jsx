import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css'; // diseño original de Figma
import './app.css';   // ajustes responsive y de legibilidad para móvil

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
);
