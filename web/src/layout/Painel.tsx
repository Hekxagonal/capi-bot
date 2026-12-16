import {
  Avatar,
  Badge,
  Button,
  Dropdown,
  Flex,
  Layout,
  Menu,
  Result,
  Spin,
  theme,
  Typography,
} from 'antd';
import { lazy, Suspense } from 'react';
import {
  LuBadgeCheck,
  LuBot,
  LuCalendarDays,
  LuFileText,
  LuHistory,
  LuImage,
  LuImages,
  LuLayoutDashboard,
  LuListChecks,
  LuMessageSquareText,
  LuMoon,
  LuNewspaper,
  LuSettings,
  LuShield,
  LuSmile,
  LuSun,
  LuUsers,
} from 'react-icons/lu';
import { Link, Navigate, Route, Routes, useLocation } from 'react-router';
import { ErroApi } from '../api/cliente';
import { useResumoModeracao } from '../api/moderacao';
import { sair, useSessao } from '../api/sessao';
import { Login } from '../pages/Login';
import { useTema } from '../tema';

const PAGINAS = [
  {
    caminho: '/',
    nome: 'Visão geral',
    icone: <LuLayoutDashboard />,
    Pagina: lazy(() => import('../pages/VisaoGeral')),
  },
  {
    caminho: '/uso',
    nome: 'Uso',
    icone: <LuListChecks />,
    Pagina: lazy(() => import('../pages/Uso')),
  },
  {
    caminho: '/membros',
    nome: 'Membros',
    icone: <LuUsers />,
    Pagina: lazy(() => import('../pages/Membros')),
  },
  {
    caminho: '/moderacao',
    nome: 'Moderação',
    icone: <LuShield />,
    Pagina: lazy(() => import('../pages/Moderacao')),
  },
  {
    caminho: '/eventos',
    nome: 'Eventos',
    icone: <LuCalendarDays />,
    Pagina: lazy(() => import('../pages/Eventos')),
  },
  {
    caminho: '/configuracoes',
    nome: 'Configurações',
    icone: <LuSettings />,
    Pagina: lazy(() => import('../pages/Configuracoes')),
  },
  {
    caminho: '/conteudo',
    nome: 'Conteúdo',
    icone: <LuFileText />,
    Pagina: lazy(() => import('../pages/Conteudo')),
  },
  {
    caminho: '/blog',
    nome: 'Blog',
    icone: <LuNewspaper />,
    Pagina: lazy(() => import('../pages/Blog')),
  },
  {
    caminho: '/prompts',
    nome: 'Prompts',
    icone: <LuMessageSquareText />,
    Pagina: lazy(() => import('../pages/Prompts')),
  },
  {
    caminho: '/imagens',
    nome: 'Imagens',
    icone: <LuImages />,
    Pagina: lazy(() => import('../pages/Imagens')),
  },
  {
    caminho: '/sprites',
    nome: 'Sprites',
    icone: <LuSmile />,
    Pagina: lazy(() => import('../pages/Sprites')),
  },
  {
    caminho: '/selos',
    nome: 'Selos',
    icone: <LuBadgeCheck />,
    Pagina: lazy(() => import('../pages/Selos')),
  },
  {
    caminho: '/pixel-art',
    nome: 'Pixel art',
    icone: <LuImage />,
    Pagina: lazy(() => import('../pages/PixelArt')),
  },
  {
    caminho: '/agentes',
    nome: 'Agentes',
    icone: <LuBot />,
    Pagina: lazy(() => import('../pages/Agentes')),
  },
  {
    caminho: '/auditoria',
    nome: 'Auditoria',
    icone: <LuHistory />,
    Pagina: lazy(() => import('../pages/Auditoria')),
  },
];

const carregando = (
  <Flex justify="center" align="center" style={{ minHeight: '60vh' }}>
    <Spin size="large" />
  </Flex>
);

export function Painel() {
  const sessao = useSessao();
  const { pathname } = useLocation();
  const { escuro, alternar } = useTema();
  const { token } = theme.useToken();
  const pendentes = useResumoModeracao().data?.pendentes ?? 0;

  if (sessao.error) {
    const status = sessao.error instanceof ErroApi ? sessao.error.status : 0;
    if (status === 401) return <Login />;
    if (status === 403) {
      return (
        <Result
          status="403"
          title="Acesso restrito à Organização"
          subTitle="Sua conta do Discord não tem o cargo necessário para abrir este painel."
          extra={<Button onClick={() => void sair()}>Entrar com outra conta</Button>}
        />
      );
    }
    if (!sessao.data) {
      return (
        <Result
          status="warning"
          title="Não foi possível abrir o painel"
          subTitle={sessao.error.message}
          extra={<Button onClick={() => void sessao.refetch()}>Tentar de novo</Button>}
        />
      );
    }
  }
  if (!sessao.data) return carregando;

  const { usuario } = sessao.data;
  // Pages such as the blog have their own addresses inside, like /blog/12.
  const atual =
    PAGINAS.find((p) => p.caminho === pathname) ??
    PAGINAS.find((p) => p.caminho !== '/' && pathname.startsWith(`${p.caminho}/`));
  return (
    <Layout style={{ minHeight: '100vh' }}>
      <Layout.Sider theme="light" breakpoint="lg" collapsedWidth={56}>
        <Menu
          mode="inline"
          selectedKeys={[atual?.caminho ?? pathname]}
          style={{ borderInlineEnd: 0, paddingTop: token.paddingSM }}
          items={PAGINAS.map((p) => ({
            key: p.caminho,
            icon: p.icone,
            label: (
              <Link to={p.caminho}>
                {p.caminho === '/moderacao' && pendentes > 0 ? (
                  <Badge count={pendentes} size="small" offset={[10, 0]}>
                    {p.nome}
                  </Badge>
                ) : (
                  p.nome
                )}
              </Link>
            ),
          }))}
        />
      </Layout.Sider>
      <Layout>
        <Layout.Header
          style={{ background: token.colorBgContainer, paddingInline: token.paddingLG }}
        >
          <Flex justify="space-between" align="center" style={{ height: '100%' }}>
            <Typography.Title level={4} style={{ margin: 0 }}>
              {atual?.nome}
            </Typography.Title>
            <Flex gap="small" align="center">
              <Button
                type="text"
                aria-label={escuro ? 'Usar tema claro' : 'Usar tema escuro'}
                icon={escuro ? <LuSun /> : <LuMoon />}
                onClick={alternar}
              />
              <Dropdown
                trigger={['click']}
                menu={{
                  items: [
                    { key: 'nome', label: usuario.nome, disabled: true },
                    { key: 'sair', label: 'Sair', onClick: () => void sair() },
                  ],
                }}
              >
                <Button type="text" shape="circle" aria-label="Sua conta">
                  <Avatar size="small" src={usuario.avatar}>
                    {usuario.nome[0]}
                  </Avatar>
                </Button>
              </Dropdown>
            </Flex>
          </Flex>
        </Layout.Header>
        <Layout.Content style={{ padding: token.paddingLG }}>
          <Suspense fallback={carregando}>
            <Routes>
              {PAGINAS.map(({ caminho, Pagina }) => (
                <Route
                  key={caminho}
                  path={caminho === '/' ? caminho : `${caminho}/*`}
                  element={<Pagina />}
                />
              ))}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </Layout.Content>
      </Layout>
    </Layout>
  );
}
