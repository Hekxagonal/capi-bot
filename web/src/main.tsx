import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { ErroApi } from './api/cliente';
import { Painel } from './layout/Painel';
import { ProvedorTema } from './tema';

const consultas = new QueryClient({
  defaultOptions: {
    queries: {
      // A refused request will be refused again; only network and server errors are retried.
      retry: (tentativas, erro) =>
        tentativas < 2 && !(erro instanceof ErroApi && erro.status < 500),
    },
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={consultas}>
      <ProvedorTema>
        <BrowserRouter>
          <Painel />
        </BrowserRouter>
      </ProvedorTema>
    </QueryClientProvider>
  </StrictMode>,
);
