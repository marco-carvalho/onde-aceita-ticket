import {
  hashKey,
  QueryClientProvider,
  skipToken,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
} from 'react';

import { formatCnpj, formatDistance, formatHitsForClipboard, telHref, walkUrl } from './format';
import { reverseAddress, searchAddress, type GeocodeHit } from './geocode';
import {
  BENEFITS,
  cleanTerms,
  DEFAULT_RADIUS,
  describeError,
  looksLikeRegex,
  MAX_PAGES,
  MAX_RADIUS,
  MAX_TARGETS,
  MAX_TERM_LENGTH,
  plannedRequests,
  runSearch,
  type Benefit,
  type MatchRange,
  type MerchantHit,
  type SearchOutcome,
  type SearchParams,
  type SearchProgress,
  type SweepMeta,
  type TargetResult,
} from './search';

const GEOCODE_DEBOUNCE_MS = 400;
const GEOCODE_MIN_CHARS = 3;

const BENEFIT_LABEL: Record<Benefit, string> = {
  RESTAURANTE: 'RESTAURANTE',
  ALIMENTACAO: 'ALIMENTAÇÃO',
};

function Highlight({ text, range }: { text: string; range: MatchRange | null }): ReactElement {
  if (!range) return <>{text}</>;
  const [start, end] = range;

  return (
    <>
      {text.slice(0, start)}
      <mark className="rounded bg-red-500/30 px-0.5 text-red-300">
        {text.slice(start, end)}
      </mark>
      {text.slice(end)}
    </>
  );
}

function HitRow({ hit }: { hit: MerchantHit }): ReactElement {
  const { merchant } = hit;
  const phone = telHref(merchant.contact);
  const cnpj = formatCnpj(merchant.cnpj);

  return (
    <li className="flex flex-col gap-1 border-t border-white/5 px-4 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
      <div className="min-w-0">
        <p className="font-medium text-stone-100">
          <Highlight text={merchant.fantasyName} range={hit.match} />
        </p>
        {merchant.address && <p className="text-sm text-stone-400">{merchant.address}</p>}
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-500">
          {merchant.benefits.length > 0 && <span>{merchant.benefits.join(', ')}</span>}
          {cnpj && <span className="font-mono">{cnpj}</span>}
          {phone && (
            <a
              href={phone}
              className="text-stone-400 underline decoration-dotted hover:text-red-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500"
            >
              ligar
            </a>
          )}
          <a
            href={walkUrl(merchant)}
            target="_blank"
            rel="noreferrer noopener"
            className="text-stone-400 underline decoration-dotted hover:text-red-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500"
          >
            a pé
          </a>
        </div>
      </div>
      <span className="shrink-0 self-start rounded-lg bg-stone-900/70 px-2 py-1 font-mono text-xs text-stone-300">
        {formatDistance(merchant.distanciaMetros)}
      </span>
    </li>
  );
}

function ResultCard({ result }: { result: TargetResult }): ReactElement {
  const accepts = result.hits.length > 0;

  return (
    <article className="overflow-hidden rounded-2xl border border-white/10 bg-white/5 backdrop-blur-sm">
      <header className="flex items-center justify-between gap-3 px-4 py-3">
        <h3 className="truncate font-semibold tracking-tight text-stone-100">{result.term}</h3>
        {accepts ? (
          <span className="shrink-0 rounded-lg bg-emerald-400/15 px-2 py-1 text-xs font-semibold text-emerald-300">
            ACEITA
            {result.hits.length > 1 && ` (${result.hits.length})`}
          </span>
        ) : (
          <span className="shrink-0 rounded-lg bg-white/5 px-2 py-1 text-xs font-medium text-stone-400">
            não consta
          </span>
        )}
      </header>

      {accepts ? (
        <ul>
          {result.hits.map((hit) => (
            <HitRow key={`${hit.merchant.cnpj}-${hit.merchant.address}`} hit={hit} />
          ))}
        </ul>
      ) : (
        <p className="border-t border-white/5 px-4 py-3 text-sm text-stone-500">
          Nenhum credenciado com esse nome no alcance consultado.
        </p>
      )}
    </article>
  );
}

