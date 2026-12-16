import dayjs, { type Dayjs } from 'dayjs';
import 'dayjs/locale/pt-br';
import timezone from 'dayjs/plugin/timezone.js';
import utc from 'dayjs/plugin/utc.js';

dayjs.extend(utc);
dayjs.extend(timezone);
dayjs.locale('pt-br');

const FUSO = 'America/Sao_Paulo';

/** Everything in the dashboard is shown in São Paulo time, wherever the browser is. */
export const dataHora = (iso: string) => dayjs(iso).tz(FUSO).format('DD/MM/YYYY HH:mm');

export const diaDaSemana = (iso: string) => dayjs(iso).tz(FUSO).locale('pt-br').format('dddd');

/** Date pickers work in the browser's time zone, so only the date and time shown are kept. */
export const paraCampo = (iso: string) => dayjs(dayjs(iso).tz(FUSO).format('YYYY-MM-DDTHH:mm'));
export const doCampo = (valor: Dayjs) =>
  dayjs.tz(valor.format('YYYY-MM-DDTHH:mm'), FUSO).toISOString();
