import { App, ConfigProvider, Layout, theme } from 'antd';
import ptBR from 'antd/locale/pt_BR';
import { createContext, useContext, useState, type PropsWithChildren } from 'react';

const Tema = createContext({ escuro: false, alternar: () => {} });

export const useTema = () => useContext(Tema);

const CHAVE = 'tema';

function temaInicial() {
  const salvo = localStorage.getItem(CHAVE);
  return salvo ? salvo === 'escuro' : window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function ProvedorTema({ children }: PropsWithChildren) {
  const [escuro, setEscuro] = useState(temaInicial);
  const alternar = () => {
    localStorage.setItem(CHAVE, escuro ? 'claro' : 'escuro');
    setEscuro(!escuro);
  };
  const cor = escuro ? '#d97757' : '#b8542f';
  return (
    <Tema value={{ escuro, alternar }}>
      <ConfigProvider
        locale={ptBR}
        theme={{
          algorithm: escuro ? theme.darkAlgorithm : theme.defaultAlgorithm,
          token: { colorPrimary: cor, colorInfo: cor },
        }}
      >
        <App>
          <Layout style={{ minHeight: '100vh' }}>{children}</Layout>
        </App>
      </ConfigProvider>
    </Tema>
  );
}
