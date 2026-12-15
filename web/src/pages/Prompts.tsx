import { semAcento, STATUS_POST, type ResumoPrompt, type StatusPost } from '@cbb/shared';
import { Button, Card, Flex, Input, Popconfirm, Select, Space, Table, Tag, Typography } from 'antd';
import { useState } from 'react';
import { Link, Route, Routes, useNavigate } from 'react-router';
import { useExcluirPrompt, usePrompts } from '../api/prompts';
import { usePodeEditar } from '../api/sessao';
import { dataHora } from '../datas';
import { corDoStatus } from '../status';
import { EditorPrompt } from './EditorPrompt';

function Lista() {
  const podeEditar = usePodeEditar();
  const navegar = useNavigate();
  const [busca, setBusca] = useState('');
  const [status, setStatus] = useState<StatusPost>();
  const { data = [], isLoading } = usePrompts();
  const excluir = useExcluirPrompt();
  const procurado = semAcento(busca.trim());
  const achados = data.filter(
    (p) =>
      (!status || p.status === status) &&
      semAcento([p.titulo, p.descricao, ...p.tags.map((t) => t.nome)].join(' ')).includes(
        procurado,
      ),
  );

  return (
    <Card>
      <Flex justify="space-between" gap="small" wrap style={{ marginBottom: 16 }}>
        <Space wrap>
          <Input
            allowClear
            placeholder="Buscar por título, descrição ou tag"
            style={{ width: 300 }}
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
          <Select
            allowClear
            placeholder="Status"
            style={{ width: 140 }}
            value={status}
            onChange={setStatus}
            options={Object.entries(STATUS_POST).map(([value, label]) => ({ value, label }))}
          />
        </Space>
        {podeEditar && (
          <Button type="primary" onClick={() => void navegar('novo')}>
            Novo prompt
          </Button>
        )}
      </Flex>
      <Table<ResumoPrompt>
        rowKey="id"
        loading={isLoading}
        dataSource={achados}
        scroll={{ x: 'max-content' }}
        pagination={{
          pageSize: 20,
          showSizeChanger: false,
          showTotal: (total) => `${total} prompt${total === 1 ? '' : 's'}`,
        }}
        locale={{ emptyText: data.length ? 'Nada encontrado.' : 'Nenhum prompt ainda.' }}
        columns={[
          {
            title: 'Prompt',
            render: (_, p) => (
              <Flex vertical style={{ maxWidth: 520 }}>
                <Link to={String(p.id)}>{p.titulo}</Link>
                <Typography.Text type="secondary" ellipsis>
                  {p.descricao || `/${p.slug}`}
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
            render: (lista: ResumoPrompt['tags']) =>
              lista.map((t) => <Tag key={t.slug}>{t.nome}</Tag>),
          },
          { title: 'Autor', render: (_, p) => p.autor.nome },
          { title: 'Atualizado em', dataIndex: 'atualizadoEm', render: dataHora },
          {
            hidden: !podeEditar,
            render: (_, p) => (
              <Space>
                <Button size="small" onClick={() => void navegar(String(p.id))}>
                  Editar
                </Button>
                <Popconfirm
                  title="Excluir este prompt?"
                  description="Ele sai do site na hora. Uma cópia fica na auditoria."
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

export default function Prompts() {
  return (
    <Routes>
      <Route index element={<Lista />} />
      <Route path="novo" element={<EditorPrompt />} />
      <Route path=":id" element={<EditorPrompt />} />
    </Routes>
  );
}
