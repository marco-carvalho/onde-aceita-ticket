import { flushSync } from 'react-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';

import { removeClipboard, stubClipboard } from './test/clipboard';
import {
  ACONCHEGO,
  BIERSTRASSE,
  DOCERIA,
  HERE,
  HIRO,
  KEBAB,
  KEBAB_HOUSE,
  MERCADO_DO_CAFE,
  PAULISTA_REVERSE,
  PAULISTA_SEARCH,
  ROUTE_MERCHANTS,
} from './test/fixtures';
import { deferPositions, denyPosition, grantPosition, removeGeolocation } from './test/geolocation';
import {
  deferred,
  edenredPage,
  edenredPages,
  json,
  networkFailure,
  pending,
  stubNetwork,
  timeoutFailure,
  type EdenredCall,
} from './test/network';
import { renderApp } from './test/render';

const address = page.getByRole('combobox', { name: 'endereço' });
const targets = page.getByRole('textbox', { name: 'Estabelecimentos (opcional)' });
const radius = page.getByRole('slider');
const locationButton = page.getByRole('button', { name: /minha localização|Localizando/ });
const listButton = page.getByRole('button', { name: 'Listar credenciados por perto' });
const consultButton = page.getByRole('button', { name: 'Consultar rede credenciada' });
const cancelButton = page.getByRole('button', { name: 'Cancelar consulta' });
const clearButton = page.getByRole('button', { name: 'limpar endereço' });
const options = page.getByRole('option');
const alert = page.getByRole('alert');
const howTo = page.getByRole('heading', { name: 'Como usar' });
const nearby = page.getByRole('heading', { name: 'Credenciados por perto' });

const SUGGESTION = PAULISTA_SEARCH.map((hit) => hit.display_name);

function suggestion(index: number): ReturnType<typeof page.getByRole> {
  return page.getByRole('button', { name: SUGGESTION[index] });
}

async function addTerms(...terms: string[]): Promise<void> {
  for (const term of terms) {
    await targets.fill(term);
    await userEvent.keyboard('{Enter}');
  }
}

function rowNames(): (string | null)[] {
  return page
    .getByRole('listitem')
    .elements()
    .map((row) => row.querySelector('p')?.textContent ?? null);
}

function hrefs(name: string): (string | null)[] {
  return page
    .getByRole('link', { name })
    .elements()
    .map((link) => link.getAttribute('href'));
}

function payloadNames(calls: EdenredCall[]): string[] {
  return calls.map((call) => call.payload.name);
}

afterEach(() => {
  vi.useRealTimers();
});

