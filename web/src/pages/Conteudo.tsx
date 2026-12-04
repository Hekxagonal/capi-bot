import type { ConteudoAtual, VersaoConteudo } from '@cbb/shared';
import MDEditor from '@uiw/react-md-editor';
import { Button, Card, Drawer, Flex, Popconfirm, Table, Tabs, Typography } from 'antd';
import { useState } from 'react';
import { useConteudo, useRestaurarConteudo, useSalvarConteudo, useVersoes } from '../api/conteudo';
import { usePodeEditar } from '../api/sessao';
import { dataHora } from '../datas';
import { useTema } from '../tema';

const NOMES: Record<string, string> = {
  sistema: 'Prompt do sistema',
  'boas-vindas': 'Boas-vindas',
};
const nomeDe = (chave: string) =>
  NOMES[chave] ?? `Conhecimento: ${chave.replace('conhecimento/', '')}`;

const DICAS: Record<string, string> = {
  sistema: 'Define como o bot responde. Cada palavra aqui é paga em toda pergunta.',
  'boas-vindas': 'Use {nome} para o nome da pessoa e #canal para criar um link.',
};

function Versoes({ chave, aoFechar }: { chave: string; aoFechar: () => void }) {
  const { data, isLoading } = useVersoes(chave);
  const restaurar = useRestaurarConteudo();
  const podeEditar = usePodeEditar();
  return (
    <Drawer open title={`Versões: ${nomeDe(chave)}`} size="large" onClose={aoFechar}>
      <Table<VersaoConteudo>
        rowKey="id"
        size="small"
        loading={isLoading}
        dataSource={data}
        pagination={{ pageSize: 10 }}
        expandable={{
          expandedRowRender: (v) => (
            <Typography.Paragraph style={{ whiteSpace: 'pre-wrap', margin: 0 }}>
              {v.texto}
            </Typography.Paragraph>
          ),
        }}
        columns={[
          { title: 'Data', dataIndex: 'criadoEm', render: dataHora },
          { title: 'Autor', dataIndex: 'autorNome' },
          {
            hidden: !podeEditar,
            render: (_, v, indice) =>
              v.id === data?.[0]?.id && indice === 0 ? (
                'Atual'
              ) : (
                <Popconfirm
                  title="Voltar para esta versão?"
                  okText="Restaurar"
                  onConfirm={() =>
                    restaurar.mutateAsync({ chave, versaoId: v.id }).then(aoFechar, () => {})
                  }
                >
                  <Button size="small">Restaurar</Button>
                </Popconfirm>
              ),
          },
        ]}
      />
    </Drawer>
  );
}

function Editor({ item }: { item: ConteudoAtual }) {
  const [texto, setTexto] = useState(item.texto);
  const [verVersoes, setVerVersoes] = useState(false);
  const salvar = useSalvarConteudo();
  const podeEditar = usePodeEditar();
  const { escuro } = useTema();

  return (
    <Flex vertical gap="middle" data-color-mode={escuro ? 'dark' : 'light'}>
      <Typography.Text type="secondary">
        {DICAS[item.chave] ?? 'Fatos que o bot usa para responder. Mantenha curto e atualizado.'}{' '}
        Última versão: {item.autorNome}, {dataHora(item.criadoEm)}.
      </Typography.Text>
      <MDEditor
        value={texto}
        onChange={(valor) => setTexto(valor ?? '')}
        height={480}
        preview={podeEditar ? 'live' : 'preview'}
        hideToolbar={!podeEditar}
        previewOptions={{ skipHtml: true }}
        textareaProps={{ 'aria-label': nomeDe(item.chave) }}
      />
      <Flex gap="small">
        {podeEditar && (
          <Button
            type="primary"
            disabled={!texto.trim() || texto === item.texto}
            loading={salvar.isPending}
            onClick={() => salvar.mutate({ chave: item.chave, texto })}
          >
            Salvar nova versão
          </Button>
        )}
        <Button onClick={() => setVerVersoes(true)}>Ver versões</Button>
      </Flex>
      {verVersoes && <Versoes chave={item.chave} aoFechar={() => setVerVersoes(false)} />}
    </Flex>
  );
}

export default function Conteudo() {
  const { data } = useConteudo();
  const ordem = ['boas-vindas', 'sistema'];
  const itens = [...(data ?? [])].sort(
    (a, b) => ordem.indexOf(b.chave) - ordem.indexOf(a.chave) || a.chave.localeCompare(b.chave),
  );
  return (
    <Card loading={!data}>
      <Tabs
        items={itens.map((item) => ({
          key: item.chave,
          label: nomeDe(item.chave),
          // A new version remounts the editor with the saved text.
          children: <Editor key={item.criadoEm} item={item} />,
        }))}
      />
    </Card>
  );
}
