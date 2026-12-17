import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import App from './App';
import { createQueryClient } from './queryClient';
import './index.css';

const container = document.getElementById('root');
if (!container) throw new Error('elemento #root nao encontrado');

createRoot(container).render(
  <StrictMode>
    <App client={createQueryClient()} />
  </StrictMode>,
);