describe('geolocation', () => {
  it('locates the user on load, lists the merchants around them and names the address', async () => {
    grantPosition(HERE.latitude, HERE.longitude);
    const calls = stubNetwork({
      edenred: edenredPages([ROUTE_MERCHANTS]),
      reverse: () => json(PAULISTA_REVERSE),
    });

    await renderApp();

    await expect.element(nearby).toBeInTheDocument();
    await expect.element(address).toHaveValue(PAULISTA_REVERSE.display_name);
    await expect.element(locationButton).toHaveAccessibleName('Usando minha localização');
    await expect.element(locationButton).toHaveAttribute('aria-pressed', 'true');
    await expect.element(page.getByText('Centro na sua localização atual.')).toBeInTheDocument();
    await expect
      .element(page.getByText(/credenciados em\s+memória/))
      .toHaveTextContent('5 credenciados em memória, alcance real de 1,2 km.');
    await expect.element(page.getByText(/A varredura parou/)).not.toBeInTheDocument();

    expect(calls.edenred.map((call) => call.payload)).toEqual(
      [1, 2].map((pageNumber) => ({
        name: '',
        radius: 500,
        longitude: -46.65661,
        latitude: -23.56141,
        pageSize: 1000,
        page: pageNumber,
        benefits: ['RESTAURANTE'],
        recentlyRegisteredMerchant: false,
      })),
    );
    expect(Object.fromEntries(calls.edenred[0].headers)).toEqual({
      accept: 'application/json, text/plain, */*',
      authorization: 'Bearer',
      'content-type': 'application/json',
      'x-mobile-agent': 'WEB',
    });
    expect(calls.edenred[0].referrerPolicy).toBe('no-referrer');
    expect(Object.fromEntries(calls.reverse[0].params)).toEqual({
      format: 'json',
      lat: String(HERE.latitude),
      lon: String(HERE.longitude),
      zoom: '18',
      addressdetails: '0',
    });
    expect(calls.reverse[0].headers.get('accept')).toBe('application/json');

    expect(rowNames()).toEqual([
      BIERSTRASSE.fantasyName,
      HIRO.fantasyName,
      DOCERIA.fantasyName,
      KEBAB.fantasyName,
      ACONCHEGO.fantasyName,
    ]);
    await expect.element(page.getByText('distância desconhecida')).toBeInTheDocument();
    await expect.element(page.getByRole('list').getByText('1,2 km')).toBeInTheDocument();
    await expect.element(page.getByText('67.643.641/0001-35')).toBeInTheDocument();
    await expect.element(page.getByText('Restaurante, Alimentação').first()).toBeInTheDocument();
    expect(hrefs('ligar')).toEqual(['tel:+11977945243', 'tel:+5511985644464', 'tel:+5511944617754']);
    expect(hrefs('a pé').slice(0, 3)).toEqual([
      'https://www.google.com/maps/dir/?api=1&destination=-23.5627%2C-46.6588&travelmode=walking',
      'https://www.google.com/maps/dir/?api=1&destination=-23.5613545%2C-46.6564943&travelmode=walking',
      'https://www.google.com/maps/dir/?api=1&destination=DOCERIA%20DULCRE%20CAKES%20AVENIDA%20PAULISTA&travelmode=walking',
    ]);
  });

  it('explains a denied location, and locating again does not search by itself', async () => {
    denyPosition();
    const calls = stubNetwork();

    await renderApp();

    await expect
      .element(page.getByText('Localização indisponível. Busque um endereço acima.'))
      .toBeInTheDocument();
    await expect.element(howTo).toBeInTheDocument();
    await expect.element(locationButton).toBeEnabled();

    grantPosition(HERE.latitude, HERE.longitude);
    await locationButton.click();

    await expect.element(locationButton).toHaveAccessibleName('Usando minha localização');
    await expect.poll(() => calls.reverse).toHaveLength(1);
    expect(calls.edenred).toHaveLength(0);
    await expect.element(address).toHaveValue('');

    await listButton.click();

    await expect
      .element(page.getByText('Nenhum credenciado nesse raio com os benefícios escolhidos.'))
      .toBeInTheDocument();
    await expect
      .element(page.getByText(/credenciados em\s+memória/))
      .toHaveTextContent('0 credenciados em memória, alcance real de 0 m.');
    await expect.element(page.getByRole('button', { name: 'Copiar tabela' })).toBeDisabled();
    expect(calls.edenred[0].payload).toMatchObject({ latitude: -23.56141, longitude: -46.65661 });
  });

  it('works without geolocation support through the address search', async () => {
    removeGeolocation();
    stubNetwork({ search: () => json(PAULISTA_SEARCH) });

    await renderApp();

    const unsupported = page.getByText('Este navegador não expõe geolocalização. Busque um endereço acima.');
    await expect.element(unsupported).toBeInTheDocument();
    await expect.element(locationButton).toBeDisabled();

    await address.fill('Avenida Paulista');
    await suggestion(0).click();
    await expect.element(page.getByText('Centro pelo endereço escolhido.')).toBeInTheDocument();

    await clearButton.click();

    await expect.element(unsupported).toBeInTheDocument();
    await expect.element(address).toHaveValue('');
  });

  it('ignores a position or a failure that arrives after the user chose another center', async () => {
    const positions = deferPositions();
    const calls = stubNetwork({ search: () => json(PAULISTA_SEARCH) });

    await renderApp();

    await expect.element(locationButton).toHaveAccessibleName('Localizando...');
    await expect.element(locationButton).toBeDisabled();
    await expect.element(page.getByText('Buscando sua localização...')).toBeInTheDocument();

    await address.fill('Avenida Paulista');
    await suggestion(1).click();
    positions[0].succeed(HERE.latitude, HERE.longitude);

    await expect.element(page.getByText('Centro pelo endereço escolhido.')).toBeInTheDocument();
    await expect.element(locationButton).toHaveAttribute('aria-pressed', 'false');
    await listButton.click();
    await expect.element(nearby).toBeInTheDocument();
    expect(calls.edenred[0].payload).toMatchObject({ latitude: -23.55789, longitude: -46.66028 });
    expect(calls.reverse).toHaveLength(0);

    await locationButton.click();
    await expect.element(page.getByText('Buscando sua localização...')).toBeInTheDocument();
    await clearButton.click();
    positions[1].fail();

    await expect.element(page.getByText('Busque um endereço ou use sua localização.')).toBeInTheDocument();
    await expect.element(locationButton).toHaveAccessibleName('Usar minha localização');
  });

  it('keeps the address empty when the reverse lookup fails', async () => {
    grantPosition(HERE.latitude, HERE.longitude);
    const calls = stubNetwork({ reverse: () => json({ error: 'Too Many Requests' }, 429) });

    await renderApp();

    await expect.element(nearby).toBeInTheDocument();
    await expect.poll(() => calls.reverse).toHaveLength(1);
    await expect.element(address).toHaveValue('');
    await expect.element(page.getByText('Centro na sua localização atual.')).toBeInTheDocument();
  });

  it('lets a picked address win over a reverse lookup still running', async () => {
    grantPosition(HERE.latitude, HERE.longitude);
    const calls = stubNetwork({ reverse: pending, search: () => json(PAULISTA_SEARCH) });

    await renderApp();
    await expect.element(nearby).toBeInTheDocument();

    await address.fill('Avenida Paulista');
    await expect.element(page.getByText('Centro pelo endereço escolhido.')).toBeInTheDocument();
    await suggestion(2).click();

    await expect.element(address).toHaveValue(SUGGESTION[2]);
    expect(calls.reverse[0].signal.aborted).toBe(true);
  });

  it('drops the located center when the address is cleared', async () => {
    grantPosition(HERE.latitude, HERE.longitude);
    const calls = stubNetwork({ reverse: () => json(PAULISTA_REVERSE) });

    await renderApp();
    await expect.element(nearby).toBeInTheDocument();
    await expect.element(address).toHaveValue(PAULISTA_REVERSE.display_name);

    await clearButton.click();

    await expect.element(address).toHaveValue('');
    await expect.element(clearButton).not.toBeInTheDocument();
    await expect.element(page.getByText('Busque um endereço ou use sua localização.')).toBeInTheDocument();
    await expect.element(locationButton).toHaveAttribute('aria-pressed', 'false');
    expect(calls.search).toHaveLength(0);

    await listButton.click();

    await expect.element(alert).toHaveTextContent('Escolha um endereço ou use sua localização.');
    expect(calls.edenred).toHaveLength(1);
  });

  it.each([
    ['the location is denied', denyPosition],
    ['the browser has no geolocation', removeGeolocation],
  ])('asks for a center instead of searching when %s', async (_case, setup) => {
    setup();
    const calls = stubNetwork();

    await renderApp();
    await listButton.click();

    await expect.element(alert).toHaveTextContent('Escolha um endereço ou use sua localização.');
    expect(calls.edenred).toHaveLength(0);
  });

  it('keeps what the user types when the reverse lookup answers late, and still searches around them', async () => {
    grantPosition(HERE.latitude, HERE.longitude);
    const reverse = deferred();
    const calls = stubNetwork({ reverse: () => reverse.promise, search: () => json(PAULISTA_SEARCH) });

    await renderApp();
    await expect.element(nearby).toBeInTheDocument();
    await address.fill('Avenida Paulista');
    await expect.element(options.nth(2)).toBeInTheDocument();

    expect(calls.reverse[0].signal.aborted).toBe(true);
    reverse.resolve(json(PAULISTA_REVERSE));

    await expect.element(address).toHaveValue('Avenida Paulista');
    await expect.element(options.nth(2)).toBeInTheDocument();
    await listButton.click();
    await expect.poll(() => calls.edenred).toHaveLength(2);
    expect(calls.edenred[1].payload).toMatchObject({ latitude: -23.56141, longitude: -46.65661 });
  });
});