function CopyHitsButton({ hits }: { hits: MerchantHit[] }): ReactElement {
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');

  async function copy(): Promise<void> {
    if (hits.length === 0 || !navigator.clipboard?.writeText) {
      setStatus('failed');
      return;
    }

    try {
      await navigator.clipboard.writeText(formatHitsForClipboard(hits));
      setStatus('copied');
    } catch {
      setStatus('failed');
    }
  }

  useEffect(() => {
    if (status === 'idle') return;
    const timer = window.setTimeout(() => setStatus('idle'), 1_500);
    return () => window.clearTimeout(timer);
  }, [status]);

  const label =
    status === 'copied' ? 'Copiado' : status === 'failed' ? 'Falhou ao copiar' : 'Copiar tabela';

  return (
    <button
      type="button"
      onClick={() => void copy()}
      disabled={hits.length === 0}
      aria-label={label}
      title={label}
      className={`grid size-7 shrink-0 place-items-center rounded-lg border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent ${
        status === 'copied'
          ? 'border-emerald-400/30 text-emerald-300'
          : status === 'failed'
            ? 'border-red-400/30 text-red-300'
            : 'border-white/10 text-stone-300 hover:bg-white/5'
      }`}
    >
      {status === 'copied' ? (
        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-3.5" fill="none">
          <path
            d="M5 13l4 4L19 7"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      ) : status === 'failed' ? (
        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-3.5" fill="none">
          <path
            d="M6 6l12 12M18 6L6 18"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      ) : (
        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-3.5" fill="none">
          <rect
            x="9"
            y="9"
            width="11"
            height="11"
            rx="2"
            stroke="currentColor"
            strokeWidth="2"
          />
          <path
            d="M5 15V5a2 2 0 0 1 2-2h10"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      )}
    </button>
  );
}

function MerchantList({ hits }: { hits: MerchantHit[] }): ReactElement {
  return (
    <article className="overflow-hidden rounded-2xl border border-white/10 bg-white/5 backdrop-blur-sm">
      <header className="flex items-center justify-between gap-3 px-4 py-3">
        <h3 className="font-semibold tracking-tight text-stone-100">Credenciados por perto</h3>
        <div className="flex shrink-0 items-center gap-2">
          <span className="rounded-lg bg-white/5 px-2 py-1 font-mono text-xs text-stone-300">
            {hits.length}
          </span>
          <CopyHitsButton hits={hits} />
        </div>
      </header>

      {hits.length === 0 ? (
        <p className="border-t border-white/5 px-4 py-3 text-sm text-stone-500">
          Nenhum credenciado nesse raio com os benefícios escolhidos.
        </p>
      ) : (
        <ul>
          {hits.map((hit) => (
            <HitRow
              key={`${hit.merchant.cnpj}-${hit.merchant.address}-${hit.merchant.distanciaMetros}`}
              hit={hit}
            />
          ))}
        </ul>
      )}
    </article>
  );
}

function SweepBanner({ meta, radius }: { meta: SweepMeta; radius: number }): ReactElement {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-sm backdrop-blur-sm">
      <p className="text-stone-300">
        <strong className="font-semibold text-stone-100">{meta.total}</strong> credenciados em
        memória, alcance real de{' '}
        <strong className="font-semibold text-stone-100">{formatDistance(meta.reach)}</strong>.
      </p>
      {meta.truncated && (
        <p className="mt-1.5 text-red-300">
          A varredura parou no limite de {MAX_PAGES} páginas, então pode haver credenciados entre{' '}
          {formatDistance(meta.reach)} e os {formatDistance(radius)} pedidos. Diminua o raio para
          cobrir tudo.
        </p>
      )}
    </div>
  );
}

