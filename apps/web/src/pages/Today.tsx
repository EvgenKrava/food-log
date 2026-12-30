import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Apple, ChevronLeft, ChevronRight, Coffee, MessageCircle, Plus, Replace, Soup, Target, UtensilsCrossed, type LucideIcon } from 'lucide-react';
import { MEALS, type DiaryDay, type DiaryEntry, type Meal, type Nutrients, type Targets } from '@foodlog/contracts';
import { tr } from '../i18n';
import { api } from '../api';
import { ErrorNote, MacroLine, Sheet, Skeleton, kcalText } from '../components';
import { mealLabel, dateTitle, grams, kcal, localDate, shiftDate } from '../format';
import { navigate, useLocation } from '../router';
import { Bowl } from '../Bowl';
import { RemindersOffer } from '../Reminders';
import { MacroRings } from '../MacroRings';
import { BurnedCard } from '../BurnedCard';
import { MACROS } from '../macros';
import { StreakFlame } from '../StreakFlame';
import { refreshDay } from '../streak';
import { targetQuery } from '../add-target';

export function TodayPage() {
  const { query } = useLocation();
  const date = query.get('date') ?? localDate();
  const setDate = (d: string) => navigate(d === localDate() ? '/' : `/?date=${d}`, { replace: true });
  const day = useQuery({ queryKey: ['day', date], queryFn: () => api.day(date) });
  const [editing, setEditing] = useState<DiaryEntry | null>(null);

  const data = day.data;
  const t = data?.targets;

  return (
    <>
      <DayHero date={date} onDate={setDate} day={data} />
      <div className="ot-content">
        <ErrorNote error={day.error} />
        {!data ? (
          <><Skeleton h={110} /><Skeleton h={120} /><Skeleton h={120} /></>
        ) : (
          <div className="ot-cols">
            <div className="ot-col">
              <AskRow />
              <Macros totals={data.totals} targets={t} />
              <BurnedCard key={date} date={date} burned={data.burned} />
              {!t && (
                <a className="ot-row" href="/profile" onClick={(e) => { e.preventDefault(); navigate('/profile'); }}>
                  <span className="ot-row__icon"><Target className="ot-icon" /></span>
                  <span className="ot-row__body">
                    <span className="ot-row__title">{tr('Встановіть денну ціль')}</span>
                    <span className="ot-row__sub">{tr('Розрахуємо калорії та БЖУ за вашими параметрами')}</span>
                  </span>
                </a>
              )}
              <RemindersOffer />
              {MEALS.slice(0, 2).map((meal) => <MealSection key={meal} meal={meal} day={data} onEdit={setEditing} />)}
            </div>
            <div className="ot-col">
              {MEALS.slice(2).map((meal) => <MealSection key={meal} meal={meal} day={data} onEdit={setEditing} />)}
            </div>
          </div>
        )}
      </div>
      {editing && <EditEntrySheet entry={editing} onClose={() => setEditing(null)} />}
    </>
  );
}

/** Looks like a message field, opens the chat: writing "200 g of rice" is the quickest way to log. */
function AskRow() {
  return (
    <a className="fl-ask" href="/chat" onClick={(e) => { e.preventDefault(); navigate('/chat'); }}>
      <MessageCircle className="ot-icon" />
      <span>{tr('Напишіть, що ви з’їли, або спитайте')}</span>
    </a>
  );
}

/** The green top: what is left of the day's goal, with a bowl that fills up as you eat. */
function DayHero({ date, onDate, day }: { date: string; onDate: (d: string) => void; day: DiaryDay | undefined }) {
  const eaten = day?.totals.kcal ?? 0;
  const goal = day?.targets?.kcal;
  const left = goal === undefined ? null : Math.round(goal) - Math.round(eaten);
  const label = left === null ? tr('З’їдено') : left < 0 ? tr('Понад ціль') : tr('Залишилось');
  return (
    <header className="ot-hero">
      <div className="ot-hero__bar">
        <h1 className="fl-hero-title">{dateTitle(date)}</h1>
        <div className="ot-hero__actions">
          {date === localDate() && <StreakFlame />}
          <button className="ot-round" aria-label={tr('Попередній день')} onClick={() => onDate(shiftDate(date, -1))}><ChevronLeft className="ot-icon" /></button>
          <button className="ot-round" aria-label={tr('Наступний день')} onClick={() => onDate(shiftDate(date, 1))}><ChevronRight className="ot-icon" /></button>
        </div>
      </div>
      <div className="ot-hero__body">
        <div className="ot-hero__text">
          <p className="ot-hero__label">{label}</p>
          <p className="ot-hero__value">{day ? kcal(Math.abs(left ?? eaten)) : '…'} <small>{tr('ккал')}</small></p>
          <p className="ot-hero__note">
            {goal === undefined ? '' : tr('з’їдено {eaten} з {goal}', { eaten: kcal(eaten), goal: kcal(goal) })}
          </p>
        </div>
        <div className="ot-hero__art fl-hero-art"><Bowl share={goal ? eaten / goal : eaten > 0 ? 1 : 0} /></div>
      </div>
    </header>
  );
}