describe('address search', () => {
  it('suggests addresses after three characters and picks one with the keyboard', async () => {
    denyPosition();
    const calls = stubNetwork({ search: () => json(PAULISTA_SEARCH) });

    await renderApp();

    const hint = page.getByText('Digite pelo menos 3 caracteres e escolha uma sugestão.');
    await expect.element(hint).toBeInTheDocument();
    await address.fill('Av');
    await expect.element(hint).toBeInTheDocument();
    await address.fill('Avenida Paulista');
    await expect.element(page.getByText('Buscando endereços...')).toBeInTheDocument();

    await expect.element(options.nth(0)).toHaveAttribute('aria-selected', 'true');
    expect(calls.search).toHaveLength(1);
    expect(Object.fromEntries(calls.search[0].params)).toEqual({
      format: 'json',
      limit: '5',
      countrycodes: 'br',
      addressdetails: '0',
      q: 'Avenida Paulista',
    });
    expect(calls.search[0].headers.get('accept')).toBe('application/json');
    expect(address.element().getAttribute('aria-activedescendant')).toBe(suggestion(0).element().id);

    await userEvent.keyboard('{ArrowDown}');
    await expect.element(options.nth(1)).toHaveAttribute('aria-selected', 'true');
    await userEvent.keyboard('{ArrowDown}{ArrowDown}');
    await expect.element(options.nth(0)).toHaveAttribute('aria-selected', 'true');
    await userEvent.keyboard('{ArrowUp}');
    await expect.element(options.nth(2)).toHaveAttribute('aria-selected', 'true');
    await userEvent.keyboard('{ArrowUp}');
    await expect.element(options.nth(1)).toHaveAttribute('aria-selected', 'true');
    await userEvent.keyboard('{Enter}');

    await expect.element(address).toHaveValue(SUGGESTION[1]);
    await expect.element(page.getByRole('listbox')).not.toBeInTheDocument();
    await expect.element(page.getByText('Centro pelo endereço escolhido.')).toBeInTheDocument();
    await expect.element(alert).not.toBeInTheDocument();

    await listButton.click();
    await expect.element(nearby).toBeInTheDocument();
    expect(calls.edenred[0].payload).toMatchObject({ latitude: -23.55789, longitude: -46.66028 });
  });

  it('rejects a suggestion without usable coordinates until a valid one is picked', async () => {
    denyPosition();
    const calls = stubNetwork({
      search: ({ params }) =>
        params.get('q') === 'Lugar Quebrado'
          ? json([{ display_name: 'Lugar Quebrado, Brasil', lat: 'n/d', lon: 'n/d' }])
          : json(PAULISTA_SEARCH),
    });

    await renderApp();
    await address.fill('Lugar Quebrado');
    await page.getByRole('button', { name: 'Lugar Quebrado, Brasil' }).click();
    await listButton.click();

    await expect.element(alert).toHaveTextContent('Escolha um endereço ou use sua localização.');
    expect(calls.edenred).toHaveLength(0);

    await address.fill('Avenida Paulista');
    await suggestion(0).click();
    await listButton.click();

    await expect.element(nearby).toBeInTheDocument();
    await expect.element(alert).not.toBeInTheDocument();
    expect(calls.edenred[0].payload).toMatchObject({ latitude: -23.55609, longitude: -46.66227 });
  });

  it('closes and reopens the suggestions with Escape, blur, focus and the mouse, then submits with Enter', async () => {
    denyPosition();
    const calls = stubNetwork({ search: () => json(PAULISTA_SEARCH) });
    const listbox = page.getByRole('listbox');

    await renderApp();
    await address.fill('Avenida Paulista');
    await expect.element(options.nth(2)).toBeInTheDocument();

    await userEvent.keyboard('{Escape}');
    await expect.element(listbox).not.toBeInTheDocument();
    await expect.element(address).not.toHaveAttribute('aria-activedescendant');
    await userEvent.keyboard('{ArrowDown}');
    await expect.element(options.nth(0)).toHaveAttribute('aria-selected', 'true');

    await userEvent.tab();
    await expect.element(clearButton).toHaveFocus();
    await expect.element(listbox).not.toBeInTheDocument();
    await address.click();
    await expect.element(listbox).toBeInTheDocument();

    await suggestion(2).hover();
    await expect.element(options.nth(2)).toHaveAttribute('aria-selected', 'true');
    await suggestion(2).click();

    await expect.element(address).toHaveValue(SUGGESTION[2]);
    await expect.element(address).toHaveFocus();
    expect(calls.edenred).toHaveLength(0);

    await userEvent.keyboard('{Enter}');

    await expect.element(nearby).toBeInTheDocument();
    expect(calls.edenred[0].payload).toMatchObject({ latitude: -23.56159, longitude: -46.65656 });
  });

  it('keeps the suggestions open when the field is focused again right after leaving it', async () => {
    denyPosition();
    stubNetwork({ search: () => json(PAULISTA_SEARCH) });
    const listbox = page.getByRole('listbox');

    await renderApp();
    await address.fill('Avenida Paulista');
    await expect.element(options.nth(2)).toBeInTheDocument();
    const input = address.element();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    input.blur();
    flushSync(() => vi.advanceTimersByTime(100));
    expect(listbox.query()).not.toBeNull();
    input.focus();
    flushSync(() => vi.advanceTimersByTime(200));
    expect(listbox.query()).not.toBeNull();

    input.blur();
    flushSync(() => vi.advanceTimersByTime(120));
    expect(listbox.query()).toBeNull();
  });

  it('says when nothing usable comes back', async () => {
    grantPosition(HERE.latitude, HERE.longitude);
    const calls = stubNetwork({
      search: ({ params }) =>
        params.get('q') === 'Rua Inexistente'
          ? json([42, null, { display_name: 1 }, { display_name: 'Sem lat', lat: -23 }, { display_name: 'Sem lon', lat: '-23', lon: -46 }])
          : json({ error: { code: 400, message: 'Nothing to search for.' } }),
    });
    const empty = page.getByText('Nenhum endereço encontrado.');

    await renderApp();
    await expect.element(nearby).toBeInTheDocument();
    await address.fill('Rua Inexistente');

    await expect.element(empty).toBeInTheDocument();
    await expect.element(page.getByRole('listbox')).not.toBeInTheDocument();
    await expect.element(address).toHaveAttribute('aria-expanded', 'true');
    await userEvent.keyboard('{ArrowDown}{ArrowUp}');
    await expect.element(address).not.toHaveAttribute('aria-activedescendant');
    await userEvent.keyboard('{Enter}');
    await expect.poll(() => calls.edenred).toHaveLength(2);
    await expect.element(address).toBeEnabled();

    await address.fill('???');
    await expect.element(page.getByText('Buscando endereços...')).toBeInTheDocument();
    await expect.element(empty).toBeInTheDocument();
  });

  it.each([
    ['an HTTP error', (): Response => json({ error: 'Too Many Requests' }, 429)],
    ['a network failure', networkFailure],
  ])('reports %s from the address search', async (_case, reply) => {
    denyPosition();
    stubNetwork({ search: reply });

    await renderApp();
    await address.fill('Avenida Paulista');

    await expect.element(page.getByText('Não foi possível buscar o endereço agora.')).toBeInTheDocument();
    await expect.element(page.getByRole('listbox')).not.toBeInTheDocument();
  });

  it('cancels outdated lookups while the user keeps typing', async () => {
    denyPosition();
    const calls = stubNetwork({
      search: ({ params }) => (params.get('q') === 'Avenida Paulista' ? json(PAULISTA_SEARCH) : pending()),
    });
    const hint = page.getByText('Digite pelo menos 3 caracteres e escolha uma sugestão.');

    await renderApp();
    await address.fill('Ave');
    await expect.poll(() => calls.search).toHaveLength(1);
    await address.fill('Av');

    await expect.element(hint).toBeInTheDocument();
    expect(calls.search[0].signal.aborted).toBe(true);

    await address.fill('Ave');
    await expect.poll(() => calls.search).toHaveLength(2);
    await address.fill('Aven');
    await address.fill('Avenida Paulista');

    await expect.element(options.nth(0)).toBeInTheDocument();
    expect(calls.search.map((call) => call.params.get('q'))).toEqual(['Ave', 'Ave', 'Avenida Paulista']);
    expect(calls.search[1].signal.aborted).toBe(true);
    await expect.element(page.getByText('Não foi possível buscar o endereço agora.')).not.toBeInTheDocument();
  });
});