function TargetsField({
  terms,
  onChange,
  disabled,
}: {
  terms: string[];
  onChange: (terms: string[]) => void;
  disabled: boolean;
}): ReactElement {
  const [draft, setDraft] = useState('');
  const full = terms.length >= MAX_TARGETS;

  function commit(raw: string): void {
    const term = raw.trim();
    if (!term) return;

    const exists = terms.some((current) => current.toUpperCase() === term.toUpperCase());
    if (!exists && terms.length < MAX_TARGETS) onChange([...terms, term]);
    setDraft('');
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      commit(draft);
      return;
    }
    if (event.key === 'Backspace' && draft === '' && terms.length > 0) {
      onChange(terms.slice(0, -1));
    }
  }

  return (
    <div>
      <label
        className="mb-1.5 block text-xs font-medium tracking-wide text-stone-400 uppercase"
        htmlFor="targets"
      >
        Estabelecimentos <span className="normal-case">(opcional)</span>
      </label>

      {terms.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-1.5">
          {terms.map((term) => (
            <li key={term.toUpperCase()}>
              <span className="inline-flex items-center gap-1 rounded-lg bg-red-500/20 py-1 pr-1 pl-2 text-xs font-medium text-red-300">
                {term}
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onChange(terms.filter((current) => current !== term))}
                  className="rounded px-1 text-red-300/70 hover:bg-red-500/30 hover:text-stone-50 disabled:opacity-40"
                  aria-label={`remover ${term}`}
                >
                  x
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}

      <input
        id="targets"
        className="w-full rounded-xl border border-white/10 bg-stone-900/60 px-3 py-2 text-sm text-stone-100 placeholder:text-stone-500 focus:border-red-500/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500"
        value={draft}
        maxLength={MAX_TERM_LENGTH}
        disabled={disabled || full}
        placeholder={full ? `limite de ${MAX_TARGETS} termos` : 'MOLINO'}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={onKeyDown}
        onBlur={() => commit(draft)}
        autoComplete="off"
        spellCheck={false}
      />
      <p className="mt-1.5 text-xs text-stone-500">
        Enter adiciona, até {MAX_TARGETS} termos. Vazio lista todos os credenciados do raio. Aceita
        expressão regular, por exemplo <code>MERCADO D[EO] CAFE</code>.
      </p>
    </div>
  );
}

interface FormState {
  lat: string;
  lon: string;
  radius: number;
  benefits: Benefit[];
}

type GeoState = 'idle' | 'locating' | 'located' | 'denied' | 'unsupported' | 'address';

const GEO_MESSAGE: Record<GeoState, string> = {
  idle: 'Busque um endereço ou use sua localização.',
  locating: 'Buscando sua localização...',
  located: 'Centro na sua localização atual.',
  address: 'Centro pelo endereço escolhido.',
  denied: 'Localização indisponível. Busque um endereço acima.',
  unsupported: 'Este navegador não expõe geolocalização. Busque um endereço acima.',
};

interface AddressFill {
  id: number;
  label: string;
}

type SuggestionStatus = 'idle' | 'loading' | 'empty' | 'error';

interface AddressFieldProps {
  disabled: boolean;
  initialQuery: string;
  onPick: (hit: GeocodeHit) => void;
  onEdit: () => void;
  onClear: () => void;
}

function AddressField({
  disabled,
  initialQuery,
  onPick,
  onEdit,
  onClear,
}: AddressFieldProps): ReactElement {
  const listId = useId();
  const [query, setQuery] = useState(initialQuery);
  const [hits, setHits] = useState<GeocodeHit[]>([]);
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<SuggestionStatus>('idle');
  const [active, setActive] = useState(-1);
  const abortRef = useRef<AbortController | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimerRef = useRef<number | undefined>(undefined);
  const skipSearchRef = useRef(initialQuery !== '');

  useEffect(() => () => window.clearTimeout(closeTimerRef.current), []);

  function commitLabel(label: string): void {
    skipSearchRef.current = true;
    setQuery(label);
    setHits([]);
    setOpen(false);
    setStatus('idle');
    setActive(-1);
  }

  function clear(): void {
    if (timerRef.current) clearTimeout(timerRef.current);
    abortRef.current?.abort();
    skipSearchRef.current = true;
    setQuery('');
    setHits([]);
    setOpen(false);
    setStatus('idle');
    setActive(-1);
    onClear();
  }

  useEffect(() => {
    if (skipSearchRef.current) {
      skipSearchRef.current = false;
      return;
    }

    if (timerRef.current) clearTimeout(timerRef.current);
    abortRef.current?.abort();

    const trimmed = query.trim();
    if (trimmed.length < GEOCODE_MIN_CHARS) {
      setHits([]);
      setOpen(false);
      setStatus('idle');
      setActive(-1);
      return;
    }

    setStatus('loading');
    const timer = setTimeout(() => {
      const controller = new AbortController();
      abortRef.current = controller;
      void searchAddress(trimmed, controller.signal)
        .then((results) => {
          setHits(results);
          setOpen(true);
          setActive(results.length > 0 ? 0 : -1);
          setStatus(results.length > 0 ? 'idle' : 'empty');
        })
        .catch((error: unknown) => {
          if (error instanceof DOMException && error.name === 'AbortError') return;
          setHits([]);
          setOpen(false);
          setActive(-1);
          setStatus('error');
        });
    }, GEOCODE_DEBOUNCE_MS);
    timerRef.current = timer;

    return () => {
      clearTimeout(timer);
      abortRef.current?.abort();
    };
  }, [query]);

  function pick(hit: GeocodeHit): void {
    commitLabel(hit.displayName);
    onPick(hit);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key === 'ArrowDown' && hits.length > 0) {
      event.preventDefault();
      setOpen(true);
      setActive((current) => (current + 1) % hits.length);
      return;
    }
    if (event.key === 'ArrowUp' && hits.length > 0) {
      event.preventDefault();
      setOpen(true);
      setActive((current) => (current <= 0 ? hits.length - 1 : current - 1));
      return;
    }
    if (event.key === 'Enter' && open && active >= 0 && hits[active]) {
      event.preventDefault();
      pick(hits[active]);
      return;
    }
    if (event.key === 'Escape') {
      setOpen(false);
      setActive(-1);
    }
  }

  return (
    <div className="relative mb-2">
      <div className="relative">
        <input
          id="address"
          className={`w-full rounded-xl border border-white/10 bg-stone-900/60 py-2 pl-3 text-sm text-stone-100 placeholder:text-stone-500 focus:border-red-500/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500 ${
            query ? 'pr-10' : 'pr-3'
          }`}
          value={query}
          disabled={disabled}
          placeholder="Rua, bairro, cidade..."
          aria-label="endereço"
          autoComplete="off"
          spellCheck={false}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          onChange={(event) => {
            onEdit();
            setQuery(event.target.value);
          }}
          onKeyDown={onKeyDown}
          onBlur={() => {
            closeTimerRef.current = window.setTimeout(() => setOpen(false), 120);
          }}
          onFocus={() => {
            window.clearTimeout(closeTimerRef.current);
            if (hits.length > 0) setOpen(true);
          }}
        />
        {query !== '' && (
          <button
            type="button"
            disabled={disabled}
            onMouseDown={(event) => event.preventDefault()}
            onClick={clear}
            aria-label="limpar endereço"
            className="absolute top-1/2 right-2 grid size-7 -translate-y-1/2 place-items-center rounded-lg text-stone-400 hover:bg-white/10 hover:text-stone-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500 disabled:opacity-40"
          >
            <span aria-hidden="true" className="text-base leading-none">
              ×
            </span>
          </button>
        )}
      </div>
      {open && hits.length > 0 && (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-10 mt-1 max-h-56 w-full overflow-auto rounded-xl border border-white/10 bg-stone-900 py-1 shadow-lg"
        >
          {hits.map((hit, index) => (
            <li key={`${hit.lat},${hit.lon},${hit.displayName}`} role="option" aria-selected={index === active}>
              <button
                id={`${listId}-${index}`}
                type="button"
                className={`block w-full px-3 py-2 text-left text-sm ${
                  index === active
                    ? 'bg-red-500/20 text-stone-50'
                    : 'text-stone-300 hover:bg-white/5'
                }`}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setActive(index)}
                onClick={() => pick(hit)}
              >
                {hit.displayName}
              </button>
            </li>
          ))}
        </ul>
      )}
      <AddressHint status={status} query={query} />
    </div>
  );
}

