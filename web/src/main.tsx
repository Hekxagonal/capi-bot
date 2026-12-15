import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { Links } from './publico/Links';

// The dashboard is heavy and only the organizers open it, so it loads apart from the public page.
const AppPainel = lazy(() => import('./painel'));
const Blog = lazy(() => import('./publico/Blog'));
const Prompts = lazy(() => import('./publico/Prompts'));
const Selo = lazy(() => import('./publico/Selo'));
const Selos = lazy(() => import('./publico/Selos'));
const { pathname } = window.location;
const noPainel = /^\/painel(\/|$)/.test(pathname);
const Publica = (
  [
    [/^\/blog(\/|$)/, Blog],
    [/^\/prompts(\/|$)/, Prompts],
    [/^\/selos\/?$/, Selos],
    [/^\/selo\/[^/]/, Selo],
  ] as const
).find(([endereco]) => endereco.test(pathname))?.[1];

if (noPainel) document.title = 'Painel · Claude Builders Brasil';
// Every other address shows the public page.
else if (!Publica && pathname !== '/') window.history.replaceState(null, '', '/');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Suspense>{noPainel ? <AppPainel /> : Publica ? <Publica /> : <Links />}</Suspense>
  </StrictMode>,
);
