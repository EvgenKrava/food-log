import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ruler } from 'lucide-react';
import { WEIGHT_KG_MAX, WEIGHT_KG_MIN, type Profile, type WeightEntry } from '@foodlog/contracts';
import { tr, activeLocale, intlTag } from '../i18n';
import { api } from '../api';
import { BodyHero } from '../BodyHero';
import { RingCalendar } from '../RingCalendar';
import { TypingDots } from './Assistant';
import { WeightChart } from '../WeightChart';
import { compositionAt, fatPctOf, leanAt, leanAtGoal, type Person } from '../composition';
import { ErrorNote, Skeleton, kcalText } from '../components';
import { grams, kcal, localDate, shiftDate } from '../format';
import { dayNumber, onTarget } from '../progress';
import { DAYS_LOADED, statsQuery, useStreak } from '../streak';
import { navigate } from '../router';

const HEALTHY_BMI_FROM = 18.5;
/** Whose body is drawn until the profile is filled in. */
const SOMEBODY: Person = { sex: 'male', heightCm: 172, age: 35 };
const FAT_SLIDER = { min: 4, max: 60, step: 0.5 };

const dayMonth = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString(intlTag(activeLocale()), { day: 'numeric', month: 'long' });
const toKg = (s: string) => Number(s.replace(',', '.'));
const bmiOf = (kg: number, heightCm: number) => kg / (heightCm / 100) ** 2;
const validKg = (n: number) => n >= WEIGHT_KG_MIN && n <= WEIGHT_KG_MAX;

