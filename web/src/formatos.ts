const formatador = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
});
const inteiro = new Intl.NumberFormat('pt-BR');

export const dolar = (valor: number) => formatador.format(valor);
export const numero = (valor: number) => inteiro.format(valor);
export const tamanhoDoArquivo = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
