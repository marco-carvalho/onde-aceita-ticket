const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';
const NOMINATIM_REVERSE_URL = 'https://nominatim.openstreetmap.org/reverse';

export interface GeocodeHit {
  displayName: string;
  lat: string;
  lon: string;
}

export async function searchAddress(query: string, signal: AbortSignal): Promise<GeocodeHit[]> {
  const url = new URL(NOMINATIM_URL);
  url.searchParams.set('format', 'json');
  url.searchParams.set('limit', '5');
  url.searchParams.set('countrycodes', 'br');
  url.searchParams.set('addressdetails', '0');
  url.searchParams.set('q', query);

  const response = await fetch(url, {
    signal,
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw new Error('Falha ao buscar endereço.');

  const data: unknown = await response.json();
  if (!Array.isArray(data)) return [];

  return data.flatMap((item) => {
    if (
      typeof item !== 'object' ||
      item === null ||
      typeof (item as { display_name?: unknown }).display_name !== 'string' ||
      typeof (item as { lat?: unknown }).lat !== 'string' ||
      typeof (item as { lon?: unknown }).lon !== 'string'
    ) {
      return [];
    }
    const hit = item as { display_name: string; lat: string; lon: string };
    return [{ displayName: hit.display_name, lat: hit.lat, lon: hit.lon }];
  });
}

export async function reverseAddress(
  latitude: number,
  longitude: number,
  signal: AbortSignal,
): Promise<string | null> {
  const url = new URL(NOMINATIM_REVERSE_URL);
  url.searchParams.set('format', 'json');
  url.searchParams.set('lat', String(latitude));
  url.searchParams.set('lon', String(longitude));
  url.searchParams.set('zoom', '18');
  url.searchParams.set('addressdetails', '0');

  const response = await fetch(url, {
    signal,
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw new Error('Falha ao resolver endereço.');

  const data: unknown = await response.json();
  if (
    typeof data !== 'object' ||
    data === null ||
    typeof (data as { display_name?: unknown }).display_name !== 'string'
  ) {
    return null;
  }
  return (data as { display_name: string }).display_name;
}
