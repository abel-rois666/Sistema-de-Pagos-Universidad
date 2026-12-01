import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import { createHashRouter, RouterProvider } from 'react-router-dom';
import { ProteccionCapturaProvider } from './app/ProteccionCaptura';
import { Toaster } from 'react-hot-toast';
import App from './App.tsx';
import LimiteError from './app/LimiteError';
import './index.css';

const router = createHashRouter([{ path: '*', element: <ProteccionCapturaProvider>
      <LimiteError><App /></LimiteError>
      <Toaster
        position="top-right"
        toastOptions={{
          duration: 4000,
          style: {
            background: 'var(--ui-elevado)',
            color: 'var(--ui-texto)',
            border: '1px solid var(--ui-borde)',
            fontFamily: 'var(--font-ui, system-ui)',
            fontSize: '13px',
            borderRadius: '10px',
            boxShadow: '0 4px 24px rgba(0,0,0,0.14)',
          },
          success: { iconTheme: { primary: 'var(--ui-exito-texto)', secondary: 'var(--ui-elevado)' } },
          error: { iconTheme: { primary: 'var(--ui-error-texto)', secondary: 'var(--ui-elevado)' } },
        }}
      />
</ProteccionCapturaProvider> }]);

createRoot(document.getElementById('root')!).render(<StrictMode><RouterProvider router={router} /></StrictMode>);
