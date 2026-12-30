import '@onlytools/ai-chat/ai-chat.css';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AiAnswer, AiStopButton, useAiRun, useStickToBottom } from '@onlytools/ai-chat/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowUp, Pencil, Scale, Trash2, Utensils } from 'lucide-react';
import { ASSISTANT_TEXT_MAX, type AssistantAction, type AssistantMessagesResponse, type AssistantRun } from '@foodlog/contracts';
import { activeLocale, tr } from '../i18n';
import { ApiError, api } from '../api';
import { ErrorNote, Header, Skeleton, kcalText } from '../components';
import { dateTitle, grams, localDate, mealLabel } from '../format';
import { navigate } from '../router';

const CHAT = ['chat'];

function clockTime(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
}

function chatError(e: unknown): unknown {
  if (!(e instanceof ApiError)) return e;
  if (e.code === 'QUOTA_EXCEEDED') return new Error(tr('На сьогодні ліміт повідомлень вичерпано.'));
  if (e.code === 'CONFLICT') return new Error(tr('Зачекайте, я ще відповідаю на попереднє повідомлення.'));
  if (e.status >= 500) return new Error(tr('Помічник зараз не відповідає. Спробуйте ще раз.'));
  return e;
}

export function TypingDots() {
  return (
    <div className="fl-msg fl-typing" role="status" aria-label={tr('Помічник друкує')}><i /><i /><i /></div>
  );
}

/** Whatever the assistant may have written: the diary, weight and everything counted from them. */
const TOUCHED = ['day', 'stats', 'streak', 'weights', 'profile', 'search'];

async function loadRun(): Promise<AssistantRun | null> {
  return (await api.assistantRun()).run;
}

export function AssistantPage() {
  const qc = useQueryClient();
  const chat = useQuery({ queryKey: CHAT, queryFn: api.chat });
  const [text, setText] = useState('');
  const end = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);

  const refreshDiary = () => {
    for (const key of TOUCHED) void qc.invalidateQueries({ queryKey: [key] });
  };
  const ai = useAiRun<AssistantAction>({
    channel: 'chat',
    load: loadRun,
    stop: api.stopAssistant,
    retry: async () => (await api.retryAssistant()).run as AssistantRun,
    onFinished: () => {
      refreshDiary();
      return qc.refetchQueries({ queryKey: CHAT });
    },
  });
  const done = ai.run?.items.length ?? 0;
  useEffect(() => {
    if (done > 0) for (const key of TOUCHED) void qc.invalidateQueries({ queryKey: [key] });
  }, [done, qc]);

  // The same question sent again after a lost connection keeps its id, so it is asked once.
  const unsent = useRef<{ text: string; requestId: string } | null>(null);
  const send = useMutation({
    mutationFn: (message: string) => {
      if (unsent.current?.text !== message) unsent.current = { text: message, requestId: crypto.randomUUID() };
      const { requestId } = unsent.current;
      return api.askAssistant({ text: message, date: localDate(), time: clockTime(), language: activeLocale(), requestId });
    },
    onSuccess: async (res) => {
      unsent.current = null;
      // An older request still on its way must not bring back the chat without this question.
      await qc.cancelQueries({ queryKey: CHAT });
      qc.setQueryData<AssistantMessagesResponse>(CHAT, (old) => ({ messages: [...(old?.messages ?? []), ...res.messages] }));
      ai.track(res.run);
    },
    onError: (_e, message) => {
      setText((now) => now || message);
      void qc.invalidateQueries({ queryKey: CHAT });
    },
  });
  const clear = useMutation({
    mutationFn: api.clearChat,
    onSuccess: () => qc.setQueryData<AssistantMessagesResponse>(CHAT, { messages: [] }),
  });

  const busy = send.isPending || ai.busy;
  const toBottom = useStickToBottom(end, chat.data?.messages.length, send.isPending, ai.text, ai.run);

  const submit = (message: string) => {
    const ready = message.trim();
    if (!ready || busy) return;
    setText('');
    toBottom();
    send.mutate(ready);
  };

  const messages = chat.data?.messages ?? [];
  const count = messages.length;
  useLayoutEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
  }, [text]);

  const examples = [
    tr('Щойно з’їдено 200 г вареного рису і 200 г філе'),
    tr('Що з’їсти, щоб добрати білок?'),
    tr('Як пройшов мій тиждень?'),
  ];

  return (
    <>
      <Header
        title={tr('Помічник')}
        left={<button className="ot-btn ot-btn--ghost ot-btn--icon" aria-label={tr('Назад')} onClick={() => navigate('/')}><ArrowLeft className="ot-icon" /></button>}
        right={count > 0 && (
          <button
            className="ot-btn ot-btn--ghost ot-btn--icon"
            aria-label={tr('Очистити чат')}
            disabled={clear.isPending || busy}
            onClick={() => window.confirm(tr('Очистити чат? Записи в щоденнику залишаться.')) && clear.mutate()}
          >
            <Trash2 className="ot-icon" />
          </button>
        )}
      />
      <div className="ot-content ot-content--narrow fl-chat">
        {chat.isLoading && <Skeleton h={80} />}
        <ErrorNote error={chat.error ?? clear.error} />
        {chat.data && count === 0 && !busy && (
          <div className="fl-chat__hello">
            <p className="fl-msg">{tr('Напишіть, що з’їли, і я запишу. Або спитайте поради.')}</p>
            {examples.map((e) => (
              <button key={e} className="fl-chat__example" onClick={() => submit(e)}>{e}</button>
            ))}
            <p className="ot-hint">{tr('Я бачу ваш щоденник, цілі та вагу. Оцінки калорій приблизні, і це не медична порада.')}</p>
          </div>
        )}
        <div className="fl-chat__log" role="log">
          {messages.map((m) => (
            <div key={m.id} className={m.role === 'user' ? 'fl-turn fl-turn--me' : 'fl-turn'}>
              <p className={m.role === 'user' ? 'fl-msg fl-msg--me' : 'fl-msg'}>{m.text}</p>
              {m.actions.length > 0 && <Actions items={m.actions} />}
            </div>
          ))}
          {send.isPending && (
            <>
              <div className="fl-turn fl-turn--me"><p className="fl-msg fl-msg--me">{send.variables}</p></div>
              <TypingDots />
            </>
          )}
          {!send.isPending && (
            <AiAnswer
              state={ai}
              locale={activeLocale()}
              steps={{
                log_food: tr('Записую в щоденник…'),
                search_food: tr('Шукаю продукт…'),
                read_diary: tr('Дивлюся ваші записи…'),
                change_entry: tr('Виправляю запис…'),
                remove_entry: tr('Видаляю запис…'),
                save_weight: tr('Записую вагу…'),
              }}
              renderItems={(items) => <Actions items={items} />}
            />
          )}
        </div>
        <ErrorNote error={send.error && chatError(send.error)} />
        <div ref={end} />
      </div>
      <form className="fl-composer" onSubmit={(e) => { e.preventDefault(); submit(text); }}>
        <textarea
          ref={field}
          className="ot-input"
          rows={1}
          maxLength={ASSISTANT_TEXT_MAX}
          aria-label={tr('Повідомлення')}
          placeholder={tr('Повідомлення')}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            submit(text);
          }}
        />
        {ai.busy
          ? <AiStopButton onStop={ai.stop} locale={activeLocale()} />
          : <button className="fl-send" aria-label={tr('Надіслати')} disabled={!text.trim() || busy}><ArrowUp className="ot-icon" /></button>}
      </form>
    </>
  );
}