function AddressHint({ status, query }: { status: SuggestionStatus; query: string }): ReactElement {
  return (
    <p className="mt-1.5 text-xs text-stone-500">
      {status === 'loading' && 'Buscando endereços...'}
      {status === 'empty' && 'Nenhum endereço encontrado.'}
      {status === 'error' && 'Não foi possível buscar o endereço agora.'}
      {status === 'idle' &&
        query.trim().length < GEOCODE_MIN_CHARS &&
        'Digite pelo menos 3 caracteres e escolha uma sugestão.'}
    </p>
  );
}

interface Coordinates {
  lat: string;
  lon: string;
}

interface SearchPanelProps {
  form: FormState;
  terms: string[];
  loading: boolean;
  onFormChange: (patch: Partial<FormState>) => void;
  onTermsChange: (terms: string[]) => void;
  onSubmit: (coords?: Coordinates) => void;
  onCancel: () => void;
}

interface LocationCenter {
  geoState: GeoState;
  addressFill: AddressFill | null;
  retryLocation: () => void;
  pickAddress: (hit: GeocodeHit) => void;
  editAddress: () => void;
  clearAddress: () => void;
}

function useLocationCenter(
  onFormChange: (patch: Partial<FormState>) => void,
  onSubmit: (coords?: Coordinates) => void,
): LocationCenter {
  const [geoState, setGeoState] = useState<GeoState>(() =>
    'geolocation' in navigator ? 'locating' : 'unsupported',
  );
  const [addressFill, setAddressFill] = useState<AddressFill | null>(null);
  const locateSeq = useRef(0);
  const reverseAbort = useRef<AbortController | null>(null);
  const onSubmitRef = useRef(onSubmit);
  onSubmitRef.current = onSubmit;

  const locate = useCallback(
    (autoSubmit = false) => {
      const seq = ++locateSeq.current;
      reverseAbort.current?.abort();
      const controller = new AbortController();
      reverseAbort.current = controller;

      navigator.geolocation.getCurrentPosition(
        (position) => {
          if (seq !== locateSeq.current) return;

          const lat = position.coords.latitude.toFixed(5);
          const lon = position.coords.longitude.toFixed(5);
          onFormChange({ lat, lon });
          setGeoState('located');
          if (autoSubmit) onSubmitRef.current({ lat, lon });

          void reverseAddress(position.coords.latitude, position.coords.longitude, controller.signal)
            .then((label) => {
              if (!label) return;
              setAddressFill({ id: seq, label });
            })
            .catch(() => undefined);
        },
        () => {
          if (seq !== locateSeq.current) return;
          setGeoState('denied');
        },
        { timeout: 10_000, maximumAge: 60_000 },
      );
    },
    [onFormChange],
  );

  useEffect(() => {
    if ('geolocation' in navigator) locate(true);
    return () => {
      locateSeq.current += 1;
      reverseAbort.current?.abort();
    };
  }, [locate]);

  function retryLocation(): void {
    setGeoState('locating');
    locate();
  }

  function pickAddress(hit: GeocodeHit): void {
    locateSeq.current += 1;
    reverseAbort.current?.abort();
    onFormChange({
      lat: Number(hit.lat).toFixed(5),
      lon: Number(hit.lon).toFixed(5),
    });
    setGeoState('address');
  }

  function editAddress(): void {
    reverseAbort.current?.abort();
    if (geoState === 'located') setGeoState('address');
  }

  function clearAddress(): void {
    locateSeq.current += 1;
    reverseAbort.current?.abort();
    setAddressFill(null);
    onFormChange({ lat: '', lon: '' });
    setGeoState('geolocation' in navigator ? 'idle' : 'unsupported');
  }

  return { geoState, addressFill, retryLocation, pickAddress, editAddress, clearAddress };
}

