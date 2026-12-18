export const MAX_RADIUS = 10_000;
export const DEFAULT_RADIUS = 500;
const MAX_PAGE_SIZE = 1000;
export const MAX_PAGES = 10;

export const BENEFITS = ['RESTAURANTE', 'ALIMENTACAO'] as const;

export const MAX_TARGETS = 25;
export const MAX_TERM_LENGTH = 120;
const DEFAULT_SLEEP_MS = 300;
const PAGE_SLEEP_MS = 900;

const MAX_REGEX_LENGTH = 200;

const REQUEST_TIMEOUT_MS = 25_000;

const API_URL = 'https://api.ticket.edenred.com/digital_accredited_network/v2/merchant-benefit';

const HEADERS = {
  accept: 'application/json, text/plain, */*',
  authorization: 'Bearer',
  'content-type': 'application/json',
  'x-mobile-agent': 'WEB',
};

export type Benefit = (typeof BENEFITS)[number];

export interface Merchant {
  cnpj: string;
  fantasyName: string;
  address: string;
  contact: string;
  latitude: number | null;
  longitude: number | null;
  distanciaMetros: number;
  benefits: string[];
}

export interface SearchParams {
  latitude: number;
  longitude: number;
  radius: number;
  benefits: Benefit[];
}

export type MatchRange = readonly [start: number, end: number];

export interface MerchantHit {
  merchant: Merchant;
  match: MatchRange | null;
}

export interface TargetResult {
  term: string;
  hits: MerchantHit[];
}

export interface SweepMeta {
  total: number;
  reach: number;
  truncated: boolean;
}

export interface SearchOutcome {
  results: TargetResult[];
  sweep: SweepMeta | null;
  listing: MerchantHit[] | null;
}

class ApiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

class PatternError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PatternError';
  }
}

class InvalidParamsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidParamsError';
  }
}

function stripAccents(text: string): string {
  return text.normalize('NFD').replace(/\p{Mn}/gu, '');
}

function norm(text: string): string {
  return stripAccents(text).toUpperCase();
}

function keepsLength(original: string, normalized: string): boolean {
  return original.length === normalized.length;
}

const METACHARACTERS = /[.*+?^${}()|[\]\\]/;

