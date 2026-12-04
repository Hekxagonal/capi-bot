import { CANAIS_EVENTO, eventoSchema, type DadosEvento, type Evento } from '@cbb/shared';
import {
  Button,
  Card,
  DatePicker,
  Flex,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Select,
  Space,
  Table,
  Tag,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useState } from 'react';
import { LuPlus } from 'react-icons/lu';
import { useCancelarEvento, useEventos, useSalvarEvento } from '../api/eventos';
import { usePodeEditar } from '../api/sessao';
import { dataHora, doCampo, paraCampo } from '../datas';
import { regra } from '../regra';

type Campos = Omit<DadosEvento, 'inicio'> & { inicio: Dayjs };

const SITUACOES = { agendado: 'processing', encerrado: 'default', cancelado: 'error' };
const { shape } = eventoSchema;

export default function Eventos() {
  const { data, isLoading } = useEventos();
  const podeEditar = usePodeEditar();
  const salvar = useSalvarEvento();
  const cancelar = useCancelarEvento();
  const [edicao, setEdicao] = useState<Evento | 'novo' | null>(null);
  const [form] = Form.useForm<Campos>();
  const evento = edicao === 'novo' ? null : edicao;

  return (
    <Card>
      {podeEditar && (
        <Flex justify="end" style={{ marginBottom: 16 }}>
          <Button type="primary" icon={<LuPlus />} onClick={() => setEdicao('novo')}>
            Criar evento
          </Button>
        </Flex>
      )}
      <Table<Evento>
        rowKey="id"
        size="middle"
        loading={isLoading}
        dataSource={data}
        scroll={{ x: 'max-content' }}
        columns={[
          { title: 'Evento', dataIndex: 'titulo' },
          { title: 'Início', dataIndex: 'inicio', render: dataHora },
          { title: 'Duração', dataIndex: 'duracaoMinutos', render: (m: number) => `${m} min` },
          {
            title: 'Canal',
            dataIndex: 'canal',
            render: (c: Evento['canal']) => CANAIS_EVENTO[c],
          },
          {
            title: 'Situação',
            dataIndex: 'situacao',
            render: (s: Evento['situacao']) => (
              <Tag color={SITUACOES[s]}>{s[0]?.toUpperCase() + s.slice(1)}</Tag>
            ),
          },
          {
            title: 'Ações',
            hidden: !podeEditar,
            render: (_, e) =>
              e.situacao === 'agendado' &&
              dayjs(e.inicio).isAfter(dayjs()) && (
                <Space>
                  <Button size="small" onClick={() => setEdicao(e)}>
                    Editar
                  </Button>
                  <Popconfirm
                    title="Cancelar este evento?"
                    description="O cancelamento é avisado em #agenda."
                    okText="Cancelar evento"
                    cancelText="Voltar"
                    onConfirm={() => cancelar.mutateAsync(e.id)}
                  >
                    <Button size="small" danger>
                      Cancelar
                    </Button>
                  </Popconfirm>
                </Space>
              ),
          },
        ]}
      />
      <Modal
        title={evento ? 'Editar evento' : 'Criar evento'}
        open={edicao !== null}
        okText={evento ? 'Salvar' : 'Criar e anunciar'}
        confirmLoading={salvar.isPending}
        onCancel={() => setEdicao(null)}
        onOk={() => form.submit()}
        destroyOnHidden
        mask={{ closable: false }}
      >
        <Form<Campos>
          key={evento?.id ?? 'novo'}
          form={form}
          layout="vertical"
          requiredMark={false}
          preserve={false}
          initialValues={
            evento
              ? { ...evento, inicio: paraCampo(evento.inicio) }
              : { duracaoMinutos: 60, canal: 'palco' }
          }
          onFinish={({ inicio, ...campos }) =>
            salvar.mutate(
              { id: evento?.id, dados: { ...campos, inicio: doCampo(inicio) } },
              { onSuccess: () => setEdicao(null) },
            )
          }
        >
          <Form.Item name="titulo" label="Título" rules={[regra(shape.titulo)]}>
            <Input maxLength={100} />
          </Form.Item>
          <Form.Item name="descricao" label="Descrição" rules={[regra(shape.descricao)]}>
            <Input.TextArea rows={4} maxLength={1000} showCount />
          </Form.Item>
          <Form.Item
            name="inicio"
            label="Início (horário de Brasília)"
            rules={[{ required: true, message: 'Campo obrigatório' }]}
          >
            <DatePicker
              showTime={{ format: 'HH:mm', minuteStep: 5 }}
              format="DD/MM/YYYY HH:mm"
              style={{ width: '100%' }}
            />
          </Form.Item>
          <Form.Item
            name="duracaoMinutos"
            label="Duração em minutos"
            rules={[regra(shape.duracaoMinutos)]}
          >
            <InputNumber step={15} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="canal" label="Canal" rules={[regra(shape.canal)]}>
            <Select
              options={Object.entries(CANAIS_EVENTO).map(([value, label]) => ({ value, label }))}
            />
          </Form.Item>
        </Form>
      </Modal>
    </Card>
  );
}
