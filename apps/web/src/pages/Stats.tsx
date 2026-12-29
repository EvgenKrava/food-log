import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ruler } from 'lucide-react';
import { WEIGHT_KG_MAX, WEIGHT_KG_MIN, type Profile } from '@foodlog/contracts';
import { tr, activeLocale, intlTag } from '../i18n';
import { api } from '../api';
import { BodyHero } from '../BodyHero';
import { RingCalendar } from '../RingCalendar';
import { TypingDots } from './Assistant';
import { WeightChart } from '../WeightChart';
import { bmiOf } from '../body';
import { ErrorNote, Skeleton, kcalText } from '../components';
import { grams, kcal, localDate, shiftDate } from '../format';
import { dayNumber, onTarget, streak, weightAt } from '../progress';
import { navigate } from '../router';

const DAYS_LOADED = 31;
const HEALTHY_BMI_FROM = 18.5;

const dayMonth = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString(intlTag(activeLocale()), { day: 'numeric', month: 'long' });
const toKg = (s: string) => Number(s.replace(',', '.'));
const validKg = (n: number) => n >= WEIGHT_KG_MIN && n <= WEIGHT_KG_MAX;

export function StatsPage() {
  const [range, setRange] = useState<7 | 30>(7);
  const to = localDate();
  const loadedFrom = shiftDate(to, -(DAYS_LOADED - 1));
  const from = shiftDate(to, -(range - 1));
  const stats = useQuery({ queryKey: ['stats', loadedFrom, to], queryFn: () => api.stats(loadedFrom, to) });

  const byDate = new Map(stats.data?.days.map((d) => [d.date, d.totals]) ?? []);
  const targets = stats.data?.targets;
  const target = targets?.kcal;
  const days = Array.from({ length: range }, (_, i) => shiftDate(from, i));
  const logged = (stats.data?.days ?? []).filter((d) => d.date >= from);
  const month = (stats.data?.days ?? []).filter((d) => d.date > loadedFrom);
  const max = Math.max(target ?? 0, ...logged.map((d) => d.totals.kcal), 1);
  const avg = (k: 'kcal' | 'protein' | 'fat' | 'carbs') => (logged.length ? logged.reduce((s, d) => s + d.totals[k], 0) / logged.length : 0);
  const row = streak(new Set(byDate.keys()), to, (d) => shiftDate(d, -1));

  return (
    <>
      <WeightProgress today={to}>
        <ErrorNote error={stats.error} />
        {!stats.data ? <Skeleton h={220} /> : (
          <>
            <div className="fl-tiles">
              <Tile value={row >= DAYS_LOADED ? `${DAYS_LOADED}+` : String(row)} label={tr('Днів поспіль')} />
              {target ? <Tile value={String(month.filter((d) => onTarget(d.totals, target)).length)} label={tr('Днів у межах цілі')} sub={tr('за 30 днів')} /> : null}
              <Tile value={String(month.length)} label={tr('Днів із записами')} sub={tr('за 30 днів')} />
            </div>
            <section className="ot-card">
              <div className="ot-segment ot-segment--wide" role="group">
                <button aria-pressed={range === 7} onClick={() => setRange(7)}>{tr('Тиждень')}</button>
                <button aria-pressed={range === 30} onClick={() => setRange(30)}>{tr('Місяць')}</button>
              </div>
              <div className="ot-stat">
                <span className="ot-stat__value">{kcal(avg('kcal'))}</span>
                <span className="ot-stat__unit">{tr('ккал у середньому за день')}{target ? ` · ${tr('ціль')} ${kcal(target)}` : ''}</span>
              </div>
              {range === 30 && targets ? (
                <RingCalendar from={loadedFrom} today={to} totals={byDate} targets={targets} />
              ) : (
                <div className="ot-bars" style={{ gap: range === 30 ? 3 : 8 }}>
                  {days.map((d) => {
                    const v = byDate.get(d)?.kcal ?? 0;
                    return <i key={d} className={d === to ? 'is-today' : ''} style={{ ['--h' as string]: `${(v / max) * 100}%` }} title={`${d}: ${kcalText(v)}`} />;
                  })}
                </div>
              )}
              {range === 7 && (
                <div className="fl-days" aria-hidden="true">
                  {days.map((d) => (
                    <span key={d} className={d === to ? 'is-today' : ''}>
                      {new Date(`${d}T12:00:00`).toLocaleDateString(intlTag(activeLocale()), { weekday: 'short' })}
                    </span>
                  ))}
                </div>
              )}
              <p className="ot-caption ot-num">
                {tr('Б')} {grams(avg('protein'))} · {tr('Ж')} {grams(avg('fat'))} · {tr('В')} {grams(avg('carbs'))} {tr('г у середньому')}
              </p>
            </section>
          </>
        )}
      </WeightProgress>
    </>
  );
}

function Tile({ value, label, sub }: { value: string; label: string; sub?: string }) {
  return (
    <div className="ot-card fl-tile">
      <span className="fl-tile__value">{value}</span>
      <span className="fl-tile__label">{label}</span>
      {sub && <span className="fl-tile__sub">{sub}</span>}
    </div>
  );
}

