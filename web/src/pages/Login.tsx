import { Alert, Button, Card, Flex, Typography } from 'antd';
import { FaDiscord } from 'react-icons/fa6';
import { useSearchParams } from 'react-router';

export function Login() {
  const [parametros] = useSearchParams();
  return (
    <Flex justify="center" align="center" style={{ minHeight: '100vh', padding: 16 }}>
      <Card style={{ maxWidth: 400 }}>
        <Flex vertical gap="middle">
          <Typography.Title level={3} style={{ margin: 0 }}>
            Claude Builders Brasil
          </Typography.Title>
          <Typography.Text type="secondary">
            Painel da Organização: uso, custo, eventos e configuração do bot.
          </Typography.Text>
          {parametros.get('login') === 'falhou' && (
            <Alert type="error" showIcon title="O login não foi concluído. Tente de novo." />
          )}
          <Button type="primary" size="large" icon={<FaDiscord />} href="/auth/discord">
            Entrar com o Discord
          </Button>
        </Flex>
      </Card>
    </Flex>
  );
}
