export const HIRO = {
  cnpj: '67643641000135',
  fantasyName: 'HIRO EXPRESS II LTDA',
  address: 'AVENIDA PAULISTA CONJUNTO ARQUITETONICO VIPASA, 2064 - LOJA LUC N P12',
  contact: '',
  latitude: -23.5613545,
  longitude: -46.6564943,
  distanciaMetros: 12,
  benefits: ['Restaurante'],
};

export const KEBAB = {
  cnpj: '36671991000181',
  fantasyName: 'KEBAB PERSA',
  address: 'AVENIDA S GABRIEL, 513',
  contact: '5511985644464',
  latitude: -23.5613545,
  longitude: -46.6564943,
  distanciaMetros: 140,
  benefits: ['Restaurante', 'Alimentação'],
};

export const KEBAB_HOUSE = {
  cnpj: '12345678000190',
  fantasyName: 'Kebab House',
  address: 'RUA AUGUSTA, 1200',
  contact: '551132654321',
  latitude: -23.5571,
  longitude: -46.6611,
  distanciaMetros: 820,
  benefits: ['Restaurante'],
};

export const ACONCHEGO = {
  cnpj: '65290311000188',
  fantasyName: 'RESTAURANTE ACONCHEGO BAIANO',
  address: 'AVENIDA JACUPESSEGON TRABALHADORES, SN',
  contact: '5511944617754',
  latitude: -23.5613545,
  longitude: -46.6564943,
  distanciaMetros: 1234,
  benefits: ['Restaurante', 'Alimentação'],
};

export const DOCERIA = {
  cnpj: '68930521000181',
  fantasyName: 'DOCERIA DULCRE CAKES',
  address: 'AVENIDA PAULISTA',
  contact: '(11) 977945243 ',
  latitude: null,
  longitude: null,
  distanciaMetros: 19,
  benefits: ['Plus'],
};

export const MERCADO_DO_CAFE = {
  cnpj: '10795768000152',
  fantasyName: 'Mercado do Café',
  address: 'RUA HADDOCK LOBO, 595',
  contact: '1130613300',
  latitude: -23.5602,
  longitude: -46.6631,
  distanciaMetros: 410,
  benefits: ['Restaurante'],
};

export const BIERSTRASSE = {
  cnpj: '22333444000155',
  fantasyName: 'Bierstraße Paulista',
  address: 'ALAMEDA SANTOS, 2100',
  contact: '+55 (11) 3333-4444 ramal 1234',
  latitude: -23.5627,
  longitude: -46.6588,
  distanciaMetros: -1,
  benefits: ['Restaurante'],
};

export const ROUTE_MERCHANTS = [HIRO, KEBAB, ACONCHEGO, DOCERIA, BIERSTRASSE];

export const PAULISTA_SEARCH = [
  {
    place_id: 8964254,
    licence: 'Data © OpenStreetMap contributors, ODbL 1.0. http://osm.org/copyright',
    osm_type: 'way',
    osm_id: 1313057215,
    lat: '-23.5560945',
    lon: '-46.6622655',
    class: 'highway',
    type: 'primary',
    place_rank: 26,
    importance: 0.4933856251432005,
    addresstype: 'primary',
    name: 'Avenida Paulista',
    display_name: 'Avenida Paulista, Consolação, São Paulo, Região Sudeste, 01310-300, Brasil',
    boundingbox: ['-23.5563266', '-23.5558612', '-46.6625362', '-46.6619939'],
  },
  {
    place_id: 8966904,
    licence: 'Data © OpenStreetMap contributors, ODbL 1.0. http://osm.org/copyright',
    osm_type: 'way',
    osm_id: 230628534,
    lat: '-23.5578909',
    lon: '-46.6602803',
    class: 'highway',
    type: 'primary',
    place_rank: 26,
    importance: 0.4933856251432005,
    addresstype: 'primary',
    name: 'Avenida Paulista',
    display_name: 'Avenida Paulista, Consolação, São Paulo, Região Sudeste, 01311-300, Brasil',
    boundingbox: ['-23.5580387', '-23.5577431', '-46.6604442', '-46.6601165'],
  },
  {
    place_id: 8884839,
    licence: 'Data © OpenStreetMap contributors, ODbL 1.0. http://osm.org/copyright',
    osm_type: 'node',
    osm_id: 5629326001,
    lat: '-23.5615894',
    lon: '-46.6565585',
    class: 'highway',
    type: 'bus_stop',
    place_rank: 30,
    importance: 0.0000786,
    addresstype: 'highway',
    name: 'Avenida Paulista, 1578',
    display_name: 'Avenida Paulista, 1578, Cerqueira César, São Paulo, Região Sudeste, 01311-200, Brasil',
    boundingbox: ['-23.5616394', '-23.5615394', '-46.6566085', '-46.6565085'],
  },
];

export const PAULISTA_REVERSE = {
  place_id: 8884839,
  licence: 'Data © OpenStreetMap contributors, ODbL 1.0. http://osm.org/copyright',
  osm_type: 'node',
  osm_id: 5629326001,
  lat: '-23.5615894',
  lon: '-46.6565585',
  class: 'highway',
  type: 'bus_stop',
  place_rank: 30,
  importance: 0.0000786,
  addresstype: 'highway',
  name: 'Avenida Paulista, 1578',
  display_name:
    'Avenida Paulista, 1578, 1600, Avenida Paulista, Cerqueira César, Jardim Paulista, São Paulo, Região Sudeste, 01311-200, Brasil',
  boundingbox: ['-23.5616394', '-23.5615394', '-46.6566085', '-46.6565085'],
};

export const HERE = { latitude: -23.561414, longitude: -46.656612 };