describe('search terms', () => {
  it('adds, deduplicates and removes terms and explains the planned requests', async () => {
    denyPosition();
    stubNetwork();
    const plan = (text: string): ReturnType<typeof page.getByText> =>
      page.getByText(`${text}, cada uma paginada até o fim do raio`);

    await renderApp();
    await expect.element(plan('no mínimo 1 consulta, filtradas em memória')).toBeInTheDocument();

    await addTerms('Kebab', 'kebab', '   ');
    await expect.element(page.getByRole('button', { name: 'remover Kebab' })).toBeInTheDocument();
    await expect.element(consultButton).toBeInTheDocument();
    await expect.element(plan('no mínimo 1 consulta, filtradas no servidor')).toBeInTheDocument();

    await targets.fill('Hiro');
    await userEvent.tab();
    await expect.element(plan('no mínimo 2 consultas, filtradas no servidor')).toBeInTheDocument();

    await addTerms('MERCADO D[EO] CAFE');
    await expect.element(plan('no mínimo 3 consultas, filtradas em memória')).toBeInTheDocument();

    await targets.fill('x');
    await userEvent.keyboard('{Backspace}');
    await expect.element(page.getByRole('button', { name: 'remover MERCADO D[EO] CAFE' })).toBeInTheDocument();
    await userEvent.keyboard('{Backspace}');
    await expect
      .element(page.getByRole('button', { name: 'remover MERCADO D[EO] CAFE' }))
      .not.toBeInTheDocument();

    await page.getByRole('button', { name: 'remover Kebab' }).click();
    await expect.element(page.getByRole('button', { name: 'remover Kebab' })).not.toBeInTheDocument();
    await expect.element(page.getByRole('button', { name: 'remover Hiro' })).toBeInTheDocument();
  });

  it('stops accepting terms at the limit', async () => {
    denyPosition();
    stubNetwork();

    await renderApp();
    await addTerms(...Array.from({ length: 25 }, (_, index) => `Loja ${index + 1}`));

    await expect.element(targets).toBeDisabled();
    await expect.element(targets).toHaveAttribute('placeholder', 'limite de 25 termos');
    await expect
      .element(page.getByText('no mínimo 25 consultas, filtradas no servidor, cada uma paginada até o fim do raio'))
      .toBeInTheDocument();
  });
});

