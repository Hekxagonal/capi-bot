import { STATUS_POST, type ResumoPost, type StatusPost } from '@cbb/shared';
import { Button, Card, Flex, Input, Popconfirm, Select, Space, Table, Tag, Typography } from 'antd';
import { useState } from 'react';
import { Link, Route, Routes, useNavigate } from 'react-router';
import { useExcluirPost, usePosts, useTagsBlog } from '../api/blog';
import { usePodeEditar } from '../api/sessao';
import { dataHora } from '../datas';
import { corDoStatus } from '../status';
import { EditorPost } from './EditorPost';

function Lista() {
  const podeEditar = usePodeEditar();
  const navegar = useNavigate();
  const [busca, setBusca] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [status, setStatus] = useState<StatusPost>();
  const [pagina, setPagina] = useState(1);
  const { data, isFetching } = usePosts({ busca, tags, status, pagina });
  const tagsBlog = useTagsBlog().data ?? [];
  const excluir = useExcluirPost();
  const filtrar =
    <T,>(mudar: (valor: T) => void) =>
    (valor: T) => {
      mudar(valor);
      setPagina(1);
    };

  return (
    <Card>
      <Flex justify="space-between" gap="small" wrap style={{ marginBottom: 16 }}>
        <Space wrap>
          <Input.Search
            allowClear
            placeholder="Buscar no título e no texto"
            style={{ width: 280 }}
            onSearch={filtrar(setBusca)}
          />
          <Select
            mode="multiple"
            allowClear
            placeholder="Tags"
            style={{ minWidth: 200 }}
            value={tags}
            onChange={filtrar(setTags)}
            options={tagsBlog.map((t) => ({ value: t.slug, label: `${t.nome} (${t.posts})` }))}
          />
          <Select
            allowClear
            placeholder="Status"
            style={{ width: 140 }}
            value={status}
            onChange={filtrar(setStatus)}
            options={Object.entries(STATUS_POST).map(([value, label]) => ({ value, label }))}
          />
        </Space>
        {podeEditar && (
          <Button type="primary" onClick={() => void navegar('novo')}>
            Novo artigo
          </Button>
        )}
      </Flex>
      <Table<ResumoPost>
        rowKey="id"
        loading={isFetching}
        dataSource={data?.itens}
        scroll={{ x: 'max-content' }}
        pagination={{
          current: pagina,
          pageSize: data?.porPagina ?? 20,
          total: data?.total,
          onChange: setPagina,
          showSizeChanger: false,
          showTotal: (total) => `${total} artigo${total === 1 ? '' : 's'}`,
        }}
        locale={{
          emptyText: busca || tags.length || status ? 'Nada encontrado.' : 'Nenhum artigo ainda.',
        }}
        columns={[
          {
            title: 'Artigo',
            render: (_, p) => (
              <Flex vertical style={{ maxWidth: 520 }}>
                <Link to={String(p.id)}>{p.titulo}</Link>
                <Typography.Text type="secondary" ellipsis>
                  {p.resumo || `/${p.slug}`}
                </Typography.Text>
              </Flex>
            ),
          },
          {
            title: 'Status',
            dataIndex: 'status',
            render: (s: StatusPost) => <Tag color={corDoStatus(s)}>{STATUS_POST[s]}</Tag>,
          },
          {
            title: 'Tags',
            dataIndex: 'tags',
            render: (lista: ResumoPost['tags']) =>
              lista.map((t) => <Tag key={t.slug}>{t.nome}</Tag>),
          },
          { title: 'Autor', render: (_, p) => p.autor.nome },
          {
            title: 'Publicado em',
            dataIndex: 'publicadoEm',
            render: (d: string | null) => (d ? dataHora(d) : '—'),
          },
          { title: 'Atualizado em', dataIndex: 'atualizadoEm', render: dataHora },
          {
            hidden: !podeEditar,
            render: (_, p) => (
              <Space>
                <Button size="small" onClick={() => void navegar(String(p.id))}>
                  Editar
                </Button>
                <Popconfirm
                  title="Excluir este artigo?"
                  description="Ele sai do blog na hora. Uma cópia fica na auditoria."
                  okText="Excluir"
                  okButtonProps={{ danger: true }}
                  onConfirm={() => excluir.mutateAsync(p.id).catch(() => {})}
                >
                  <Button size="small" danger>
                    Excluir
                  </Button>
                </Popconfirm>
              </Space>
            ),
          },
        ]}
      />
    </Card>
  );
}

export default function Blog() {
  return (
    <Routes>
      <Route index element={<Lista />} />
      <Route path="novo" element={<EditorPost />} />
      <Route path=":id" element={<EditorPost />} />
    </Routes>
  );
}