function escapeLiteral(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function looksLikeRegex(term: string): boolean {
  return METACHARACTERS.test(term);
}

function buildPattern(term: string): RegExp {
  const trimmed = term.trim();

  if (!looksLikeRegex(trimmed)) {
    if (trimmed.length > MAX_TERM_LENGTH) {
      throw new PatternError(`termo maior que ${MAX_TERM_LENGTH} caracteres`);
    }
    return new RegExp(`\\b${escapeLiteral(norm(trimmed))}`);
  }

  if (trimmed.length > MAX_REGEX_LENGTH) {
    throw new PatternError(`expressão maior que ${MAX_REGEX_LENGTH} caracteres`);
  }
  try {
    return new RegExp(stripAccents(trimmed), 'i');
  } catch {
    throw new PatternError(`expressão regular inválida em "${term}"`);
  }
}

function selectHits(merchants: readonly Merchant[], pattern: RegExp): MerchantHit[] {
  const hits: MerchantHit[] = [];
  for (const merchant of merchants) {
    const normalized = norm(merchant.fantasyName);
    const found = pattern.exec(normalized);
    if (!found) continue;
    const range =
      keepsLength(merchant.fantasyName, normalized) && found[0].length > 0
        ? ([found.index, found.index + found[0].length] as const)
        : null;
    hits.push({ merchant, match: range });
  }
  return hits.sort((a, b) => a.merchant.distanciaMetros - b.merchant.distanciaMetros);
}

const NAME_ALLOWED = /^[A-Z0-9 .,&'()/-]*$/;

function clampInt(value: number, min: number, max: number, field: string): number {
  if (!Number.isFinite(value)) throw new InvalidParamsError(`${field} deve ser um número`);
  return Math.min(max, Math.max(min, Math.round(value)));
}

function coordinate(value: number, limit: number, field: string): number {
  if (!Number.isFinite(value) || value < -limit || value > limit) {
    throw new InvalidParamsError(`${field} fora do intervalo válido`);
  }
  return value;
}

function pickBenefits(selected: readonly Benefit[]): Benefit[] {
  const allowed = selected.filter((benefit) => BENEFITS.includes(benefit));
  if (allowed.length === 0) throw new InvalidParamsError('escolha ao menos um benefício');
  return [...new Set(allowed)];
}

function sanitizeName(term: string): string {
  const name = norm(term).trim().slice(0, MAX_TERM_LENGTH);
  if (!NAME_ALLOWED.test(name)) {
    throw new InvalidParamsError('o termo tem caracteres que a API não aceita no filtro');
  }
  return name;
}

interface SearchPayload extends SearchParams {
  name: string;
  pageSize: number;
  page: number;
  recentlyRegisteredMerchant: false;
}

function buildPayload(params: SearchParams, name: string, page: number): SearchPayload {
  return {
    name,
    radius: clampInt(params.radius, 100, MAX_RADIUS, 'raio'),
    longitude: coordinate(params.longitude, 180, 'longitude'),
    latitude: coordinate(params.latitude, 90, 'latitude'),
    pageSize: MAX_PAGE_SIZE,
    page: clampInt(page, 1, MAX_PAGES, 'página'),
    benefits: pickBenefits(params.benefits),
    recentlyRegisteredMerchant: false,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function textField(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function numberField(value: unknown): number | null {
  return typeof value === 'number' ? value : null;
}

function textList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === 'string')
    : [];
}

function parseMerchant(item: unknown): Merchant | null {
  if (!isRecord(item) || typeof item.fantasyName !== 'string') return null;
  return {
    cnpj: textField(item.cnpj),
    fantasyName: item.fantasyName,
    address: textField(item.address),
    contact: textField(item.contact),
    latitude: numberField(item.latitude),
    longitude: numberField(item.longitude),
    distanciaMetros: numberField(item.distanciaMetros) ?? 0,
    benefits: textList(item.benefits),
  };
}

function parseMerchants(payload: unknown): Merchant[] {
  if (!isRecord(payload) || payload.success !== true) {
    throw new ApiError('A API da Ticket recusou a consulta.');
  }
  if (!Array.isArray(payload.value)) return [];

  return payload.value.flatMap((item) => parseMerchant(item) ?? []);
}

async function fetchMerchants(
  params: SearchParams,
  name: string,
  page: number,
  signal?: AbortSignal,
): Promise<Merchant[]> {
  const body = JSON.stringify(buildPayload(params, name, page));
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(API_URL, {
      method: 'POST',
      headers: HEADERS,
      body,
      referrerPolicy: 'no-referrer',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    if (error instanceof DOMException && error.name === 'TimeoutError') {
      throw new ApiError('A API da Ticket demorou demais para responder.');
    }
    throw new ApiError('Não foi possível falar com a API da Ticket. Verifique a conexão.');
  }

  if (!response.ok) {
    throw new ApiError(`A API da Ticket respondeu com erro (HTTP ${response.status}).`);
  }

  try {
    return parseMerchants(await response.json());
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError('A resposta da API veio em formato inesperado.');
  }
}

interface PagedMerchants {
  merchants: Merchant[];
  truncated: boolean;
}

function merchantKey(merchant: Merchant): string {
  return `${merchant.cnpj}|${merchant.address}|${merchant.distanciaMetros}`;
}

async function fetchAllPages(
  params: SearchParams,
  name: string,
  signal?: AbortSignal,
  onPage?: (page: number) => void,
): Promise<PagedMerchants> {
  const merchants: Merchant[] = [];
  const seen = new Set<string>();

  for (let page = 1; page <= MAX_PAGES; page += 1) {
    onPage?.(page);
    const batch = await fetchMerchants(params, name, page, signal);
    if (batch.length === 0) return { merchants, truncated: false };

    for (const merchant of batch) {
      const key = merchantKey(merchant);
      if (seen.has(key)) continue;
      seen.add(key);
      merchants.push(merchant);
    }
    if (page < MAX_PAGES) await sleep(PAGE_SLEEP_MS, signal);
  }
  return { merchants, truncated: true };
}

export interface SearchProgress {
  done: number;
  total: number;
  page: number;
}

export interface SearchRequest {
  params: SearchParams;
  terms: readonly string[];
  signal?: AbortSignal;
  onProgress?: (progress: SearchProgress) => void;
}

interface Compiled {
  term: string;
  pattern: RegExp;
  isRegex: boolean;
  hits: MerchantHit[];
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const abort = (): void => {
      reject(new DOMException('consulta cancelada', 'AbortError'));
    };
    if (signal?.aborted) {
      abort();
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    function onAbort(): void {
      clearTimeout(timer);
      abort();
    }
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export function cleanTerms(terms: readonly string[]): string[] {
  const unique = new Map<string, string>();
  for (const term of terms) {
    const trimmed = term.trim();
    if (trimmed) unique.set(trimmed.toUpperCase(), trimmed);
  }
  return [...unique.values()].slice(0, MAX_TARGETS);
}

function needsSweep(terms: readonly string[], regexCount: number): boolean {
  return terms.length === 0 || regexCount > 0;
}

export function plannedRequests(terms: readonly string[]): number {
  const clean = cleanTerms(terms);
  const regexCount = clean.filter(looksLikeRegex).length;
  return clean.length - regexCount + (needsSweep(clean, regexCount) ? 1 : 0);
}

function sweepMeta(page: PagedMerchants): SweepMeta {
  return {
    total: page.merchants.length,
    reach: page.merchants.reduce((max, merchant) => Math.max(max, merchant.distanciaMetros), 0),
    truncated: page.truncated,
  };
}

export async function runSearch(request: SearchRequest): Promise<SearchOutcome> {
  const terms = cleanTerms(request.terms);
  const compiled: Compiled[] = terms.map((term) => ({
    term,
    pattern: buildPattern(term),
    isRegex: looksLikeRegex(term),
    hits: [],
  }));

  const regexes = compiled.filter((item) => item.isRegex);
  const literals = compiled.filter((item) => !item.isRegex);
  const total = literals.length + (needsSweep(terms, regexes.length) ? 1 : 0);

  let sweep: SweepMeta | null = null;
  let listing: MerchantHit[] | null = null;
  let done = 0;

  const trackPage = (page: number): void => {
    request.onProgress?.({ done, total, page });
  };
  const finishStep = (): void => {
    request.onProgress?.({ done: ++done, total, page: 0 });
  };

  if (needsSweep(terms, regexes.length)) {
    const paged = await fetchAllPages(request.params, '', request.signal, trackPage);
    sweep = sweepMeta(paged);

    if (terms.length === 0) {
      listing = [...paged.merchants]
        .sort((a, b) => a.distanciaMetros - b.distanciaMetros)
        .map((merchant) => ({ merchant, match: null }));
    }
    for (const item of regexes) {
      item.hits = selectHits(paged.merchants, item.pattern);
    }

    finishStep();
    if (literals.length > 0) await sleep(DEFAULT_SLEEP_MS, request.signal);
  }

  for (const [index, item] of literals.entries()) {
    const paged = await fetchAllPages(
      request.params,
      sanitizeName(item.term),
      request.signal,
      trackPage,
    );
    item.hits = selectHits(paged.merchants, item.pattern);
    finishStep();
    if (index < literals.length - 1) await sleep(DEFAULT_SLEEP_MS, request.signal);
  }

  return {
    results: compiled.map((item) => ({ term: item.term, hits: item.hits })),
    sweep,
    listing,
  };
}

export function describeError(error: unknown): string {
  if (error instanceof ApiError || error instanceof PatternError) return error.message;
  if (error instanceof InvalidParamsError) return error.message;
  return 'Falha inesperada ao consultar a rede credenciada.';
}
