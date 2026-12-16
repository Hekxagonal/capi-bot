import { CANAIS_EVENTO } from '@cbb/shared';
import { Line } from '@ant-design/charts';
import { Card, Col, Empty, Flex, Progress, Row, Statistic, theme, Typography } from 'antd';
import { useEventos } from '../api/eventos';
import { useResumo } from '../api/uso';
import { dataHora } from '../datas';
import { dolar, numero } from '../formatos';
import { useTema } from '../tema';
import { AtualizacoesDaSemana } from './AtualizacoesDaSemana';

export default function VisaoGeral() {
  const { data: resumo, isLoading } = useResumo();
  const { data: eventos } = useEventos();
  const { escuro } = useTema();
  const { token } = theme.useToken();

  const proximos = (eventos ?? []).filter((e) => e.situacao === 'agendado').reverse();
  const usado = resumo?.tetoDiarioUsd ? (resumo.custoHoje / resumo.tetoDiarioUsd) * 100 : 100;
  const numeros = [
    { title: 'Custo hoje', value: dolar(resumo?.custoHoje ?? 0) },
    { title: 'Últimos 7 dias', value: dolar(resumo?.custo7Dias ?? 0) },
    { title: 'Últimos 30 dias', value: dolar(resumo?.custo30Dias ?? 0) },
    {
      title: 'Prompt lido do cache (30 dias)',
      value: `${Math.round((resumo?.taxaCache ?? 0) * 100)}%`,
    },
    { title: 'Limites atingidos (30 dias)', value: numero(resumo?.limitesAtingidos30Dias ?? 0) },
  ];

  return (
    <Row gutter={[16, 16]}>
      {numeros.map((item) => (
        <Col key={item.title} xs={24} sm={12} md={8} xl={{ flex: '1 1 0' }}>
          <Card style={{ height: '100%' }}>
            <Statistic {...item} loading={isLoading} />
          </Card>
        </Col>
      ))}
      <Col span={24}>
        <Card title="Teto de gasto de hoje" loading={isLoading}>
          <Progress
            percent={Math.min(100, usado)}
            status={usado >= 100 ? 'exception' : 'normal'}
            format={() => `${Math.round(usado)}%`}
          />
          <Typography.Text type="secondary">
            {dolar(resumo?.custoHoje ?? 0)} de {dolar(resumo?.tetoDiarioUsd ?? 0)}
          </Typography.Text>
        </Card>
      </Col>
      <Col span={24}>
        <AtualizacoesDaSemana />
      </Col>
      <Col xs={24} xl={16}>
        <Card title="Perguntas por dia (30 dias)" loading={isLoading}>
          <Line
            data={resumo?.perguntasPorDia ?? []}
            xField={(d: { dia: string }) => d.dia.slice(5).split('-').reverse().join('/')}
            yField="perguntas"
            height={280}
            animate={false}
            theme={escuro ? 'classicDark' : 'classic'}
            style={{ stroke: token.colorPrimary, lineWidth: 2 }}
            scale={{ y: { domainMin: 0, nice: true } }}
            axis={{
              x: { title: false, labelAutoHide: true, labelAutoRotate: false },
              y: { title: false, labelFormatter: (v: number) => (Number.isInteger(v) ? v : '') },
            }}
            tooltip={{ items: [{ channel: 'y', name: 'Perguntas', color: token.colorPrimary }] }}
          />
        </Card>
      </Col>
      <Col xs={24} xl={8}>
        <Card title="Próximos eventos" style={{ height: '100%' }}>
          {proximos.length === 0 && (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Nenhum evento marcado" />
          )}
          <Flex vertical gap="middle">
            {proximos.slice(0, 5).map((e) => (
              <Flex vertical key={e.id}>
                <Typography.Text strong>{e.titulo}</Typography.Text>
                <Typography.Text type="secondary">
                  {dataHora(e.inicio)}, {CANAIS_EVENTO[e.canal]}
                </Typography.Text>
              </Flex>
            ))}
          </Flex>
        </Card>
      </Col>
    </Row>
  );
}
