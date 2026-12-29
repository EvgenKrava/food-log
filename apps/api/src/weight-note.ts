import type { Locale } from '@foodlog/contracts';
import type { WeightNews } from '@foodlog/domain';

type Copy = {
  tag: string;
  first: (kg: string) => string;
  closer: (change: string, date: string) => string;
  away: (change: string, date: string) => string;
  plain: (change: string, date: string) => string;
  same: (date: string) => string;
  start: (change: string, date: string) => string;
  toGoal: (kg: string) => string;
  reached: string;
  underweight: string;
};

const COPY: Record<Locale, Copy> = {
  uk: {
    tag: 'uk-UA',
    first: (kg) => `${kg} кг записано. Це перша точка, від неї й рахуватимемо.`,
    closer: (c, d) => `О, круто! ${c} кг з ${d}.`,
    away: (c, d) => `${c} кг з ${d}. Один замір ще нічого не вирішує, вага гуляє через воду та сіль.`,
    plain: (c, d) => `${c} кг з ${d}.`,
    same: (d) => `Без змін з ${d}.`,
    start: (c, d) => `Усього з ${d}: ${c} кг.`,
    toGoal: (kg) => `До цілі ще ${kg} кг.`,
    reached: 'Ціль досягнуто, вітаю!',
    underweight: 'Ця вага нижча за здорову для вашого зросту. Краще порадьтеся з лікарем.',
  },
  en: {
    tag: 'en-GB',
    first: (kg) => `${kg} kg saved. This is the starting point we will count from.`,
    closer: (c, d) => `Nice! ${c} kg since ${d}.`,
    away: (c, d) => `${c} kg since ${d}. One weigh-in decides nothing, water and salt move it a lot.`,
    plain: (c, d) => `${c} kg since ${d}.`,
    same: (d) => `No change since ${d}.`,
    start: (c, d) => `In total since ${d}: ${c} kg.`,
    toGoal: (kg) => `${kg} kg to go.`,
    reached: 'Goal reached, congratulations!',
    underweight: 'This weight is below the healthy range for your height. Please talk to a doctor.',
  },
  ru: {
    tag: 'ru-RU',
    first: (kg) => `${kg} кг записано. Это первая точка, от неё и будем считать.`,
    closer: (c, d) => `О, круто! ${c} кг с ${d}.`,
    away: (c, d) => `${c} кг с ${d}. Один замер ещё ничего не решает, вес гуляет из-за воды и соли.`,
    plain: (c, d) => `${c} кг с ${d}.`,
    same: (d) => `Без изменений с ${d}.`,
    start: (c, d) => `Всего с ${d}: ${c} кг.`,
    toGoal: (kg) => `До цели ещё ${kg} кг.`,
    reached: 'Цель достигнута, поздравляю!',
    underweight: 'Этот вес ниже здорового для вашего роста. Лучше посоветуйтесь с врачом.',
  },
};

/** The reaction to a weigh-in. The numbers never go through the model, so they are always right. */
export function weightNote(news: WeightNews, locale: Locale): string {
  const copy = COPY[locale];
  const num = (n: number) => n.toLocaleString(copy.tag, { maximumFractionDigits: 1 });
  const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${num(Math.abs(n))}`;
  const day = (date: string) =>
    new Date(`${date}T12:00:00Z`).toLocaleDateString(copy.tag, { day: 'numeric', month: 'long', timeZone: 'UTC' });

  const lines: string[] = [];
  if (!news.since) lines.push(copy.first(num(news.kg)));
  else if (news.trend === 'same') lines.push(copy.same(day(news.since.date)));
  else {
    const say =
      news.trend === 'closer' && !news.underweight ? copy.closer : news.trend === 'away' ? copy.away : copy.plain;
    lines.push(say(signed(news.since.change), day(news.since.date)));
  }
  if (news.start) lines.push(copy.start(signed(news.start.change), day(news.start.date)));
  if (news.underweight) lines.push(copy.underweight);
  else if (news.toGoal === 0) lines.push(copy.reached);
  else if (news.toGoal !== null) lines.push(copy.toGoal(num(news.toGoal)));
  return lines.join(' ');
}