export function StatsPage() {
  const [range, setRange] = useState<7 | 30>(7);
  const to = localDate();
  const loadedFrom = shiftDate(to, -(DAYS_LOADED - 1));
  const from = shiftDate(to, -(range - 1));
  const stats = useQuery(statsQuery(to));

  const byDate = new Map(stats.data?.days.map((d) => [d.date, d.totals]) ?? []);
  const targets = stats.data?.targets;
  const target = targets?.kcal;
  const days = Array.from({ length: range }, (_, i) => shiftDate(from, i));
  const logged = (stats.data?.days ?? []).filter((d) => d.date >= from);
  const month = (stats.data?.days ?? []).filter((d) => d.date > loadedFrom);
  const max = Math.max(target ?? 0, ...logged.map((d) => d.totals.kcal), 1);
  const avg = (k: 'kcal' | 'protein' | 'fat' | 'carbs') => (logged.length ? logged.reduce((s, d) => s + d.totals[k], 0) / logged.length : 0);
  const row = useStreak();

  return (
    <>
      <WeightProgress today={to}>
        <ErrorNote error={stats.error} />
        {!stats.data ? <Skeleton h={220} /> : (
          <>
            <div className="fl-tiles">
              <Tile value={row ? String(row.days) : '…'} label={tr('Днів поспіль')} />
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
  /** Body fat on the slider, not saved yet. */
  const [fatDraft, setFatDraft] = useState<number | null>(null);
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
  const person: Person = profile
    ? { sex: profile.sex, heightCm: profile.heightCm, age: Number(today.slice(0, 4)) - profile.birthYear }
    : SOMEBODY;
  // The slider moves the body before anything is saved, as if the latest weigh-in had this body fat.
  const drawn = last && fatDraft !== null ? [...entries.slice(0, -1), { ...last, bodyFatPct: fatDraft }] : entries;
  const at = (n: number) => compositionAt(drawn, n, person);
  const now = last ? at(dayNumber(last.date)) : null;
  const begin = first ? at(dayNumber(first.date)) : null;
  const body = day === null ? now : at(day);
  const shown = body?.kg ?? null;
  const emptyKg = 22 * (person.heightCm / 100) ** 2;
  const emptyLean = leanAt([], 0, emptyKg, person);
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
        sex={person.sex}
        heightCm={person.heightCm}
        kg={shown}
        lean={body?.lean ?? emptyLean}
        start={start}
        startLean={begin?.lean ?? emptyLean}
        goal={goal}
        goalLean={goal === undefined ? emptyLean : leanAtGoal(now?.kg ?? emptyKg, now?.lean ?? emptyLean, goal)}
        scrubbing={day !== null || fatDraft !== null}
        label={day === null ? tr('Вага зараз') : dateOf(day)}
        note={note}
      />
      <div className="ot-content">
        <ErrorNote error={weights.error ?? profileQuery.error} />
        <div className="ot-cols">
          <div className="ot-col">
            {last && now && (
              <BodyFat last={last} now={now} measured={entries.some((e) => e.bodyFatPct !== undefined)} draft={fatDraft} onDraft={setFatDraft} />
            )}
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
              <p className="ot-hint">{goal === undefined ? tr('Силует приблизний: за зростом, вагою і відсотком жиру.') : tr('Пунктир: ваша ціль. Силует приблизний: за зростом, вагою і відсотком жиру.')}</p>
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

type BodyFatProps = {
  last: WeightEntry;
  now: { kg: number; lean: number };
  measured: boolean;
  draft: number | null;
  onDraft: (pct: number | null) => void;
};

/** Body fat on a slider that reshapes the silhouette at once; it is saved with the latest weigh-in. */
function BodyFat({ last, now, measured, draft, onDraft }: BodyFatProps) {
  const qc = useQueryClient();
  const save = useMutation({
    mutationFn: (pct: number | null) => api.putWeight(last.date, last.kg, pct),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['weights'] });
      onDraft(null);
    },
  });
  const pct = fatPctOf(now.kg, now.lean);
  const label = `${grams(pct)}%`;
  return (
    <section className="ot-card">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="ot-h3">{tr('Відсоток жиру')}</h2>
        <span className="fl-fat__value">{measured || draft !== null ? label : `≈ ${label}`}</span>
      </div>
      <input
        className="fl-fat__range"
        type="range"
        {...FAT_SLIDER}
        value={Math.round(pct * 2) / 2}
        disabled={save.isPending}
        aria-label={tr('Відсоток жиру')}
        aria-valuetext={label}
        style={{ ['--p' as string]: `${((pct - FAT_SLIDER.min) / (FAT_SLIDER.max - FAT_SLIDER.min)) * 100}%` }}
        onChange={(e) => onDraft(Number(e.target.value))}
      />
      <dl className="fl-fat__parts">
        <div><dt>{tr('Жир')}</dt><dd>{grams(now.kg - now.lean)} {tr('кг')}</dd></div>
        <div><dt>{tr('Без жиру: м’язи, кістки, вода')}</dt><dd>{grams(now.lean)} {tr('кг')}</dd></div>
      </dl>
      {draft !== null ? (
        <div className="flex gap-2">
          <button className="ot-btn ot-btn--ghost flex-1" disabled={save.isPending} onClick={() => onDraft(null)}>{tr('Скасувати')}</button>
          <button className="ot-btn flex-1" disabled={save.isPending} onClick={() => save.mutate(draft)}>{tr('Зберегти')}</button>
        </div>
      ) : (
        <p className="ot-hint">
          {!measured ? tr('Поки це оцінка за зростом, вагою та віком. Поставте своє число, і силует покаже, скільки у вас м’язів.')
            : last.bodyFatPct === undefined ? tr('Пораховано від останнього заміру. Поставте нове число, коли знову виміряєте.')
            : tr('Записано разом із вагою за {date}.', { date: dayMonth(last.date) })}
        </p>
      )}
      {draft === null && last.bodyFatPct !== undefined && (
        <button className="ot-btn ot-btn--ghost self-start" disabled={save.isPending} onClick={() => save.mutate(null)}>{tr('Прибрати цей замір')}</button>
      )}
      <ErrorNote error={save.error} />
    </section>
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
