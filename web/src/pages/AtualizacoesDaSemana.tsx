import type { StatusAtualizacoes } from '@cbb/shared';
import { Button, Card, Flex, Popconfirm, Tag, Typography } from 'antd';
import { LuRefreshCw } from 'react-icons/lu';
import { useAtualizacoes, useVerificarAtualizacoes } from '../api/atualizacoes';
import { usePodeEditar } from '../api/sessao';
import { dataHora, diaDaSemana } from '../datas';

function rotulo({ situacao, proxima }: StatusAtualizacoes) {
  switch (situacao) {
    case 'atualizado':
      return 'Atualizado';
    case 'hoje':
      return 'Adiado para 10hrs';
    case 'nesta_semana':
      return `Adiado para ${diaDaSemana(proxima)}`;
    case 'proxima_semana':
      return 'Adiado para próxima semana';
  }
}

export function AtualizacoesDaSemana() {
  const { data: status, isLoading } = useAtualizacoes();
  const podeEditar = usePodeEditar();
  const verificar = useVerificarAtualizacoes();

  return (
    <Card title="Atualizações da Semana" loading={isLoading}>
      {status && !status.ativo && (
        <Typography.Text type="secondary">
          O canal de atualizações não está configurado.
        </Typography.Text>
      )}
      {status?.ativo && (
        <Flex wrap justify="space-between" align="center" gap="middle">
          <Flex vertical gap="small" align="start">
            <Tag color={status.situacao === 'atualizado' ? 'green' : 'orange'}>
              {rotulo(status)}
            </Tag>
            <Typography.Text type="secondary">
              Última verificação: {status.ultima ? dataHora(status.ultima) : 'nenhuma ainda'}.
              Próxima: {dataHora(status.proxima)}.
            </Typography.Text>
          </Flex>
          {podeEditar && (
            <Popconfirm
              title="Verificar atualizações agora?"
              description="Se houver novidades do Claude, o resumo sai na hora em #atualizações."
              okText="Verificar"
              cancelText="Voltar"
              // Not awaited: it takes some seconds, and the button already shows the progress.
              onConfirm={() => verificar.mutate(undefined)}
            >
              <Button icon={<LuRefreshCw />} loading={verificar.isPending}>
                Verificar atualizações agora
              </Button>
            </Popconfirm>
          )}
        </Flex>
      )}
    </Card>
  );
}
