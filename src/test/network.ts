import { vi } from 'vitest';

const EDENRED_URL = 'https://api.ticket.edenred.com/digital_accredited_network/v2/merchant-benefit';
const NOMINATIM_SEARCH_URL = 'https://nominatim.openstreetmap.org/search';
const NOMINATIM_REVERSE_URL = 'https://nominatim.openstreetmap.org/reverse';

export interface EdenredPayload {
  name: string;
  radius: number;
  longitude: number;
  latitude: number;
  pageSize: number;
  page: number;
  benefits: string[];
  recentlyRegisteredMerchant: boolean;
}

export interface EdenredCall {
  payload: EdenredPayload;
  headers: Headers;
  referrerPolicy: ReferrerPolicy | undefined;
  signal: AbortSignal;
}

export interface NominatimCall {
  params: URLSearchParams;
  headers: Headers;
  signal: AbortSignal;
}

type Reply<Call> = (call: Call) => Response | Promise<Response>;

export interface NetworkRoutes {
  edenred: Reply<EdenredCall>;
  search: Reply<NominatimCall>;
  reverse: Reply<NominatimCall>;
}

export interface NetworkCalls {
  edenred: EdenredCall[];
  search: NominatimCall[];
  reverse: NominatimCall[];
}

export interface Deferred {
  promise: Promise<Response>;
  resolve: (response: Response) => void;
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

export function edenredPage(value: readonly unknown[]): Response {
  return json({
    value,
    success: true,
    message: 'Ok',
    code: 0,
    details: { message: 'Ok', code: 0 },
  });
}

export function edenredPages(batches: readonly (readonly unknown[])[]): Reply<EdenredCall> {
  return ({ payload }) => edenredPage(batches[payload.page - 1] ?? []);
}

export function networkFailure(): Promise<Response> {
  return Promise.reject(new TypeError('Failed to fetch'));
}

export function timeoutFailure(): Promise<Response> {
  return Promise.reject(new DOMException('signal timed out', 'TimeoutError'));
}

export function pending(): Promise<Response> {
  return new Promise<Response>(() => undefined);
}

export function deferred(): Deferred {
  let resolve: (response: Response) => void = () => undefined;
  const promise = new Promise<Response>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

const DEFAULT_ROUTES: NetworkRoutes = {
  edenred: () => edenredPage([]),
  search: () => json([]),
  reverse: () => json({ error: 'Unable to geocode' }),
};

function abortable(reply: () => Response | Promise<Response>, signal: AbortSignal): Promise<Response> {
  if (signal.aborted) return Promise.reject(signal.reason);
  return new Promise<Response>((resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    Promise.resolve().then(reply).then(resolve, reject);
  });
}

function nominatimCall(url: URL, init: RequestInit, signal: AbortSignal): NominatimCall {
  return { params: url.searchParams, headers: new Headers(init.headers), signal };
}

export function stubNetwork(overrides: Partial<NetworkRoutes> = {}): NetworkCalls {
  const routes: NetworkRoutes = { ...DEFAULT_ROUTES, ...overrides };
  const calls: NetworkCalls = { edenred: [], search: [], reverse: [] };

  const fetchStub = vi.fn(
    (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
      const url = new URL(input instanceof Request ? input.url : input);
      const signal = init.signal ?? new AbortController().signal;
      const endpoint = `${url.origin}${url.pathname}`;

      if (endpoint === EDENRED_URL && init.method === 'POST') {
        const call: EdenredCall = {
          payload: JSON.parse(String(init.body)) as EdenredPayload,
          headers: new Headers(init.headers),
          referrerPolicy: init.referrerPolicy,
          signal,
        };
        calls.edenred.push(call);
        return abortable(() => routes.edenred(call), signal);
      }
      if (endpoint === NOMINATIM_SEARCH_URL) {
        const call = nominatimCall(url, init, signal);
        calls.search.push(call);
        return abortable(() => routes.search(call), signal);
      }
      if (endpoint === NOMINATIM_REVERSE_URL) {
        const call = nominatimCall(url, init, signal);
        calls.reverse.push(call);
        return abortable(() => routes.reverse(call), signal);
      }
      return Promise.reject(new TypeError(`unexpected request to ${url.href}`));
    },
  );

  vi.stubGlobal('fetch', fetchStub);
  return calls;
}
