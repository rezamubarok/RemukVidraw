import { describe, expect, it, vi } from 'vitest';
import {
  fallbackHashString,
  generateDeviceFingerprint,
  verifyLicenseKey,
} from '../src/services/licenseService';

describe('licenseService', () => {
  it('generates deterministic browser fingerprint hashes', async () => {
    const fp1 = await generateDeviceFingerprint();
    const fp2 = await generateDeviceFingerprint();
    expect(fp1.hash).toBe(fp2.hash);
    expect(fp1.hash.length).toBeGreaterThanOrEqual(16);
    expect(fallbackHashString('abc')).toBe(fallbackHashString('abc'));
  });

  it('sends POST with text/plain header (zero CORS preflight) and handles ACTIVATED response', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        ok: true,
        code: 'ACTIVATED',
        firstActivation: true,
        buyerName: 'Budi',
        message: 'Lisensi berhasil diaktifkan.',
      }),
    });

    const result = await verifyLicenseKey(' rmk-budi-2026 ', {
      appsScriptUrl: 'https://script.google.com/macros/s/REAL_ID/exec',
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    expect(result.ok).toBe(true);
    expect(result.buyerName).toBe('Budi');
    expect(result.session?.licenseKey).toBe('RMK-BUDI-2026');

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [, init] = mockFetch.mock.calls[0];
    expect(init.method).toBe('POST');
    expect(init.headers['Content-Type']).toBe('text/plain;charset=utf-8');
    const parsedBody = JSON.parse(init.body as string);
    expect(parsedBody.action).toBe('verify');
    expect(parsedBody.licenseKey).toBe('RMK-BUDI-2026');
    expect(parsedBody.deviceHash).toBeTruthy();
  });

  it('returns DEVICE_LOCKED when license is already bound to another browser', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        ok: false,
        code: 'DEVICE_LOCKED',
        message: 'Lisensi sudah terkunci di perangkat lain.',
      }),
    });

    const result = await verifyLicenseKey('RMK-LOCKED-1', {
      appsScriptUrl: 'https://script.google.com/macros/s/REAL_ID/exec',
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    expect(result.ok).toBe(false);
    expect(result.code).toBe('DEVICE_LOCKED');
    expect(result.session).toBeUndefined();
  });
});
