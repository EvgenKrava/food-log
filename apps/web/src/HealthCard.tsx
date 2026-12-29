import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { tr } from './i18n';
import { api } from './api';
import { ErrorNote } from './components';
import { localDate } from './format';
import { healthRedirectUri, startGoogleHealth, takeHealthState } from './health';
import { navigate, useLocation } from './router';

/** Burned calories page: connect Google Health, see that it works, or switch it off. Hidden until FoodLog has a Google key. */
export function HealthCard() {
  const qc = useQueryClient();
  const health = useQuery({ queryKey: ['health'], queryFn: api.health });
  const off = useMutation({
    mutationFn: api.disconnectHealth,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['health'] }),
  });
  const data = health.data;
  if (!data?.clientId) return null;
  const { clientId, state } = data;
  return (
    <section className="ot-card">
      <p className="ot-h3">Google Health</p>
      {state === 'connected' ? (
        <>
          <p className="ot-text">
            {tr(
              'Підключено. Калорії з кільця «Рухливість» приходять самі, щойно телефон передасть їх у Google Health.',
            )}
          </p>
          <p className="ot-hint">
            {tr(
              'Число, яке ви ввели вручну, має перевагу. Приберіть його, і повернеться число з Google.',
            )}
          </p>
          <button
            className="ot-btn ot-btn--sm ot-btn--ghost self-start"
            disabled={off.isPending}
            onClick={() => off.mutate()}
          >
            {tr('Відключити')}
          </button>
        </>
      ) : (
        <>
          <p className="ot-text">
            {state === 'expired'
              ? tr('Google просить підтвердити доступ ще раз.')
              : tr(
                  'Встановіть на телефон застосунок Google Health, дозвольте йому читати «Здоровʼя» (на Android — Health Connect), і спалені калорії зʼявлятимуться тут самі.',
                )}
          </p>
          <button className="ot-btn ot-btn--block" onClick={() => startGoogleHealth(clientId)}>
            {state === 'expired' ? tr('Підключити знову') : tr('Підключити Google Health')}
          </button>
        </>
      )}
      <ErrorNote error={off.error} />
    </section>
  );
}

/** /health: Google sends the browser back here with a code; it is traded for the link, then the week is read. */
export function HealthCallbackPage() {
  const qc = useQueryClient();
  const { query } = useLocation();
  const started = useRef(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const code = query.get('code');
    if (!code || !takeHealthState(query.get('state'))) {
      // The person pressed "Cancel" at Google, or the address was opened by hand.
      if (query.get('error') === 'access_denied') navigate('/activity', { replace: true });
      else setFailed(true);
      return;
    }
    api
      .connectHealth(code, healthRedirectUri())
      .then(() => api.syncHealth(localDate()).catch(() => undefined))
      .then(async () => {
        await qc.invalidateQueries();
        navigate('/activity', { replace: true });
      })
      .catch(() => setFailed(true));
  }, [qc, query]);
  return (
    <div className="ot-content ot-content--narrow">
      <section className="ot-card">
        {failed ? (
          <>
            <p className="ot-h3">{tr('Не вдалося підключити Google Health')}</p>
            <p className="ot-text">
              {tr('Спробуйте ще раз і на сторінці Google позначте доступ до активності.')}
            </p>
            <button className="ot-btn" onClick={() => navigate('/activity', { replace: true })}>
              {tr('Назад')}
            </button>
          </>
        ) : (
          <p className="ot-muted">{tr('Підключаємо Google Health…')}</p>
        )}
      </section>
    </div>
  );
}
