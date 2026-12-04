import dayjs from 'dayjs';
import customParseFormat from 'dayjs/plugin/customParseFormat.js';
import timezone from 'dayjs/plugin/timezone.js';
import utc from 'dayjs/plugin/utc.js';

dayjs.extend(utc);
dayjs.extend(timezone);
dayjs.extend(customParseFormat);

export const FUSO = 'America/Sao_Paulo';

/** Midnight in São Paulo, `diasAtras` days before the given instant. */
export function inicioDoDia(instante: Date, diasAtras = 0): Date {
  const dia = dayjs(instante).tz(FUSO).subtract(diasAtras, 'day').format('YYYY-MM-DD');
  return dayjs.tz(`${dia} 00:00`, FUSO).toDate();
}

export const diaLocal = (instante: Date) => dayjs(instante).tz(FUSO).format('YYYY-MM-DD');

/** Reads "25/12/2026" and "19:30" as São Paulo time. Returns null when the date does not exist. */
export function lerDataHora(data: string, hora: string): Date | null {
  if (!dayjs(`${data} ${hora}`, 'DD/MM/YYYY HH:mm', true).isValid()) return null;
  const [dia, mes, ano] = data.split('/');
  return dayjs.tz(`${ano}-${mes}-${dia} ${hora}`, FUSO).toDate();
}
