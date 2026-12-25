import { describe, expect, it, vi } from 'vitest';
import { MrwAgency, MrwAgencyGateway, normalizeMrwState } from '../domain/mrw-agency.js';
import { MrwAgenciesService } from './mrw-agencies.service.js';

const sample: MrwAgency[] = [
  { id: 1, code: '0101000', name: 'LOS CAOBOS', address: 'AV LIBERTADOR', state: 'Distrito Capital' },
];

describe('normalizeMrwState', () => {
  it('maps unaccented MRW state names to canonical VENEZUELA_STATES entries', () => {
    expect(normalizeMrwState('Anzoategui')).toBe('Anzoátegui');
    expect(normalizeMrwState('Bolivar')).toBe('Bolívar');
    expect(normalizeMrwState('Guarico')).toBe('Guárico');
    expect(normalizeMrwState('Merida')).toBe('Mérida');
    expect(normalizeMrwState('Tachira')).toBe('Táchira');
    expect(normalizeMrwState('Falcón')).toBe('Falcón');
    expect(normalizeMrwState('Unknown')).toBeNull();
  });
});

describe('MrwAgenciesService', () => {
  it('caches agencies after the first fetch', async () => {
    const fetchAll = vi.fn(async () => sample);
    const service = new MrwAgenciesService({ fetchAll } as unknown as MrwAgencyGateway);

    expect(await service.list()).toEqual(sample);
    expect(await service.list()).toEqual(sample);
    expect(fetchAll).toHaveBeenCalledTimes(1);
  });

  it('returns an empty list on cold start when the gateway fails', async () => {
    const fetchAll = vi.fn(async () => {
      throw new Error('offline');
    });
    const service = new MrwAgenciesService({ fetchAll } as unknown as MrwAgencyGateway);

    expect(await service.list()).toEqual([]);
  });
});