describe('search results', () => {
  it('filters each name on the server and shows progress while paging', async () => {
    grantPosition(HERE.latitude, HERE.longitude);
    const secondKebabPage = deferred();
    const calls = stubNetwork({
      edenred: ({ payload }) => {
        if (payload.name !== 'KEBAB') return edenredPage([]);
        if (payload.page === 1) return edenredPage([KEBAB]);
        return payload.page === 2 ? secondKebabPage.promise : edenredPage([]);
      },
    });

    await renderApp();
    await expect.element(nearby).toBeInTheDocument();
    await addTerms('Kebab', 'sushi');
    await consultButton.click();

    await expect.element(page.getByText(/Consultando 1 de 2 termos, página 2/)).toBeInTheDocument();
    await expect.element(cancelButton).toBeInTheDocument();
    secondKebabPage.resolve(edenredPage([KEBAB_HOUSE]));

    await expect.element(page.getByText('1 de 2 termos aceitam o benefício.')).toBeInTheDocument();
    await expect.element(page.getByText('ACEITA (2)')).toBeInTheDocument();
    await expect.element(page.getByText('não consta')).toBeInTheDocument();
    await expect
      .element(page.getByText('Nenhum credenciado com esse nome no alcance consultado.'))
      .toBeInTheDocument();
    await expect.element(page.getByText(/credenciados em\s+memória/)).not.toBeInTheDocument();
    expect([...document.querySelectorAll('mark')].map((mark) => mark.textContent)).toEqual(['KEBAB', 'Kebab']);
    expect(payloadNames(calls.edenred)).toEqual(['', 'KEBAB', 'KEBAB', 'KEBAB', 'SUSHI']);
  });

  it('runs expressions in memory over the sweep before the server-side names', async () => {
    grantPosition(HERE.latitude, HERE.longitude);
    const calls = stubNetwork({
      edenred: ({ payload }) =>
        payload.name === '' && payload.page === 1
          ? edenredPage([HIRO, MERCADO_DO_CAFE, BIERSTRASSE])
          : edenredPage(payload.name === 'BIER' && payload.page === 1 ? [BIERSTRASSE] : []),
    });

    await renderApp();
    await expect.element(nearby).toBeInTheDocument();
    await addTerms('mercado d[eo] cafe', 'Bier');
    await consultButton.click();

    await expect.element(page.getByText('2 de 2 termos aceitam o benefício.')).toBeInTheDocument();
    await expect
      .element(page.getByText(/credenciados em\s+memória/))
      .toHaveTextContent('3 credenciados em memória, alcance real de 410 m.');
    expect([...document.querySelectorAll('mark')].map((mark) => mark.textContent)).toEqual(['Mercado do Café']);
    await expect.element(page.getByText(BIERSTRASSE.fantasyName)).toBeInTheDocument();
    expect(payloadNames(calls.edenred)).toEqual(['', '', '', '', 'BIER', 'BIER']);
  });

  it('warns when the sweep stops at the page limit', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    grantPosition(HERE.latitude, HERE.longitude);
    stubNetwork({
      edenred: ({ payload }) =>
        edenredPage([{ ...HIRO, cnpj: `HIRO-${payload.page}`, distanciaMetros: payload.page * 100 }]),
    });

    const warning = page.getByText(/A varredura parou/);

    await renderApp();
    await expect.poll(() => vi.advanceTimersByTimeAsync(900).then(() => warning.query())).not.toBeNull();

    await expect
      .element(warning)
      .toHaveTextContent(
        'A varredura parou no limite de 10 páginas, então pode haver credenciados entre 1 km e os 500 m pedidos. Diminua o raio para cobrir tudo.',
      );
  });

  it('refetches when the same search is submitted again', async () => {
    grantPosition(HERE.latitude, HERE.longitude);
    const calls = stubNetwork({
      edenred: ({ payload }) => edenredPage(payload.name === 'KEBAB' && payload.page === 1 ? [KEBAB] : []),
    });

    await renderApp();
    await expect.element(nearby).toBeInTheDocument();
    await addTerms('Kebab');
    await consultButton.click();
    await expect.element(page.getByText('1 de 1 termo aceita o benefício.')).toBeInTheDocument();
    await consultButton.click();

    await expect.poll(() => payloadNames(calls.edenred)).toEqual(['', 'KEBAB', 'KEBAB', 'KEBAB', 'KEBAB']);
    await expect.element(page.getByText('ACEITA', { exact: true })).toBeInTheDocument();
  });

  it('sends the chosen radius and benefits', async () => {
    grantPosition(HERE.latitude, HERE.longitude);
    const calls = stubNetwork();
    const restaurante = page.getByRole('button', { name: 'RESTAURANTE' });
    const alimentacao = page.getByRole('button', { name: 'ALIMENTAÇÃO' });

    await renderApp();
    await expect.element(nearby).toBeInTheDocument();
    radius.element().focus();
    await userEvent.keyboard('{ArrowRight}');
    await expect.element(page.getByText('Raio: 1,0 km')).toBeInTheDocument();
    await alimentacao.click();
    await restaurante.click();
    await expect.element(alimentacao).toHaveAttribute('aria-pressed', 'true');
    await expect.element(restaurante).toHaveAttribute('aria-pressed', 'false');
    await listButton.click();

    await expect.poll(() => calls.edenred).toHaveLength(2);
    expect(calls.edenred[1].payload).toMatchObject({ radius: 1000, benefits: ['ALIMENTACAO'] });

    await alimentacao.click();
    await listButton.click();

    await expect.element(alert).toHaveTextContent('escolha ao menos um benefício');
    expect(calls.edenred).toHaveLength(2);
  });

  it.each([
    ['an HTTP error', (): Response => json({ message: 'Service Unavailable' }, 503), 'A API da Ticket respondeu com erro (HTTP 503).'],
    ['a network failure', networkFailure, 'Não foi possível falar com a API da Ticket. Verifique a conexão.'],
    ['a timeout', timeoutFailure, 'A API da Ticket demorou demais para responder.'],
    ['a refusal', (): Response => json({ value: null, success: false, message: 'Erro', code: 1 }), 'A API da Ticket recusou a consulta.'],
    [
      'a body that is not JSON',
      (): Response => new Response('<html>502 Bad Gateway</html>', { headers: { 'content-type': 'text/html' } }),
      'A resposta da API veio em formato inesperado.',
    ],
  ])('explains %s from the Ticket API', async (_case, reply, message) => {
    grantPosition(HERE.latitude, HERE.longitude);
    stubNetwork({ edenred: reply });

    await renderApp();

    await expect.element(alert).toHaveTextContent(message);
    await expect.element(howTo).not.toBeInTheDocument();
  });

  it.each([
    ['an invalid expression', '(', 'expressão regular inválida em "("'],
    ['a name the API cannot filter', 'Café!', 'o termo tem caracteres que a API não aceita no filtro'],
  ])('rejects %s without calling the API', async (_case, term, message) => {
    grantPosition(HERE.latitude, HERE.longitude);
    const calls = stubNetwork();

    await renderApp();
    await expect.element(nearby).toBeInTheDocument();
    await addTerms(term);
    await consultButton.click();

    await expect.element(alert).toHaveTextContent(message);
    expect(calls.edenred).toHaveLength(1);
  });

  it('cancels a request in flight', async () => {
    grantPosition(HERE.latitude, HERE.longitude);
    const calls = stubNetwork({ edenred: pending });

    await renderApp();
    await expect.element(page.getByText('Baixando credenciados ao redor do ponto...')).toBeInTheDocument();
    await cancelButton.click();

    await expect.element(howTo).toBeInTheDocument();
    await expect.element(listButton).toBeInTheDocument();
    await expect.element(alert).not.toBeInTheDocument();
    expect(calls.edenred[0].signal.aborted).toBe(true);
  });
});

