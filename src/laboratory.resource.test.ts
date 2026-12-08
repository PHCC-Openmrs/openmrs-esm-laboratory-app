import React from 'react';
import { SWRConfig } from 'swr';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import {
  getDefaultsFromConfigSchema,
  openmrsFetch,
  useAppContext,
  useConfig,
  useSession,
  type Session,
} from '@openmrs/esm-framework';
import { configSchema, type Config } from './config-schema';
import { useLabOrders } from './laboratory.resource';

const mockUseConfig = vi.mocked(useConfig<Config>);
const mockUseSession = vi.mocked(useSession);
const mockUseAppContext = vi.mocked(useAppContext);
const mockOpenmrsFetch = vi.mocked(openmrsFetch);

const here = 'location-here';
const elsewhere = 'location-elsewhere';

const orders = [
  { uuid: 'order-here', action: 'NEW', fulfillerStatus: null, encounter: { uuid: 'e1', location: { uuid: here } } },
  {
    uuid: 'order-elsewhere',
    action: 'NEW',
    fulfillerStatus: null,
    encounter: { uuid: 'e2', location: { uuid: elsewhere } },
  },
  { uuid: 'order-no-location', action: 'NEW', fulfillerStatus: null, encounter: { uuid: 'e3' } },
];

// A fresh SWR cache per hook, so one test's response can't satisfy the next test's request.
function wrapper({ children }: { children: React.ReactNode }) {
  return React.createElement(SWRConfig, { value: { provider: () => new Map() } }, children);
}

function mockConfig(restrictToSessionLocation: boolean) {
  mockUseConfig.mockReturnValue({
    ...getDefaultsFromConfigSchema(configSchema),
    restrictToSessionLocation,
  } as Config);
}

function mockSessionLocation(uuid: string | undefined) {
  mockUseSession.mockReturnValue({ sessionLocation: uuid ? { uuid } : undefined } as unknown as Session);
}

describe('useLabOrders', () => {
  beforeEach(() => {
    mockUseAppContext.mockReturnValue({ dateRange: [new Date('2026-12-01'), new Date('2026-12-08')] });
    mockOpenmrsFetch.mockResolvedValue({ data: { results: orders } } as never);
  });

  it("returns every location's orders when the restriction is off", async () => {
    mockConfig(false);
    mockSessionLocation(here);

    const { result } = renderHook(() => useLabOrders({ excludeCanceled: false }), { wrapper });

    await waitFor(() => expect(result.current.labOrders).toHaveLength(3));
  });

  it("returns only the login location's orders, plus orders without a location, when restricted", async () => {
    mockConfig(true);
    mockSessionLocation(here);

    const { result } = renderHook(() => useLabOrders({ excludeCanceled: false }), { wrapper });

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.labOrders.map((order) => order.uuid)).toEqual(['order-here', 'order-no-location']);
    expect(mockOpenmrsFetch.mock.calls[0][0]).toContain('encounter:(uuid,display,location:(uuid))');
  });

  it('requests nothing until the login location is known when restricted', () => {
    mockConfig(true);
    mockSessionLocation(undefined);

    const { result } = renderHook(() => useLabOrders({ excludeCanceled: false }), { wrapper });

    expect(result.current.isLoading).toBe(true);
    expect(result.current.labOrders).toEqual([]);
    expect(mockOpenmrsFetch).not.toHaveBeenCalled();
  });
});
