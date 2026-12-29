import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronLeft, Copy, Minus, Plus } from 'lucide-react';
import { MOVE_GOAL_MAX, MOVE_GOAL_MIN, type BurnedDay } from '@foodlog/contracts';
import { activeLocale, intlTag, tr } from '../i18n';
import { api } from '../api';
import { BurnedCard } from '../BurnedCard';
import { ErrorNote, Header, Skeleton } from '../components';
import { kcal, localDate, shiftDate } from '../format';
import { BurnRing } from '../MacroRings';
import { navigate } from '../router';

const GOAL_STEP = 10;

// The server keeps only a hash of the address. This device remembers it, because iOS may reload the
// app while the person is away in Shortcuts, halfway through the steps.
const addressKey = (email: string) => `foodlog.burnedAddress.${email}`;
function loadAddress(email: string): string | null {
  try {
    return localStorage.getItem(addressKey(email));
  } catch {
    return null;
  }
}
function storeAddress(email: string, address: string | null) {
  try {
    if (address === null) localStorage.removeItem(addressKey(email));
    else localStorage.setItem(addressKey(email), address);
  } catch {
    /* storage blocked: the address lasts until the page closes */
  }
}

/** Burned calories: the week in rings, the goal, and connecting the iPhone. */
export function ActivityPage({ email }: { email: string }) {
  const qc = useQueryClient();
  const today = localDate();
  const from = shiftDate(today, -6);
  const [address, setAddress] = useState<string | null>(() => loadAddress(email));
  const remember = (next: string | null) => {
    storeAddress(email, next);
    setAddress(next);
  };
  const activity = useQuery({
    queryKey: ['activity', from, today],
    queryFn: () => api.activity(from, today),
    // The person is building the shortcut right now: show its first number as soon as it lands.
    refetchInterval: (q) => (q.state.data?.connected && q.state.data.days.length === 0 ? 4000 : false),
  });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['activity'] });
    void qc.invalidateQueries({ queryKey: ['day'] });
  };
  const connect = useMutation({
    mutationFn: () => api.connectActivity(Intl.DateTimeFormat().resolvedOptions().timeZone),
    onSuccess: ({ token }) => {
      remember(`${window.location.origin}/api/burned/${token}`);
      refresh();
    },
  });
  const disconnect = useMutation({
    mutationFn: api.disconnectActivity,
    onSuccess: () => {
      remember(null);
      refresh();
    },
  });

  const data = activity.data;
  const current = data?.days.find((d) => d.date === today);
  return (
    <>
      <Header
        title={tr('Спалені калорії')}
        left={<button className="ot-round" aria-label={tr('Назад')} onClick={() => navigate('/')}><ChevronLeft className="ot-icon" /></button>}
      />
      <div className="ot-content ot-content--narrow">
        <ErrorNote error={activity.error ?? connect.error ?? disconnect.error} />
        {!data ? <Skeleton h={220} /> : (
          <>
            {data.connected && (
              <>
                <BurnedCard today burned={{ kcal: current?.kcal ?? null, goalKcal: data.goalKcal, updatedAt: current?.updatedAt ?? null }} />
                <Week from={from} days={data.days} goalKcal={data.goalKcal} />
                {data.days.length === 0 && <Setup address={address} waiting />}
                <GoalCard key={data.goalKcal} goalKcal={data.goalKcal} onSaved={refresh} />
                {data.days.length > 0 && <Setup address={address} waiting={false} />}
              </>
            )}
            {!data.connected && (
              <section className="ot-card">
                <h2 className="ot-h3">{tr('Підключити iPhone')}</h2>
                <p className="ot-text">{tr('Сайт не може сам читати Apple Health, тому калорії надсилає безкоштовна команда на вашому iPhone. Налаштувати треба один раз, це кілька хвилин.')}</p>
                <button className="ot-btn ot-btn--block" disabled={connect.isPending} onClick={() => connect.mutate()}>{tr('Отримати адресу')}</button>
              </section>
            )}
            {data.connected && (
              <div className="flex flex-col gap-2">
                <button className="ot-btn ot-btn--outline" disabled={connect.isPending} onClick={() => confirm(tr('Стара адреса перестане працювати. Створити нову?')) && connect.mutate()}>
                  {tr('Нова адреса')}
                </button>
                <button className="ot-btn ot-btn--ghost ot-btn--danger" disabled={disconnect.isPending} onClick={() => confirm(tr('Відключити iPhone? Уже отримані дні залишаться.')) && disconnect.mutate()}>
                  {tr('Відключити iPhone')}
                </button>
              </div>
            )}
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

function Setup({ address, waiting }: { address: string | null; waiting: boolean }) {
  const [copied, setCopied] = useState(false);
  const copy = (text: string) => navigator.clipboard.writeText(text).then(() => setCopied(true), () => setCopied(false));
  return (
    <section className="ot-card fl-setup">
      {address && <>
      <h2 className="ot-h3">{tr('Ваша адреса')}</h2>
      <input className="ot-input" readOnly value={address} aria-label={tr('Ваша адреса')} onFocus={(e) => e.target.select()} />
      <button className="ot-btn ot-btn--block" onClick={() => void copy(address)}>
        {copied ? <Check className="ot-icon" /> : <Copy className="ot-icon" />}{copied ? tr('Скопійовано') : tr('Скопіювати')}
      </button>
      <p className="ot-hint">{tr('Не показуйте її нікому: за нею можна записувати калорії у ваш щоденник. Адресу видно лише на цьому пристрої.')}</p>
      </>}
      <h3 className="ot-h3">{tr('Крок 1. Команда')}</h3>
      <ol>
        <li>{tr('Відкрийте «Команди» (Shortcuts), натисніть «+» і назвіть команду FoodLog.')}</li>
        <li>{tr('Додайте дію пошуку даних Здоровʼя (Find Health Samples). Тип: активна енергія (Active Energy). Дата початку: сьогодні. Групувати: за днем. Одиниця: ккал.')}</li>
        <li>{tr('Додайте «Обчислити статистику» (Calculate Statistics) і виберіть суму (Sum).')}</li>
        <li>{tr('Додайте «Отримати вміст URL» (Get Contents of URL) і вставте вашу адресу. Метод: POST. Тіло запиту: JSON. Додайте текстове поле kcal, а значенням виберіть результат статистики.')}</li>
        <li>{tr('Запустіть команду й дозвольте доступ до Здоровʼя та до foodlog.onlytools.click. Кільце має заповнитися.')}</li>
      </ol>
      {waiting && <p className="ot-chip ot-chip--warn self-start">{tr('Чекаємо на перші дані з iPhone')}</p>}
      <h3 className="ot-h3">{tr('Крок 2. Автоматизація')}</h3>
      <ol>
        <li>{tr('У «Командах» відкрийте «Автоматизація», натисніть «+» і виберіть «Програма» (App).')}</li>
        <li>{tr('Позначте програми, які відкриваєте щодня, наприклад месенджер. Умова: «Відкрито» (Is Opened). Запуск: «Негайно» (Run Immediately).')}</li>
        <li>{tr('Виберіть команду FoodLog.')}</li>
      </ol>
      <p className="ot-hint">{tr('Запуск за часом ненадійний: поки iPhone заблоковано, дані Здоровʼя закриті.')}</p>
      <p className="ot-hint">{tr('Число більше, ніж у «Фітнесі»? Додайте в пошук фільтр «Джерело» (Source) і виберіть Apple Watch.')}</p>
    </section>
  );
}
