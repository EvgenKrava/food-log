import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, Minus, Plus } from 'lucide-react';
import { MOVE_GOAL_MAX, MOVE_GOAL_MIN, type BurnedDay } from '@foodlog/contracts';
import { activeLocale, intlTag, tr } from '../i18n';
import { api } from '../api';
import { BurnedCard } from '../BurnedCard';
import { HealthCard } from '../HealthCard';
import { ErrorNote, Header, Skeleton } from '../components';
import { kcal, localDate, shiftDate } from '../format';
import { BurnRing } from '../MacroRings';
import { navigate } from '../router';

const GOAL_STEP = 10;

/** Burned calories: today's number, the week in rings and the goal. */
export function ActivityPage() {
  const qc = useQueryClient();
  const today = localDate();
  const from = shiftDate(today, -6);
  const activity = useQuery({ queryKey: ['activity', from, today], queryFn: () => api.activity(from, today) });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['activity'] });
    void qc.invalidateQueries({ queryKey: ['day'] });
  };

  const data = activity.data;
  return (
    <>
      <Header
        title={tr('Спалені калорії')}
        left={<button className="ot-round" aria-label={tr('Назад')} onClick={() => navigate('/')}><ChevronLeft className="ot-icon" /></button>}
      />
      <div className="ot-content ot-content--narrow">
        <ErrorNote error={activity.error} />
        {!data ? <Skeleton h={220} /> : (
          <>
            <BurnedCard date={today} burned={{ kcal: data.days.find((d) => d.date === today)?.kcal ?? null, goalKcal: data.goalKcal }} />
            <Week from={from} days={data.days} goalKcal={data.goalKcal} />
            <GoalCard key={data.goalKcal} goalKcal={data.goalKcal} onSaved={refresh} />
            <HealthCard />
          </>
        )}
      </div>
    </>
  );
}

function Week({ from, days, goalKcal }: { from: string; days: readonly BurnedDay[]; goalKcal: number }) {
  const byDate = new Map(days.map((d) => [d.date, d.kcal]));
  return (
    <section className="ot-card fl-week">
      {Array.from({ length: 7 }, (_, i) => shiftDate(from, i)).map((date) => {
        const burned = byDate.get(date);
        const name = new Date(`${date}T12:00:00`).toLocaleDateString(intlTag(activeLocale()), { weekday: 'short' });
        return (
          <button key={date} className={date === localDate() ? 'is-today' : ''} onClick={() => navigate(date === localDate() ? '/' : `/?date=${date}`)}>
            <span>{name}</span>
            <BurnRing share={(burned ?? 0) / goalKcal} />
            <span className="ot-num">{burned === undefined ? '—' : kcal(burned)}</span>
          </button>
        );
      })}
    </section>
  );
}

function GoalCard({ goalKcal, onSaved }: { goalKcal: number; onSaved: () => void }) {
  const [value, setValue] = useState(String(goalKcal));
  const goal = Number(value);
  const valid = Number.isInteger(goal) && goal >= MOVE_GOAL_MIN && goal <= MOVE_GOAL_MAX;
  const save = useMutation({ mutationFn: () => api.putMoveGoal(goal), onSuccess: onSaved });
  const step = (by: number) => setValue(String(Math.min(MOVE_GOAL_MAX, Math.max(MOVE_GOAL_MIN, (valid ? goal : goalKcal) + by))));
  return (
    <form className="ot-card" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <label className="ot-label" htmlFor="move-goal">{tr('Ціль на день, ккал')}</label>
      <div className="flex items-center gap-3">
        <button type="button" className="ot-round" aria-label={tr('Менше')} onClick={() => step(-GOAL_STEP)}><Minus className="ot-icon" /></button>
        <input id="move-goal" className="ot-input ot-num min-w-0 flex-1 text-center" inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value)} />
        <button type="button" className="ot-round" aria-label={tr('Більше')} onClick={() => step(GOAL_STEP)}><Plus className="ot-icon" /></button>
      </div>
      <p className="ot-hint">{tr('Поставте ту саму ціль, що й у застосунку «Фітнес».')}</p>
      <ErrorNote error={save.error} />
      {goal !== goalKcal && <button className="ot-btn ot-btn--block" disabled={!valid || save.isPending}>{tr('Зберегти')}</button>}
    </form>
  );
}
