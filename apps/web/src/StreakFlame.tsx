import { useEffect, useState } from 'react';
import { activeLocale, intlTag, tr } from './i18n';
import { Sheet } from './components';
import { localDate, shiftDate } from './format';
import { navigate } from './router';
import { useStreak, type Streak } from './streak';

const POPPED = 'foodlog.streak-popped';

export function Flame({ lit }: { lit: boolean }) {
  return (
    <svg className={lit ? 'fl-flame is-lit' : 'fl-flame'} viewBox="0 0 24 28" aria-hidden="true">
      <path className="fl-flame__out" d="M12.6 1c.7 4.2 3 6 5.2 8.6C19.900 12 21.500 14.400 21.500 17.600 21.500 23 17.300 27 12 27S2.500 23 2.500 17.600c0-3.500 1.700-6.200 3.600-8.300.3 1.700 1 2.900 2.200 3.600C7.900 8.300 9.300 3.800 12.600 1Z" />
      <path className="fl-flame__in" d="M12.300 13c.4 2.300 1.700 3.300 2.700 4.600.8 1 1.300 2 1.300 3.300 0 2.500-1.900 4.300-4.300 4.300s-4.300-1.800-4.300-4.300c0-1.700.8-2.900 1.700-3.900.3.700.7 1.200 1.300 1.500-.1-2 .3-4 1.600-5.500Z" />
    </svg>
  );
}

/** The flame with the number of days in a row: orange once today has food, grey until then. */
export function StreakFlame() {
  const row = useStreak();
  const [open, setOpen] = useState(false);
  const today = localDate();
  const lit = row?.today ?? false;
  // The flame jumps once a day, when the day has just been counted.
  const [pop, setPop] = useState(false);
  useEffect(() => {
    if (!lit || localStorage.getItem(POPPED) === today) return;
    localStorage.setItem(POPPED, today);
    setPop(true);
  }, [lit, today]);

  if (!row) return null;
  return (
    <>
      <button className={`fl-streak${pop ? ' is-new' : ''}`} aria-label={`${tr('Днів поспіль')}: ${row.days}`} onClick={() => setOpen(true)}>
        <Flame lit={lit} />
        <span>{row.days}</span>
      </button>
      {open && <StreakSheet row={row} today={today} onClose={() => setOpen(false)} />}
    </>
  );
}

function StreakSheet({ row, today, onClose }: { row: Streak; today: string; onClose: () => void }) {
  const week = Array.from({ length: 7 }, (_, i) => shiftDate(today, i - 6));
  const text = row.today
    ? tr('Сьогодні вже зараховано. Чекаємо на вас завтра!')
    : row.days > 0
      ? tr('Запишіть сьогодні хоч щось, щоб вогник не згас.')
      : tr('Запишіть їжу сьогодні, і вогник загориться.');
  return (
    <Sheet title={tr('Днів поспіль')} onClose={onClose}>
      <div className="fl-streak-big">
        <Flame lit={row.today} />
        <b>{row.days}</b>
        <p className="ot-text">{text}</p>
      </div>
      <div className="fl-streak-week" aria-hidden="true">
        {week.map((d) => (
          <span key={d} className={d === today ? 'is-today' : ''}>
            <Flame lit={row.logged.has(d)} />
            {new Date(`${d}T12:00:00`).toLocaleDateString(intlTag(activeLocale()), { weekday: 'short' })}
          </span>
        ))}
      </div>
      <p className="ot-hint">{tr('День зараховується, якщо в щоденнику є хоча б один запис.')}</p>
      {row.today
        ? <button className="ot-btn" onClick={onClose}>{tr('Закрити')}</button>
        : <button className="ot-btn" onClick={() => navigate('/add')}>{tr('Додати їжу')}</button>}
    </Sheet>
  );
}
