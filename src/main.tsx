import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './hooks/usePWAInstall';
import './index.css';

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`)
      .catch(() => {
        // No bloquea el arranque si el registro del service worker falla
      });
  });
}

createRoot(document.getElementById('root')!).render(<App />);