function LocationControls({
  geoState,
  onRetry,
}: {
  geoState: GeoState;
  onRetry: () => void;
}): ReactElement {
  const usingLocation = geoState === 'located' || geoState === 'locating';

  return (
    <>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onRetry}
          disabled={geoState === 'locating' || geoState === 'unsupported'}
          aria-pressed={geoState === 'located'}
          className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent ${
            usingLocation
              ? 'border-red-500/60 bg-red-500/20 text-red-300'
              : 'border-white/10 text-stone-300 hover:bg-white/5'
          }`}
        >
          {geoState === 'locating'
            ? 'Localizando...'
            : geoState === 'located'
              ? 'Usando minha localização'
              : 'Usar minha localização'}
        </button>
      </div>
      <p
        className={`mt-1.5 text-xs ${
          geoState === 'denied' || geoState === 'unsupported'
            ? 'text-red-300'
            : 'text-stone-500'
        }`}
      >
        {GEO_MESSAGE[geoState]}
      </p>
    </>
  );
}

function BenefitPicker({
  selected,
  onChange,
}: {
  selected: Benefit[];
  onChange: (benefits: Benefit[]) => void;
}): ReactElement {
  return (
    <div className="flex flex-wrap gap-1.5">
      {BENEFITS.map((benefit) => {
        const active = selected.includes(benefit);
        return (
          <button
            key={benefit}
            type="button"
            aria-pressed={active}
            onClick={() =>
              onChange(
                active
                  ? selected.filter((current) => current !== benefit)
                  : [...selected, benefit],
              )
            }
            className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500 ${
              active
                ? 'border-red-500/60 bg-red-500/20 text-red-300'
                : 'border-white/10 text-stone-400 hover:bg-white/5'
            }`}
          >
            {BENEFIT_LABEL[benefit]}
          </button>
        );
      })}
    </div>
  );
}

