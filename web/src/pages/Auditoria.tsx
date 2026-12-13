import type { ItemAuditoria } from '@cbb/shared';
import { Card, Descriptions, Table, Tag, Typography } from 'antd';
import { useState } from 'react';
import { useAuditoria } from '../api/uso';
import { dataHora } from '../datas';

const ORIGENS = { discord: 'Discord', painel: 'Painel', script: 'Script', mcp: 'Agente' };

const Valor = ({ valor }: { valor: unknown }) => (
  <Typography.Text style={{ whiteSpace: 'pre-wrap' }}>
    {valor === null
      ? '(vazio)'
      : typeof valor === 'string'
        ? valor
        : JSON.stringify(valor, null, 2)}
  </Typography.Text>
);

export default function Auditoria() {
  const [pagina, setPagina] = useState(1);
  const { data, isLoading } = useAuditoria(pagina);
  return (
    <Card>
      <Table<ItemAuditoria>
        rowKey="id"
        size="middle"
        loading={isLoading}
        dataSource={data?.itens}
        scroll={{ x: 700 }}
        pagination={{
          current: pagina,
          pageSize: data?.porPagina,
          total: data?.total,
          showSizeChanger: false,
          onChange: setPagina,
        }}
        expandable={{
          rowExpandable: (r) => r.antes !== null || r.depois !== null,
          expandedRowRender: (r) => (
            <Descriptions
              bordered
              size="small"
              column={1}
              items={[
                { key: 'antes', label: 'Antes', children: <Valor valor={r.antes} /> },
                { key: 'depois', label: 'Depois', children: <Valor valor={r.depois} /> },
              ]}
            />
          ),
        }}
        columns={[
          { title: 'Data', dataIndex: 'criadoEm', render: dataHora },
          { title: 'Autor', dataIndex: 'autorNome' },
          {
            title: 'Origem',
            dataIndex: 'origem',
            render: (o: ItemAuditoria['origem']) => <Tag>{ORIGENS[o]}</Tag>,
          },
          { title: 'Ação', dataIndex: 'acao' },
          { title: 'Alvo', dataIndex: 'alvo' },
        ]}
      />
    </Card>
  );
}
