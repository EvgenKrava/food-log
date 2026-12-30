import { useState } from 'react';
import { tr } from './i18n';
import { usePush, type PushState } from './push';

const DISMISSED_KEY = 'foodlog.pushOfferDismissed';

/** Why reminders can't be switched on here, or null when they can. */
const obstacle = (state: PushState | undefined) =>
  state === 'needs_install'
    ? tr('На iPhone сповіщення працюють лише з екрана «Початок»: натисніть «Поділитися», потім «На екран Початок», і відкрийте FoodLog звідти.')
    : state === 'blocked'
      ? tr('Сповіщення для FoodLog заблоковані. Дозвольте їх у налаштуваннях браузера або телефона.')
      : state === 'unsupported'
        ? tr('Цей браузер не підтримує сповіщення.')
        : null;

const Failed = () => <p className="ot-chip ot-chip--bad self-start">{tr('Не вдалося. Спробуйте ще раз.')}</p>;

/** Profile: the switch for this device. */
export function RemindersCard() {
  const { state, busy, failed, toggle } = usePush();
  const why = obstacle(state);
  return (
    <section className="ot-card">
      <label className="flex items-center justify-between gap-3">
        <span className="flex flex-col">
          <span className="ot-h3">{tr('Нагадування')}</span>
          <span className="ot-hint">{tr('О 9:00, 14:00 і 19:00 нагадаємо записати їжу, якщо її ще немає, а якщо вага не записана 3 дні чи тиждень, то й про неї. Лише на цьому пристрої.')}</span>
        </span>
        <input
          type="checkbox"
          role="switch"
          className="ot-switch"
          checked={state === 'on'}
          disabled={!state || busy || why !== null}
          onChange={(e) => toggle(e.target.checked)}
        />
      </label>
      {why && <p className="ot-text">{why}</p>}
      {failed && <Failed />}
    </section>
  );
}

/** Today: offered until answered once; the switch itself stays in the profile. */
export function RemindersOffer() {
  const { state, busy, failed, toggle } = usePush();
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(DISMISSED_KEY) === '1');
  if (dismissed || (state !== 'off' && state !== 'needs_install')) return null;
  const dismiss = () => {
    localStorage.setItem(DISMISSED_KEY, '1');
    setDismissed(true);
  };
  return (
    <section className="ot-card">
      <p className="ot-h3">{tr('Нагадувати записати їжу?')}</p>
      <p className="ot-text">{obstacle(state) ?? tr('Сповіщення о 9:00, 14:00 і 19:00.')}</p>
      {failed && <Failed />}
      <div className="flex gap-2">
        {state === 'off' && (
          <button className="ot-btn ot-btn--sm" disabled={busy} onClick={() => toggle(true)}>{tr('Увімкнути')}</button>
        )}
        <button className="ot-btn ot-btn--sm ot-btn--ghost" onClick={dismiss}>{state === 'off' ? tr('Ні, дякую') : tr('Зрозуміло')}</button>
      </div>
    </section>
  );
}
