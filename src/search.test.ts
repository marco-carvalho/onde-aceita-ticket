import { afterEach, describe, expect, it, vi } from 'vitest';

import { describeError, runSearch, type SearchParams, type SearchProgress } from './search';
import { BIERSTRASSE, HERE, HIRO, KEBAB } from './test/fixtures';
import { edenredPage, edenredPages, json, stubNetwork, timeoutFailure } from './test/network';

const PARAMS: SearchParams = {
  latitude: HERE.latitude,
  longitude: HERE.longitude,
  radius: 500,
  benefits: ['RESTAURANTE'],
};

function failureOf(promise: Promise<unknown>): Promise<string> {
  return promise.then(
    () => 'resolved',
    (error: unknown) => describeError(error),
  );
}

afterEach(() => {
  vi.useRealTimers();
});

describe('runSearch', () => {
  it('sends a clamped payload without a caller signal and keeps the parsed merchants', async () => {
    const calls = stubNetwork({
      edenred: edenredPages([
        [
          HIRO,
          null,
          'not a merchant',
          { cnpj: '00000000000000' },
          { fantasyName: 'SEM DADOS', benefits: 'Restaurante' },
          { ...KEBAB, benefits: ['Restaurante', 7, null] },
        ],
      ]),
    });

    const outcome = await runSearch({
      params: { ...PARAMS, radius: 20_000.4, benefits: ['RESTAURANTE', 'RESTAURANTE'] },
      terms: [],
    });

    expect(calls.edenred).toHaveLength(2);
    expect(calls.edenred[0].payload).toEqual({
      name: '',
      radius: 10_000,
      longitude: HERE.longitude,
      latitude: HERE.latitude,
      pageSize: 1000,
      page: 1,
      benefits: ['RESTAURANTE'],
      recentlyRegisteredMerchant: false,
    });
    expect(calls.edenred[0].signal.aborted).toBe(false);
    expect(outcome.listing?.map((hit) => hit.merchant)).toEqual([
      {
        cnpj: '',
        fantasyName: 'SEM DADOS',
        address: '',
        contact: '',
        latitude: null,
        longitude: null,
        distanciaMetros: 0,
        benefits: [],
      },
      HIRO,
      { ...KEBAB, benefits: ['Restaurante'] },
    ]);
    expect(outcome.sweep).toEqual({ total: 3, reach: 140, truncated: false });
  });

  it('rounds the radius up to the API minimum', async () => {
    const calls = stubNetwork();

    await runSearch({ params: { ...PARAMS, radius: 42 }, terms: [] });

    expect(calls.edenred[0].payload.radius).toBe(100);
  });

  it('ignores blank terms and repeats that differ only in case', async () => {
    const calls = stubNetwork({ edenred: edenredPages([[KEBAB]]) });

    const outcome = await runSearch({ params: PARAMS, terms: ['  kebab ', '   ', 'Kebab'] });

    expect(calls.edenred.map((call) => call.payload.name)).toEqual(['KEBAB', 'KEBAB']);
    expect(outcome.results).toEqual([{ term: 'Kebab', hits: [{ merchant: KEBAB, match: [0, 5] }] }]);
  });

  it('treats a response without a merchant list as an empty page', async () => {
    stubNetwork({ edenred: () => json({ success: true, value: null }) });

    const outcome = await runSearch({ params: PARAMS, terms: [] });

    expect(outcome).toEqual({
      results: [],
      sweep: { total: 0, reach: 0, truncated: false },
      listing: [],
    });
  });

  it.each([
    ['a radius that is not a number', { ...PARAMS, radius: Number.NaN }],
    ['a latitude out of range', { ...PARAMS, latitude: 91 }],
    ['a longitude out of range', { ...PARAMS, longitude: -181 }],
    ['no benefit', { ...PARAMS, benefits: [] }],
  ])('reports %s as a failure to reach the API without calling it', async (_case, params) => {
    const calls = stubNetwork();

    await expect(failureOf(runSearch({ params, terms: [] }))).resolves.toBe(
      'Não foi possível falar com a API da Ticket. Verifique a conexão.',
    );
    expect(calls.edenred).toHaveLength(0);
  });

  it.each([
    ['a name longer than 120 characters', 'A'.repeat(121), 'termo maior que 120 caracteres'],
    ['an expression longer than 200 characters', `${'A'.repeat(200)}.*`, 'expressão maior que 200 caracteres'],
  ])('rejects %s before calling the API', async (_case, term, message) => {
    const calls = stubNetwork();

    await expect(failureOf(runSearch({ params: PARAMS, terms: [term] }))).resolves.toBe(message);
    expect(calls.edenred).toHaveLength(0);
  });

  it('explains when the API takes too long', async () => {
    stubNetwork({ edenred: timeoutFailure });

    await expect(failureOf(runSearch({ params: PARAMS, terms: [] }))).resolves.toBe(
      'A API da Ticket demorou demais para responder.',
    );
  });

  it('stops at the page limit, skipping merchants repeated across pages', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const calls = stubNetwork({
      edenred: ({ payload }) =>
        edenredPage([HIRO, { ...KEBAB, cnpj: `KEBAB-${payload.page}`, distanciaMetros: payload.page * 100 }]),
    });
    const progress: SearchProgress[] = [];

    const search = runSearch({
      params: PARAMS,
      terms: [],
      onProgress: (step) => progress.push(step),
    });
    await expect.poll(() => vi.advanceTimersByTimeAsync(900).then(() => calls.edenred.length)).toBe(10);
    const outcome = await search;

    expect(calls.edenred.map((call) => call.payload.page)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(outcome.sweep).toEqual({ total: 11, reach: 1000, truncated: true });
    expect(progress.at(-2)).toEqual({ done: 0, total: 1, page: 10 });
    expect(progress.at(-1)).toEqual({ done: 1, total: 1, page: 0 });
  });

  it('keeps names whose accents change their length unhighlighted', async () => {
    stubNetwork({ edenred: edenredPages([[BIERSTRASSE, HIRO]]) });

    const outcome = await runSearch({ params: PARAMS, terms: ['bier.*'] });

    expect(outcome.results).toEqual([{ term: 'bier.*', hits: [{ merchant: BIERSTRASSE, match: null }] }]);
  });

  it('stops waiting for the next page when the caller aborts', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const controller = new AbortController();
    const calls = stubNetwork({ edenred: edenredPages([[HIRO], [KEBAB]]) });

    const search = runSearch({ params: PARAMS, terms: [], signal: controller.signal });
    const failure = failureOf(search);
    await expect.poll(() => vi.getTimerCount()).toBe(1);
    controller.abort();
    await vi.advanceTimersByTimeAsync(2000);

    await expect(search).rejects.toMatchObject({ name: 'AbortError' });
    await expect(failure).resolves.toBe('Falha inesperada ao consultar a rede credenciada.');
    expect(calls.edenred).toHaveLength(1);
  });

  it('stops before the next term when the caller aborts between steps', async () => {
    const controller = new AbortController();
    const calls = stubNetwork();

    const search = runSearch({
      params: PARAMS,
      terms: ['KEBAB', 'HIRO'],
      signal: controller.signal,
      onProgress: ({ done }) => {
        if (done === 1) controller.abort();
      },
    });

    await expect(search).rejects.toMatchObject({ name: 'AbortError' });
    expect(calls.edenred.map((call) => call.payload.name)).toEqual(['KEBAB']);
  });
});

describe('describeError', () => {
  it('falls back to a generic message for unexpected failures', () => {
    expect(describeError(new Error('boom'))).toBe('Falha inesperada ao consultar a rede credenciada.');
  });
});