function SubmitSection({ terms }: { terms: string[] }): ReactElement {
  const calls = plannedRequests(terms);
  const inMemory = terms.length === 0 || terms.some(looksLikeRegex);

  return (
    <div>
      <button
        type="submit"
        className="w-full rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-red-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-red-600"
      >
        {terms.length === 0 ? 'Listar credenciados por perto' : 'Consultar rede credenciada'}
      </button>
      <p className="mt-1.5 text-center text-xs text-stone-500">
        {calls === 1 ? 'no mínimo 1 consulta' : `no mínimo ${calls} consultas`}
        {inMemory ? ', filtradas em memória' : ', filtradas no servidor'}
        {', cada uma paginada até o fim do raio'}
      </p>
    </div>
  );
}

function SearchPanel({
  form,
  terms,
  loading,
  onFormChange,
  onTermsChange,
  onSubmit,
  onCancel,
}: SearchPanelProps): ReactElement {
  const { geoState, addressFill, retryLocation, pickAddress, editAddress, clearAddress } =
    useLocationCenter(onFormChange, onSubmit);

  return (
    <form
      className="flex flex-col gap-5 rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur-sm"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <fieldset disabled={loading} className="contents">
        <TargetsField terms={terms} onChange={onTermsChange} disabled={loading} />

        <div>
          <span className="mb-1.5 block text-xs font-medium tracking-wide text-stone-400 uppercase">
            Centro da busca
          </span>
          <AddressField
            key={addressFill?.id ?? 'empty'}
            disabled={loading}
            initialQuery={addressFill?.label ?? ''}
            onPick={pickAddress}
            onEdit={editAddress}
            onClear={clearAddress}
          />
          <LocationControls geoState={geoState} onRetry={retryLocation} />
        </div>

        <div>
          <label
            className="mb-1.5 block text-xs font-medium tracking-wide text-stone-400 uppercase"
            htmlFor="radius"
          >
            Raio: {(form.radius / 1000).toFixed(1).replace('.', ',')} km
          </label>
          <input
            id="radius"
            type="range"
            min={500}
            max={MAX_RADIUS}
            step={500}
            value={form.radius}
            onChange={(event) => onFormChange({ radius: Number(event.target.value) })}
            className="w-full accent-red-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500"
          />
        </div>

        <div>
          <span className="mb-1.5 block text-xs font-medium tracking-wide text-stone-400 uppercase">
            Benefícios
          </span>
          <BenefitPicker
            selected={form.benefits}
            onChange={(benefits) => onFormChange({ benefits })}
          />
        </div>
      </fieldset>

      {loading ? (
        <button
          type="button"
          onClick={onCancel}
          className="rounded-xl border border-white/15 px-4 py-2.5 text-sm font-semibold text-stone-200 hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500"
        >
          Cancelar consulta
        </button>
      ) : (
        <SubmitSection terms={terms} />
      )}
    </form>
  );
}

