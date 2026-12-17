import type { Merchant, MerchantHit } from './search';

const KM = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

export function formatDistance(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return 'distância desconhecida';
  return meters < 1000 ? `${Math.round(meters)} m` : `${KM.format(meters / 1000)} km`;
}

export function formatCnpj(cnpj: string): string | null {
  const digits = cnpj.replace(/\D/g, '');
  if (digits.length !== 14) return null;
  return digits.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
}

export function telHref(contact: string): string | null {
  const digits = contact.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) return null;
  return `tel:+${digits}`;
}

export function walkUrl(merchant: Merchant): string {
  const { latitude, longitude, fantasyName, address } = merchant;
  const destination =
    latitude !== null && longitude !== null
      ? `${latitude},${longitude}`
      : `${fantasyName} ${address}`;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}&travelmode=walking`;
}

export function formatHitsForClipboard(hits: MerchantHit[]): string {
  const header = ['Nome', 'Endereço', 'Benefícios', 'CNPJ', 'Contato', 'Distância'].join('\t');
  const rows = hits.map(({ merchant }) =>
    [
      merchant.fantasyName,
      merchant.address,
      merchant.benefits.join(', '),
      formatCnpj(merchant.cnpj) ?? merchant.cnpj,
      merchant.contact,
      formatDistance(merchant.distanciaMetros),
    ].join('\t'),
  );
  return [header, ...rows].join('\n');
}
