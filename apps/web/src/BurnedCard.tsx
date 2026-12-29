import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, X } from 'lucide-react';
import { BURNED_KCAL_MAX, type DayBurned } from '@foodlog/contracts';
import { tr } from './i18n';
import { api } from './api';
import { ErrorNote } from './components';
import { kcal } from './format';
import { BurnRing } from './MacroRings';
import { navigate } from './router';

/** Burned calories of a day as a Move ring. The button opens the field for the number; the rest opens the week and the goal. */
export function BurnedCard({ date, burned }: { date: string; burned: DayBurned }) {
  const [editing, setEditing] = useState(false);
  const { goalKcal } = burned;
  return (
    <section className="ot-card fl-burned">
      <a className="fl-burned__main" href="/activity" onClick={(e) => { e.preventDefault(); navigate('/activity'); }}>
        <BurnRing className="fl-burned__ring" share={(burned.kcal ?? 0) / goalKcal} />
        <span className="fl-burned__text">
          <span className="fl-macros__label">{tr('Спалено')}</span>
          <span className="fl-macros__value">
            {burned.kcal === null ? '—' : kcal(burned.kcal)}
            <span className="fl-macros__goal"> {tr('з {goal} ккал', { goal: kcal(goalKcal) })}</span>
          </span>
        </span>
      </a>
      <button
        type="button"
        className="ot-round"
        aria-expanded={editing}
        aria-label={editing ? tr('Скасувати') : tr('Записати спалені калорії')}
        onClick={() => setEditing(!editing)}
      >
        {editing ? <X className="ot-icon" /> : burned.kcal === null ? <Plus className="ot-icon" /> : <Pencil className="ot-icon" />}
      </button>
      {editing && <BurnedForm date={date} saved={burned.kcal} onDone={() => setEditing(false)} />}
    </section>
  );
}

/** An emptied field removes the day's number. */
function BurnedForm({ date, saved, onDone }: { date: string; saved: number | null; onDone: () => void }) {
  const qc = useQueryClient();
  const [value, setValue] = useState(saved === null ? '' : String(saved));
  const text = value.trim();
  const removing = text === '' && saved !== null;
  const valid = removing || (/^\d+$/.test(text) && Number(text) <= BURNED_KCAL_MAX);
  const save = useMutation<unknown>({
    mutationFn: () => (removing ? api.deleteBurned(date) : api.putBurned(date, Number(text))),
    onSuccess: async () => {
      await Promise.all([qc.invalidateQueries({ queryKey: ['day'] }), qc.invalidateQueries({ queryKey: ['activity'] })]);
      onDone();
    },
  });
  return (
    <>
      <form className="fl-burned__form" onSubmit={(e) => { e.preventDefault(); if (valid) save.mutate(); }}>
        <input
          className="ot-input ot-num min-w-0 flex-1"
          inputMode="numeric"
          autoFocus
          placeholder={tr('Спалено, ккал')}
          aria-label={tr('Спалено, ккал')}
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        <button className="ot-btn" disabled={!valid || save.isPending}>{removing ? tr('Прибрати') : tr('Зберегти')}</button>
      </form>
      <ErrorNote error={save.error} />
    </>
  );
}
