import { useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Camera, ChevronDown, ChevronUp, Minus, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { MEALS, MealSchema, PLATE_ITEMS_MAX, PlateItemSchema, type Meal, type PlateItem } from '@foodlog/contracts';
import { defaultMealForHour, scaleNutrients, sumNutrients } from '@foodlog/domain';
import { activeLocale, tr } from '../i18n';
import { ApiError, api } from '../api';
import { ErrorNote, Header, MacroLine, kcalText } from '../components';
import { grams as gramsText, localDate, mealLabel } from '../format';
import { navigate, useLocation } from '../router';
import { photoToJpegBase64 } from '../photo';
import { refreshDay } from '../streak';

/** One editable food: every number stays text while the person types. */
type Row = { key: number; name: string; grams: string; kcal: string; protein: string; fat: string; carbs: string; open: boolean };

const num = (s: string) => Number(s.replace(',', '.'));
const text = (n: number) => String(n);
let nextKey = 1;

const toRow = (i: PlateItem): Row => ({
  key: nextKey++,
  name: i.name,
  grams: text(i.grams),
  kcal: text(i.per100g.kcal),
  protein: text(i.per100g.protein),
  fat: text(i.per100g.fat),
  carbs: text(i.per100g.carbs),
  open: false,
});

const emptyRow = (): Row => ({ key: nextKey++, name: '', grams: '100', kcal: '', protein: '', fat: '', carbs: '', open: true });

function parseRow(r: Row) {
  return PlateItemSchema.safeParse({
    name: r.name,
    grams: num(r.grams),
    per100g: { kcal: num(r.kcal || '0'), protein: num(r.protein || '0'), fat: num(r.fat || '0'), carbs: num(r.carbs || '0') },
  });
}

function scanErrorText(err: unknown): string {
  if (err instanceof ApiError && err.code === 'QUOTA_EXCEEDED') return tr('Ліміт розпізнавань фото на сьогодні вичерпано. Додайте їжу через пошук.');
  if (err instanceof ApiError && err.code === 'SCAN_UNREADABLE') return tr('Не вдалося розпізнати їжу. Сфотографуйте тарілку зверху при доброму світлі.');
  return tr('Розпізнавання зараз недоступне. Спробуйте пізніше або додайте через пошук.');
}

export function PlatePage() {
  const { query } = useLocation();
  const qc = useQueryClient();
  const date = query.get('date') ?? localDate();
  const [meal, setMeal] = useState<Meal>(MealSchema.safeParse(query.get('meal')).data ?? defaultMealForHour(new Date().getHours()));
  const [note, setNote] = useState('');
  const [preview, setPreview] = useState<string | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const photoInput = useRef<HTMLInputElement>(null);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const scan = useMutation({
    mutationFn: async (file: File) => {
      const image = await photoToJpegBase64(file);
      const hint = note.trim();
      return api.scanPlate({ image, mediaType: 'image/jpeg', language: activeLocale(), ...(hint ? { note: hint } : {}) });
    },
    onSuccess: ({ items }) => setRows(items.map(toRow)),
  });

  const parsed = (rows ?? []).map(parseRow);
  const items = parsed.flatMap((p) => (p.success ? [p.data] : []));
  const valid = rows !== null && rows.length > 0 && items.length === rows.length;
  const total = sumNutrients(items.map((i) => scaleNutrients(i.per100g, i.grams)));
  const weight = items.reduce((s, i) => s + i.grams, 0);

  const back = () => navigate(`/add?date=${date}&meal=${meal}`);
  const save = useMutation({
    mutationFn: () => api.logPlate(date, { meal, items }),
    onSuccess: async () => {
      await refreshDay(qc, date);
      void qc.invalidateQueries({ queryKey: ['search', ''] });
      void qc.invalidateQueries({ queryKey: ['my-items'] });
      navigate(date === localDate() ? '/' : `/?date=${date}`);
    },
  });

  const setRow = (key: number, patch: Partial<Row>) => setRows((rs) => rs && rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const nudge = (r: Row, by: number) => {
    const g = num(r.grams);
    setRow(r.key, { grams: text(Math.max(5, Math.round(((Number.isFinite(g) ? g : 0) + by) / 5) * 5)) });
  };
  const pick = (file: File) => {
    setPreview(URL.createObjectURL(file));
    setRows(null);
    scan.mutate(file);
  };

  return (
    <>
      <Header
        title={tr('Фото страви')}
        left={<button className="ot-btn ot-btn--ghost ot-btn--icon" aria-label={tr('Назад')} onClick={back}><ArrowLeft className="ot-icon" /></button>}
      />
      <form className="ot-content ot-content--narrow" onSubmit={(e) => { e.preventDefault(); if (valid) save.mutate(); }}>
        <input
          ref={photoInput}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) pick(file);
          }}
        />
        {!preview ? (
          <div className="ot-card">
            <p className="ot-text">{tr('Сфотографуйте тарілку або стіл зверху. ШІ назве страви й прикине вагу, а ви виправите, якщо треба.')}</p>
            <label className="ot-field">
              <span className="ot-label">{tr('Підказка (необовʼязково)')}</span>
              <input className="ot-input" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder={tr('Наприклад, борщ зі сметаною')} />
            </label>
            <button type="button" className="ot-btn ot-btn--block" onClick={() => photoInput.current?.click()}>
              <Camera className="ot-icon" />
              {tr('Зробити фото')}
            </button>
          </div>
        ) : (
          <div className="ot-card">
            <img src={preview} alt={tr('Фото страви')} className={rows ? 'fl-plate-photo fl-plate-photo--small' : 'fl-plate-photo'} />
            {scan.isPending && <p className="ot-text fl-pulse">{tr('Розпізнаю страву…')}</p>}
            {scan.isError && <p className="ot-chip ot-chip--bad self-start">{scanErrorText(scan.error)}</p>}
            {rows && <p className="ot-hint">{tr('Це оцінка ШІ. Перевірте назви та вагу перед збереженням.')}</p>}
            <button type="button" className="ot-btn ot-btn--soft ot-btn--sm self-start" disabled={scan.isPending} onClick={() => photoInput.current?.click()}>
              <RotateCcw className="ot-icon" />
              {tr('Перезняти')}
            </button>
          </div>
        )}

        {rows && (
          <>
            <section className="flex flex-col gap-2">
              <h2 className="ot-h3 px-1">{tr('На тарілці')}</h2>
              {rows.map((r, i) => {
                const p = parsed[i];
                const ok = p?.success === true;
                const g = num(r.grams);
                const goodGrams = Number.isFinite(g) && g > 0;
                return (
                  <div key={r.key} className="ot-card fl-plate-item">
                    <div className="flex items-center gap-2">
                      <input
                        className="ot-input flex-1"
                        aria-label={tr('Назва')}
                        placeholder={tr('Назва')}
                        value={r.name}
                        onChange={(e) => setRow(r.key, { name: e.target.value })}
                      />
                      <button type="button" className="ot-btn ot-btn--ghost ot-btn--icon" aria-label={r.name ? tr('Видалити {name}', { name: r.name }) : tr('Видалити')} onClick={() => setRows(rows.filter((x) => x.key !== r.key))}>
                        <Trash2 className="ot-icon" />
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      <button type="button" className="ot-btn ot-btn--soft ot-btn--icon" aria-label={tr('Менше')} onClick={() => nudge(r, -10)}><Minus className="ot-icon" /></button>
                      <input className="ot-input ot-num text-center" style={{ width: 96 }} inputMode="decimal" aria-label={tr('Грами')} value={r.grams} onChange={(e) => setRow(r.key, { grams: e.target.value })} />
                      <span className="ot-caption">{tr('г')}</span>
                      <button type="button" className="ot-btn ot-btn--soft ot-btn--icon" aria-label={tr('Більше')} onClick={() => nudge(r, 10)}><Plus className="ot-icon" /></button>
                      <span className="ot-row__value ot-num ml-auto">{ok && goodGrams ? kcalText((p.data.per100g.kcal * p.data.grams) / 100) : '—'}</span>
                    </div>
                    <button type="button" className="fl-plate-toggle ot-caption ot-num" aria-expanded={r.open} onClick={() => setRow(r.key, { open: !r.open })}>
                      <span>
                        {tr('На 100 г')}: {ok ? <>{kcalText(p.data.per100g.kcal)} · <MacroLine n={p.data.per100g} /></> : tr('заповніть значення')}
                      </span>
                      {r.open ? <ChevronUp className="ot-icon" /> : <ChevronDown className="ot-icon" />}
                    </button>
                    {r.open && (
                      <div className="grid grid-cols-4 gap-2">
                        {(
                          [
                            ['kcal', tr('Ккал')],
                            ['protein', tr('Б')],
                            ['fat', tr('Ж')],
                            ['carbs', tr('В')],
                          ] as const
                        ).map(([k, label]) => (
                          <label key={k} className="ot-field">
                            <span className="ot-label">{label}</span>
                            <input className="ot-input ot-num" inputMode="decimal" value={r[k]} onChange={(e) => setRow(r.key, { [k]: e.target.value })} />
                          </label>
                        ))}
                      </div>
                    )}
                    {!ok && r.name.trim() !== '' && <p className="ot-chip ot-chip--warn self-start">{tr('Перевірте вагу і значення на 100 г')}</p>}
                  </div>
                );
              })}
              {rows.length < PLATE_ITEMS_MAX && (
                <button type="button" className="ot-row ot-row--empty text-left" onClick={() => setRows([...rows, emptyRow()])}>
                  <span className="ot-row__body ot-row__sub">{tr('Додати ще продукт')}</span>
                  <span className="ot-row__value"><Plus className="ot-icon" /></span>
                </button>
              )}
            </section>
            <div className="ot-segment self-start flex-wrap">
              {MEALS.map((m) => (
                <button key={m} type="button" aria-pressed={meal === m} onClick={() => setMeal(m)}>{mealLabel(m)}</button>
              ))}
            </div>
            <div className="ot-card ot-card--accent">
              <span className="ot-label">{tr('Усього')} · {gramsText(weight)} {tr('г')}</span>
              <span className="ot-h2 ot-num">{kcalText(total.kcal)}</span>
              <span className="ot-label ot-num"><MacroLine n={total} /></span>
            </div>
            <ErrorNote error={save.error} />
            <button className="ot-btn ot-btn--block" type="submit" disabled={!valid || save.isPending}>
              {save.isPending ? tr('Додаю…') : tr('Додати в «{meal}»', { meal: mealLabel(meal) })}
            </button>
            <p className="ot-hint px-1">{tr('Страви збережуться у «Мої продукти», щоб наступного разу додати їх швидше.')}</p>
          </>
        )}
      </form>
    </>
  );
}
