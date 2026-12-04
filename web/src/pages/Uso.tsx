import type { StatusUso, Uso as ItemUso } from '@cbb/shared';
import { Card, DatePicker, Flex, Select, Table, Tag } from 'antd';
import { useState } from 'react';
import { useMembros } from '../api/membros';
import { useUso, type FiltroUso } from '../api/uso';
import { dataHora, doCampo } from '../datas';
import { dolar, numero } from '../formatos';

const STATUS: Record<StatusUso, { texto: string; cor: string }> = {
  ok: { texto: 'Respondida', cor: 'success' },
  em_andamento: { texto: 'Em andamento', cor: 'processing' },
  recusada: { texto: 'Recusada', cor: 'warning' },
  erro: { texto: 'Erro', cor: 'error' },
};

const tokens = (title: string, dataIndex: keyof ItemUso) => ({
  title,
  dataIndex,
  align: 'right' as const,
  render: numero,
});

export default function Uso() {
  const [filtro, setFiltro] = useState<FiltroUso>({ pagina: 1 });
  const { data, isFetching } = useUso(filtro);
  const { data: membros } = useMembros();

  return (
    <Card>
      <Flex gap="small" wrap style={{ marginBottom: 16 }}>
        <DatePicker.RangePicker
          format="DD/MM/YYYY"
          onChange={(periodo) =>
            setFiltro({
              ...filtro,
              pagina: 1,
              de: periodo?.[0] ? doCampo(periodo[0].startOf('day')) : undefined,
              ate: periodo?.[1] ? doCampo(periodo[1].startOf('day').add(1, 'day')) : undefined,
            })
          }
        />
        <Select
          allowClear
          showSearch={{ optionFilterProp: 'label' }}
          placeholder="Todas as pessoas"
          style={{ minWidth: 220 }}
          options={membros?.map((m) => ({ value: m.usuarioId, label: m.nome }))}
          onChange={(usuarioId?: string) => setFiltro({ ...filtro, pagina: 1, usuarioId })}
        />
      </Flex>
      <Table<ItemUso>
        rowKey="id"
        size="middle"
        loading={isFetching && !data}
        dataSource={data?.itens}
        scroll={{ x: 'max-content' }}
        pagination={{
          current: filtro.pagina,
          pageSize: data?.porPagina,
          total: data?.total,
          showSizeChanger: false,
          onChange: (pagina) => setFiltro({ ...filtro, pagina }),
        }}
        columns={[
          { title: 'Data', dataIndex: 'criadoEm', render: dataHora },
          { title: 'Pessoa', dataIndex: 'usuarioNome' },
          tokens('Entrada', 'entrada'),
          tokens('Cache lido', 'cacheLido'),
          tokens('Cache escrito', 'cacheEscrito'),
          tokens('Saída', 'saida'),
          { title: 'Custo', dataIndex: 'custoUsd', align: 'right', render: dolar },
          {
            title: 'Status',
            dataIndex: 'status',
            render: (s: StatusUso) => <Tag color={STATUS[s].cor}>{STATUS[s].texto}</Tag>,
          },
        ]}
      />
    </Card>
  );
}
