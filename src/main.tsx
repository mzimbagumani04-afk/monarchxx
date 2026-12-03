import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ButtonStateProvider } from '@/lib/button-states';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ButtonStateProvider>
      <App />
    </ButtonStateProvider>
  </StrictMode>
);
