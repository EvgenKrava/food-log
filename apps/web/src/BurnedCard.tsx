import { RefreshCw } from 'lucide-react';
import type { DayBurned } from '@foodlog/contracts';
import { activeLocale, intlTag, tr } from './i18n';
import { kcal } from './format';
import { BurnRing } from './MacroRings';
import { navigate } from './router';

/** Runs the person's own shortcut by name; only Apple phones and tablets have the Shortcuts app. */
const RUN_SHORTCUT = 'shortcuts://run-shortcut?name=FoodLog';
const hasShortcuts = () => /iPhone|iPad/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

const timeOf = (iso: string) =>
  new Date(iso).toLocaleTimeString(intlTag(activeLocale()), { hour: '2-digit', minute: '2-digit' });

/** Burned calories of the day as a Move ring; a tap opens the week and the goal. */
export function BurnedCard({ burned, today }: { burned: DayBurned; today: boolean }) {
  const { goalKcal, updatedAt } = burned;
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
          {updatedAt === null
            ? <span className="ot-hint">{tr('Ще немає даних за цей день')}</span>
            : today && <span className="ot-hint">{tr('Оновлено о {time}', { time: timeOf(updatedAt) })}</span>}
        </span>
      </a>
      {today && hasShortcuts() && (
        <a className="ot-round" href={RUN_SHORTCUT} aria-label={tr('Оновити з iPhone')}><RefreshCw className="ot-icon" /></a>
      )}
    </section>
  );
}