const Actions = ({ items }: { items: AssistantAction[] }) => (
  <div className="ot-list fl-done">{items.map((a, i) => <ActionRow key={i} action={a} />)}</div>
);

/** One change the assistant made; tapping it opens that day (or the weight chart) to check or fix it. */
function ActionRow({ action: a }: { action: AssistantAction }) {
  const to = a.kind === 'weight_saved' ? '/stats' : a.date === localDate() ? '/' : `/?date=${a.date}`;
  const day = a.date === localDate() ? '' : ` · ${dateTitle(a.date)}`;
  const open = (e: React.MouseEvent) => {
    e.preventDefault();
    navigate(to);
  };
  if (a.kind === 'weight_saved') {
    return (
      <a className="ot-row" href={to} onClick={open}>
        <span className="ot-row__icon"><Scale className="ot-icon" /></span>
        <span className="ot-row__body"><span className="ot-row__title">{tr('Вага')}{day}</span></span>
        <span className="ot-row__value">{grams(a.kg)} {tr('кг')}</span>
      </a>
    );
  }
  const Icon = { food_added: Utensils, food_changed: Pencil, food_removed: Trash2 }[a.kind];
  const state = { food_added: '', food_changed: `${tr('Виправлено')} · `, food_removed: `${tr('Видалено')} · ` }[a.kind];
  return (
    <a className={a.kind === 'food_removed' ? 'ot-row is-removed' : 'ot-row'} href={to} onClick={open}>
      <span className="ot-row__icon"><Icon className="ot-icon" /></span>
      <span className="ot-row__body">
        <span className="ot-row__title">{a.name}</span>
        <span className="ot-row__sub ot-num">{state}{mealLabel(a.meal)}{day} · {grams(a.grams)} {tr('г')}</span>
      </span>
      <span className="ot-row__value">{kcalText((a.per100g.kcal * a.grams) / 100)}</span>
    </a>
  );
}