describe('copying the list', () => {
  it('copies the nearby merchants as a table', async () => {
    grantPosition(HERE.latitude, HERE.longitude);
    stubNetwork({ edenred: edenredPages([[KEBAB, { ...HIRO, cnpj: '123' }]]) });
    const writeText = stubClipboard(() => Promise.resolve());

    await renderApp();
    await page.getByRole('button', { name: 'Copiar tabela' }).click();

    await expect.element(page.getByRole('button', { name: 'Copiado' })).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith(
      [
        'Nome\tEndereço\tBenefícios\tCNPJ\tContato\tDistância',
        `${HIRO.fantasyName}\t${HIRO.address}\tRestaurante\t123\t\t12 m`,
        `${KEBAB.fantasyName}\t${KEBAB.address}\tRestaurante, Alimentação\t36.671.991/0001-81\t${KEBAB.contact}\t140 m`,
      ].join('\n'),
    );
    await expect
      .element(page.getByRole('button', { name: 'Copiar tabela' }), { timeout: 3000 })
      .toBeInTheDocument();
  });

  it.each([
    ['the clipboard refuses', (): void => void stubClipboard(() => Promise.reject(new DOMException('Write permission denied.', 'NotAllowedError')))],
    ['the browser has no clipboard', removeClipboard],
  ])('says the copy failed when %s', async (_case, setup) => {
    grantPosition(HERE.latitude, HERE.longitude);
    stubNetwork({ edenred: edenredPages([[KEBAB]]) });
    setup();

    await renderApp();
    await page.getByRole('button', { name: 'Copiar tabela' }).click();

    await expect.element(page.getByRole('button', { name: 'Falhou ao copiar' })).toBeInTheDocument();
  });
});
