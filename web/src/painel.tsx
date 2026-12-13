import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router';
import { ErroApi } from './api/cliente';
import { Painel } from './layout/Painel';
import { ProvedorTema } from './tema';

/** Address of the dashboard. The root of the site is the public page. */
export const RAIZ_PAINEL = '/painel';

const consultas = new QueryClient({
  defaultOptions: {
    queries: {
      // A refused request will be refused again; only network and server errors are retried.
      retry: (tentativas, erro) =>
        tentativas < 2 && !(erro instanceof ErroApi && erro.status < 500),
    },
  },
});

export default function AppPainel() {
  return (
    <QueryClientProvider client={consultas}>
      <ProvedorTema>
        <BrowserRouter basename={RAIZ_PAINEL}>
          <Painel />
        </BrowserRouter>
      </ProvedorTema>
    </QueryClientProvider>
  );
}