interface Search {
  params: SearchParams;
  terms: string[];
}

const INITIAL_FORM: FormState = {
  lat: '',
  lon: '',
  radius: DEFAULT_RADIUS,
  benefits: ['RESTAURANTE'],
};

function parseCoordinate(raw: string): number {
  const normalized = raw.trim().replace(',', '.');
  return normalized === '' ? Number.NaN : Number(normalized);
}

interface MerchantSearch {
  outcome: SearchOutcome | null;
  loading: boolean;
  error: string;
  progress: SearchProgress;
  submit: (coords?: Coordinates) => void;
  cancel: () => void;
}

function useMerchantSearch(form: FormState, terms: string[]): MerchantSearch {
  const [search, setSearch] = useState<Search | null>(null);
  const [formError, setFormError] = useState('');
  const [progress, setProgress] = useState<SearchProgress>({ done: 0, total: 0, page: 0 });

  const client = useQueryClient();
  const query = useQuery({
    queryKey: ['merchants', search],
    queryFn: search
      ? ({ signal }: { signal: AbortSignal }): Promise<SearchOutcome> =>
          runSearch({
            params: search.params,
            terms: search.terms,
            signal,
            onProgress: setProgress,
          })
      : skipToken,
  });

  function cancel(): void {
    void client.cancelQueries({ queryKey: ['merchants', search], exact: true });
  }

  function submit(coords?: Coordinates): void {
    const latitude = parseCoordinate(coords?.lat ?? form.lat);
    const longitude = parseCoordinate(coords?.lon ?? form.lon);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      setFormError('Escolha um endereço ou use sua localização.');
      return;
    }

    const next: Search = {
      params: { latitude, longitude, radius: form.radius, benefits: form.benefits },
      terms: cleanTerms(terms),
    };

    setFormError('');
    setProgress({ done: 0, total: plannedRequests(terms), page: 0 });

    if (hashKey(['merchants', next]) === hashKey(['merchants', search])) {
      void query.refetch();
      return;
    }
    setSearch(next);
  }

  return {
    outcome: query.data ?? null,
    loading: query.isFetching,
    error: formError || (query.isError ? describeError(query.error) : ''),
    progress,
    submit,
    cancel,
  };
}

function ProgressNotice({ progress }: { progress: SearchProgress }): ReactElement {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-stone-300 backdrop-blur-sm">
      {progress.total > 1
        ? `Consultando ${Math.min(progress.done + 1, progress.total)} de ${progress.total} termos`
        : 'Baixando credenciados ao redor do ponto'}
      {progress.page > 1 && `, página ${progress.page}`}...
      <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/10">
        <div
          className="h-full rounded-full bg-red-500 transition-all"
          style={{
            width: `${(progress.done / progress.total) * 100}%`,
          }}
        />
      </div>
    </div>
  );
}

function OutcomeView({ outcome, radius }: { outcome: SearchOutcome; radius: number }): ReactElement {
  const accepted = outcome.results.filter((item) => item.hits.length > 0).length;

  return (
    <>
      {outcome.sweep && <SweepBanner meta={outcome.sweep} radius={radius} />}

      {outcome.listing ? (
        <MerchantList hits={outcome.listing} />
      ) : (
        <>
          <p className="px-1 text-sm text-stone-400">
            {accepted} de {outcome.results.length}{' '}
            {outcome.results.length === 1 ? 'termo aceita' : 'termos aceitam'} o benefício.
          </p>
          {outcome.results.map((result) => (
            <ResultCard key={result.term.toUpperCase()} result={result} />
          ))}
        </>
      )}
    </>
  );
}