function Macros({ totals, targets }: { totals: Nutrients; targets: Targets | null | undefined }) {
  const label = { protein: tr('Білки'), fat: tr('Жири'), carbs: tr('Вуглеводи') };
  return (
    <section className={targets ? 'ot-card fl-macros fl-macros--rings' : 'ot-card fl-macros'}>
      {targets && (
        <MacroRings rings={MACROS.map(({ key, color }) => ({ key, color, share: targets[key] ? totals[key] / targets[key] : 0 }))} />
      )}
      <div className="fl-macros__list">
        {MACROS.map(({ key, color }) => (
          <div key={key} style={{ ['--c' as string]: color }}>
            <span className="fl-macros__label">{label[key]}</span>
            <span className="fl-macros__value">
              {grams(totals[key])} <small>{tr('г')}</small>
              {targets?.[key] ? <span className="fl-macros__goal"> {tr('з {n} г', { n: grams(targets[key]) })}</span> : null}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

const MEAL_LOOK: Record<Meal, { icon: LucideIcon; color: string }> = {
  breakfast: { icon: Coffee, color: '#b86e00' },
  lunch: { icon: Soup, color: '#db5a24' },
  dinner: { icon: UtensilsCrossed, color: '#7b5cff' },
  snack: { icon: Apple, color: '#16875b' },
};

/** One meal: its first row adds food, the rows under it are what was eaten. */
function MealSection({ meal, day, onEdit }: { meal: Meal; day: DiaryDay; onEdit: (e: DiaryEntry) => void }) {
  const entries = day.entries.filter((e) => e.meal === meal);
  const total = day.byMeal[meal];
  const { icon: Icon, color } = MEAL_LOOK[meal];
  const add = `/add?meal=${meal}&date=${day.date}`;
  return (
    <section className="ot-list" aria-label={mealLabel(meal)}>
      <a className="ot-row fl-meal" href={add} aria-label={tr('Додати до «{meal}»', { meal: mealLabel(meal) })} onClick={(ev) => { ev.preventDefault(); navigate(add); }}>
        <span className="ot-row__icon" style={{ ['--c' as string]: color }}><Icon className="ot-icon" /></span>
        <span className="ot-row__body">
          <span className="ot-row__title">{mealLabel(meal)}</span>
          <span className="ot-row__sub ot-num">{entries.length ? <MacroLine n={total} /> : tr('Нічого не записано')}</span>
        </span>
        {entries.length > 0 && <span className="ot-row__value">{kcalText(total.kcal)}</span>}
        <span className="fl-meal__add"><Plus className="ot-icon" /></span>
      </a>
      {entries.map((e) => (
        <button key={e.id} className="ot-row fl-entry" onClick={() => onEdit(e)}>
          <span className="ot-row__body">
            <span className="ot-row__title">{e.name}</span>
            <span className="ot-row__sub ot-num">{grams(e.grams)} {tr('г')} · <MacroLine n={e.nutrients} /></span>
          </span>
          <span className="ot-row__value">{kcal(e.nutrients.kcal)}</span>
        </button>
      ))}
    </section>
  );
}

function EditEntrySheet({ entry, onClose }: { entry: DiaryEntry; onClose: () => void }) {
  const qc = useQueryClient();
  const [value, setValue] = useState(String(entry.grams));
  const [meal, setMeal] = useState<Meal>(entry.meal);
  const g = Number(value.replace(',', '.'));
  const valid = Number.isFinite(g) && g > 0 && g <= 5000;
  const done = async () => {
    await refreshDay(qc, entry.date);
    onClose();
  };
  const save = useMutation({ mutationFn: () => api.updateEntry(entry.date, entry.id, { grams: g, meal }), onSuccess: done });
  const remove = useMutation({ mutationFn: () => api.deleteEntry(entry.date, entry.id), onSuccess: done });
  const swap = `/add?${targetQuery({ date: entry.date, meal, replace: { id: entry.id, grams: valid ? g : entry.grams } })}`;
  return (
    <Sheet title={entry.name} onClose={onClose}>
      <button type="button" className="ot-btn ot-btn--soft ot-btn--sm self-start" onClick={() => navigate(swap)}>
        <Replace className="ot-icon" />
        {tr('Замінити продукт')}
      </button>
      <label className="ot-field">
        <span className="ot-label">{tr('Грами')}</span>
        <input className="ot-input ot-num" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} />
      </label>
      <div className="ot-segment self-start flex-wrap">
        {MEALS.map((m) => (
          <button key={m} type="button" aria-pressed={meal === m} onClick={() => setMeal(m)}>{mealLabel(m)}</button>
        ))}
      </div>
      <p className="ot-label ot-num">{kcalText((entry.per100g.kcal * (valid ? g : 0)) / 100)}</p>
      <ErrorNote error={save.error ?? remove.error} />
      <div className="flex gap-2">
        <button className="ot-btn ot-btn--ghost ot-btn--danger flex-1" disabled={remove.isPending} onClick={() => remove.mutate()}>{tr('Видалити')}</button>
        <button className="ot-btn flex-1" disabled={!valid || save.isPending} onClick={() => save.mutate()}>{tr('Зберегти')}</button>
      </div>
    </Sheet>
  );
}