/** The silhouette with the weight chart that moves it; `children` stand in the other column. */
function WeightProgress({ today, children }: { today: string; children: React.ReactNode }) {
  const qc = useQueryClient();
  const weights = useQuery({ queryKey: ['weights', today], queryFn: () => api.weights(shiftDate(today, -365), today) });
  const profileQuery = useQuery({ queryKey: ['profile'], queryFn: api.profile });
  const profile = profileQuery.data?.profile;
  const [day, setDay] = useState<number | null>(null);
  const [kg, setKg] = useState('');
  const weightNote = useMutation({
    mutationFn: () => api.weightNote({ date: today, language: activeLocale() }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['chat'] }),
  });
  const addWeight = useMutation({
    mutationFn: () => api.putWeight(today, toKg(kg)),
    onSuccess: () => {
      setKg('');
      weightNote.mutate();
      void qc.invalidateQueries({ queryKey: ['weights'] });
      void qc.invalidateQueries({ queryKey: ['profile'] });
      void qc.invalidateQueries({ queryKey: ['day'] });
      void qc.invalidateQueries({ queryKey: ['stats'] });
    },
  });

  const entries = weights.data?.entries ?? [];
  const first = entries[0];
  const last = entries.at(-1);
  const start = first?.kg ?? null;
  const now = last?.kg ?? null;
  const shown = day === null ? now : weightAt(entries, day);
  const goal = profile?.goalWeightKg;
  const dateOf = (n: number) => dayMonth(first ? shiftDate(first.date, n - dayNumber(first.date)) : today);

  const change = first && last && first !== last ? Math.round(((shown ?? last.kg) - first.kg) * 10) / 10 : null;
  const note =
    weights.data && !last ? tr('Запишіть вагу, і силует почне змінюватися разом з вами.')
    : change === null || !first ? ''
    : change === 0 ? tr('Без змін з {date}', { date: dayMonth(first.date) })
    : tr('{kg} кг з {date}', { kg: `${change > 0 ? '+' : '−'}${grams(Math.abs(change))}`, date: dayMonth(first.date) });

  return (
    <>
      <BodyHero
        sex={profile?.sex}
        heightCm={profile?.heightCm}
        kg={shown}
        start={start}
        goal={goal}
        scrubbing={day !== null}
        label={day === null ? tr('Вага зараз') : dateOf(day)}
        note={note}
      />
      <div className="ot-content">
        <ErrorNote error={weights.error ?? profileQuery.error} />
        <div className="ot-cols">
          <div className="ot-col">
            <section className="ot-card">
              <h2 className="ot-h3">{tr('Вага')}</h2>
              {entries.length > 1 && (
                <>
                  <WeightChart entries={entries} goal={goal} day={day} onDay={setDay} dayLabel={dateOf} />
                  <p className="ot-hint">{tr('Проведіть пальцем по графіку, щоб побачити себе раніше')}</p>
                </>
              )}
              <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); addWeight.mutate(); }}>
                <input className="ot-input ot-num" inputMode="decimal" aria-label={tr('Вага сьогодні, кг')} placeholder={tr('Вага сьогодні, кг')} value={kg} onChange={(e) => setKg(e.target.value)} />
                <button className="ot-btn" disabled={!validKg(toKg(kg)) || addWeight.isPending}>{tr('Зберегти')}</button>
              </form>
              <ErrorNote error={addWeight.error} />
              {/* A failed reaction is not worth an error: the weight itself is saved. */}
              {weightNote.isPending && <TypingDots />}
              {weightNote.data?.messages.map((m) => (
                <div key={m.id} className="fl-weight-note" role="status">
                  <p>{m.text}</p>
                  <a className="ot-btn ot-btn--soft" href="/chat" onClick={(e) => { e.preventDefault(); navigate('/chat'); }}>{tr('Відповісти')}</a>
                </div>
              ))}
              {profile && <GoalWeight key={goal} profile={profile} />}
              <p className="ot-hint">{goal === undefined ? tr('Силует приблизний, за зростом і вагою.') : tr('Пунктир: ваша ціль. Силует приблизний, за зростом і вагою.')}</p>
            </section>
            {profileQuery.data && !profile && (
              <a className="ot-row" href="/profile" onClick={(e) => { e.preventDefault(); navigate('/profile'); }}>
                <span className="ot-row__icon"><Ruler className="ot-icon" /></span>
                <span className="ot-row__body"><span className="ot-row__title whitespace-normal">{tr('Вкажіть зріст і стать, щоб силует був схожий на вас')}</span></span>
              </a>
            )}
          </div>
          <div className="ot-col">{children}</div>
        </div>
      </div>
    </>
  );
}

function GoalWeight({ profile }: { profile: Profile }) {
  const qc = useQueryClient();
  const goal = profile.goalWeightKg;
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(goal === undefined ? '' : String(goal));
  const n = toKg(value);
  const save = useMutation({
    mutationFn: () => api.putProfile({ ...profile, goalWeightKg: value.trim() === '' ? null : n }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['profile'] });
      setEditing(false);
    },
  });
  if (!editing) {
    return (
      <div className="flex items-center justify-between gap-3">
        <span className="ot-label">{goal === undefined ? tr('Цільова вага') : <>{tr('Цільова вага')}: <b className="ot-num">{grams(goal)} {tr('кг')}</b></>}</span>
        <button className="ot-btn ot-btn--ghost" onClick={() => setEditing(true)}>{goal === undefined ? tr('Додати') : tr('Змінити')}</button>
      </div>
    );
  }
  return (
    <>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <input className="ot-input ot-num" autoFocus inputMode="decimal" aria-label={tr('Цільова вага, кг')} placeholder={tr('Цільова вага, кг')} value={value} onChange={(e) => setValue(e.target.value)} />
        <button className="ot-btn" disabled={!(value.trim() === '' ? goal !== undefined : validKg(n)) || save.isPending}>{tr('Зберегти')}</button>
      </form>
      {validKg(n) && bmiOf(n, profile.heightCm) < HEALTHY_BMI_FROM && (
        <p className="ot-hint">{tr('Ця вага нижча за здорову для вашого зросту. Краще порадьтеся з лікарем.')}</p>
      )}
      <ErrorNote error={save.error} />
    </>
  );
}
