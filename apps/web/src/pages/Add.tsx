import { tr } from '../i18n';
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Camera, MessageCircle, PackagePlus, ScanBarcode, Search } from 'lucide-react';
import { ApiError, api } from '../api';
import { ErrorNote, Header, MacroLine, Skeleton } from '../components';
import { kcal, localDate } from '../format';
import { navigate, useLocation } from '../router';
import { GramsSheet, type Pickable } from './GramsSheet';
import { ItemIcon } from '../ItemPhoto';
import { readTarget, targetQuery } from '../add-target';

const Scanner = lazy(() => import('./Scanner').then((m) => ({ default: m.Scanner })));

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}

export function AddPage() {
  const { query } = useLocation();
  const target = readTarget(query, localDate());
  const { date, meal, replace } = target;
  const carried = targetQuery(target);
  const [text, setText] = useState(query.get('q') ?? '');
  const q = useDebounced(text.trim(), 300);
  const results = useQuery({ queryKey: ['search', q], queryFn: () => api.search(q), placeholderData: (prev) => prev });
  const [picked, setPicked] = useState<Pickable | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<unknown>(null);
  const onCode = useCallback(
    (code: string) => {
      setScanning(false);
      setScanError(null);
      api.barcode(code).then(setPicked, (e: unknown) => {
        if (e instanceof ApiError && e.status === 404) {
          navigate(`/products/new?${carried}&barcode=${code}`);
        } else if (e instanceof ApiError && e.code === 'VALIDATION') setScanError(new Error(tr('Штрихкод {code} не схожий на товарний. Спробуйте ще раз.', { code })));
        else setScanError(e);
      });
    },
    [carried],
  );
  const back = () => navigate(date === localDate() ? '/' : `/?date=${date}`);
  const plate = `/plate?date=${date}${meal ? `&meal=${meal}` : ''}`;
  const newProduct = `/products/new?${carried}${/^\d{8,14}$/.test(q) ? `&barcode=${q}` : `&name=${encodeURIComponent(q)}`}`;

  return (
    <>
      <Header title={replace ? tr('Замінити продукт') : tr('Додати їжу')} left={<button className="ot-btn ot-btn--ghost ot-btn--icon" aria-label={tr('Назад')} onClick={back}><ArrowLeft className="ot-icon" /></button>} />
      <div className="ot-content ot-content--narrow">
        <div className="flex gap-2">
          <label className="ot-search flex-1">
            <Search className="ot-icon" />
            <input className="ot-input" type="search" autoFocus placeholder={tr('Назва продукту або штрихкод')} value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          <button className="ot-btn ot-btn--soft ot-btn--icon" style={{ minHeight: 48, width: 48 }} aria-label={tr('Сканувати штрихкод')} onClick={() => setScanning(true)}>
            <ScanBarcode className="ot-icon" />
          </button>
        </div>
        {!replace && <>
        <a className="ot-row fl-plate-entry" href={plate} onClick={(e) => { e.preventDefault(); navigate(plate); }}>
          <span className="ot-row__icon"><Camera className="ot-icon" /></span>
          <span className="ot-row__body">
            <span className="ot-row__title">{tr('Сфотографувати страву')}</span>
            <span className="ot-row__sub">{tr('ШІ розпізнає страви та вагу')}</span>
          </span>
        </a>
        <a className="ot-row fl-plate-entry" href="/chat" onClick={(e) => { e.preventDefault(); navigate('/chat'); }}>
          <span className="ot-row__icon"><MessageCircle className="ot-icon" /></span>
          <span className="ot-row__body">
            <span className="ot-row__title">{tr('Написати помічнику')}</span>
            <span className="ot-row__sub">{tr('«200 г рису і філе», і він запише сам')}</span>
          </span>
        </a>
        </>}
        <ErrorNote error={results.error ?? scanError} />
        <section className="ot-group">
        {!q && <h2 className="ot-h3 px-1">{tr('Нещодавні')}</h2>}
        <div className="ot-list">
          {results.isLoading && <><Skeleton /><Skeleton /><Skeleton /></>}
          {results.data?.items.map((item) => (
            <button key={item.id} className="ot-row text-left" onClick={() => setPicked(item)}>
              <ItemIcon kind={item.type === 'dish' ? 'dish' : item.isOwn ? 'own' : 'product'} name={item.name} photoUrl={item.photoUrl} />
              <span className="ot-row__body">
                <span className="ot-row__title">{item.name}</span>
                <span className="ot-row__sub ot-num">
                  {item.brand ? `${item.brand} · ` : ''}<MacroLine n={item.per100g} />
                </span>
              </span>
              <span className="ot-row__value">{kcal(item.per100g.kcal)}<span className="ot-row__sub">{tr('/100г')}</span></span>
            </button>
          ))}
          {results.data && results.data.items.length === 0 && (
            <p className="ot-text fl-empty">{q ? tr('Нічого не знайдено.') : tr('Тут з’являться продукти, які ви нещодавно додавали.')}</p>
          )}
          <a className="ot-row ot-row--empty" href={newProduct} onClick={(e) => { e.preventDefault(); navigate(newProduct); }}>
            <span className="ot-row__icon"><PackagePlus className="ot-icon" /></span>
            <span className="ot-row__body">
              <span className="ot-row__title">{tr('Створити свій продукт')}</span>
              <span className="ot-row__sub">{tr('Введіть калорії та БЖУ з етикетки')}</span>
            </span>
          </a>
        </div>
        </section>
        <p className="ot-caption px-1">{tr('Дані про продукти: Open Food Facts (ODbL).')}</p>
      </div>
      {scanning && (
        <Suspense fallback={null}>
          <Scanner onCode={onCode} onClose={() => setScanning(false)} />
        </Suspense>
      )}
      {picked && <GramsSheet item={picked} target={target} onClose={() => setPicked(null)} onAdded={back} />}
    </>
  );
}