function HowToUse(): ReactElement {
  return (
    <section className="rounded-2xl border border-white/10 bg-white/5 px-5 py-6 text-sm text-stone-400 backdrop-blur-sm">
      <h2 className="mb-2 font-semibold text-stone-200">Como usar</h2>
      <ul className="flex list-disc flex-col gap-1.5 pl-4">
        <li>
          Informar nome é opcional. Sem nenhum termo, a varredura lista todos os
          credenciados ao redor do ponto, do mais perto ao mais longe.
        </li>
        <li>
          Cada nome vira uma consulta filtrada no servidor da Ticket, que cobre o raio
          inteiro. É a forma confiável de dizer se um lugar aceita ou não.
        </li>
        <li>
          Todo termo pode ser expressão regular. Com metacaractere, como{' '}
          <code>MERCADO D[EO] CAFE</code>, o filtro roda em memória sobre a varredura. A API
          entrega no máximo 1000 credenciados por página, então percorremos as páginas até
          acabar, o que em região densa custa várias chamadas seguidas.
        </li>
        <li>
          A comparação ignora acento e maiúscula. Termo sem metacaractere ancora no início
          da palavra: ILLA não casa dentro de VILLA, mas TAPIOQUEIRA ainda casa em
          TAPIOQUEIRAS.
        </li>
      </ul>
    </section>
  );
}

function SearchPage(): ReactElement {
  const [form, setForm] = useState<FormState>(INITIAL_FORM);
  const [terms, setTerms] = useState<string[]>([]);
  const { outcome, loading, error, progress, submit, cancel } = useMerchantSearch(form, terms);

  const patchForm = useCallback((patch: Partial<FormState>): void => {
    setForm((current) => ({ ...current, ...patch }));
  }, []);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:py-12">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 bg-radial-[at_12%_0%] from-red-500/20 to-transparent to-60%"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 bg-radial-[at_95%_0%] from-red-800/25 to-transparent to-45%"
      />

      <header className="mb-8 flex items-start gap-3">
        <span
          aria-hidden="true"
          className="mt-0.5 grid size-10 shrink-0 place-items-center rounded-xl bg-red-500 font-bold text-white"
        >
          T
        </span>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-stone-50 sm:text-3xl">
            Onde aceita Ticket
          </h1>
          <p className="text-sm text-stone-400">
            Consulta a rede credenciada da Edenred e diz quem aceita o benefício.
          </p>
        </div>
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-[22rem_1fr]">
        <div className="lg:sticky lg:top-8">
          <SearchPanel
            form={form}
            terms={terms}
            loading={loading}
            onFormChange={patchForm}
            onTermsChange={setTerms}
            onSubmit={submit}
            onCancel={cancel}
          />
        </div>

        <main className="flex flex-col gap-4">
          {error && (
            <p
              className="rounded-2xl border border-red-400/25 bg-red-400/10 px-4 py-3 text-sm text-red-200 backdrop-blur-sm"
              role="alert"
            >
              {error}
            </p>
          )}

          {loading && <ProgressNotice progress={progress} />}

          {outcome && !loading && <OutcomeView outcome={outcome} radius={form.radius} />}

          {!outcome && !loading && !error && <HowToUse />}
        </main>
      </div>

      <footer className="mt-10 text-xs text-stone-600">
        Dados da rede credenciada Ticket (Edenred), consultados direto do navegador. Projeto sem
        vínculo com a Edenred.
      </footer>
    </div>
  );
}

interface AppProps {
  client: QueryClient;
}

export default function App({ client }: AppProps): ReactElement {
  return (
    <QueryClientProvider client={client}>
      <SearchPage />
    </QueryClientProvider>
  );
}
