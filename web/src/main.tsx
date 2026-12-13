import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { Links } from './publico/Links';

// The dashboard is heavy and only the organizers open it, so it loads apart from the public page.
const AppPainel = lazy(() => import('./painel'));
const Blog = lazy(() => import('./publico/Blog'));
const { pathname } = window.location;
const noPainel = /^\/painel(\/|$)/.test(pathname);
const noBlog = /^\/blog(\/|$)/.test(pathname);

if (noPainel) document.title = 'Painel · Claude Builders Brasil';
// Every other address shows the public page.
else if (!noBlog && pathname !== '/') window.history.replaceState(null, '', '/');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {noPainel || noBlog ? <Suspense>{noPainel ? <AppPainel /> : <Blog />}</Suspense> : <Links />}
  </StrictMode>,
);
