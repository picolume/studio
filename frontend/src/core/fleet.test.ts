import { describe, expect, it } from 'vitest';
import { compatible, declared, receiverIssue, buildFleet, type ReceiverScan } from './fleet';
import { sampleShow } from './sample';

const show = sampleShow();
const rec = (over: Partial<ReceiverScan['receivers'][number]>) => ({
  drive: 'E:/',
  mode: 'upload' as const,
  propId: null,
  idSource: '',
  firmware: '',
  showHash: '',
  showSize: 0,
  ...over,
});

describe('buildFleet', () => {
  it('checks live v5 device identity before offering upload', () => {
    const live = rec({ propId: 1, board: '0123456789ABCDEF', format: 5, firmware: '0.3.0', idSource: 'device' });
    expect(compatible(live)).toBe(true);
    expect(receiverIssue({ ...live, format: 6 })).toMatch(/firmware update/);
    expect(receiverIssue({ ...live, format: 0 })).toBe('Show format unconfirmed');
    expect(receiverIssue({ ...live, firmware: '' })).toBe('Firmware version missing');
    expect(receiverIssue({ ...live, idSource: 'studio' })).toBe('Receiver identity unconfirmed');
    for (const patch of [
      { format: 4 },
      { firmware: '' },
      { board: '' },
      { propId: null },
      { idSource: 'studio' },
      { mode: 'bootloader' as const },
    ]) {
      expect(compatible({ ...live, ...patch })).toBe(false);
    }
  });
  it('trusts only the versions and features a receiver names', () => {
    const live = rec({ propId: 1, board: '0123456789ABCDEF', format: 5, firmware: '0.4.0', idSource: 'device' });
    const both = { ...live, formats: [5, 7], features: ['L1'] };
    const layered = { format: 7, features: ['L1'] };
    expect(receiverIssue(both)).toBeNull();
    expect(receiverIssue(both, layered)).toBeNull();
    expect(receiverIssue({ ...both, formats: [7], format: 7 })).toMatch(/firmware update/);
    expect(receiverIssue({ ...both, features: null }, layered)).toBe('Does not play L1');
    expect(receiverIssue({ ...both, features: ['L2'] }, layered)).toBe('Does not play L1');
    // Receiver 0.3.0 names one version and nothing else.
    expect(receiverIssue(live, layered)).toBe('Needs a firmware update to play this show');
    expect(receiverIssue({ ...live, formats: null, features: null })).toBeNull();
    expect([declared(live), declared(both), declared({ ...live, format: 0 })]).toEqual(['v5', 'v5, v7 · L1', '']);
  });
  it('lists every prop in the show as unknown when nothing is known', () => {
    const f = buildFleet(show, null, 'h1');
    expect(f.rows).toHaveLength(40);
    expect(f.rows.every((r) => r.status === 'unknown' && r.inShow)).toBe(true);
    expect(f.showTotal).toBe(40);
  });

  it('compares connected receivers with the current show', () => {
    const scan: ReceiverScan = {
      receivers: [
        rec({ drive: 'E:/', propId: 1, showHash: 'h1', firmware: '0.2.0' }),
        rec({ drive: 'F:/', propId: 2, showHash: 'old' }),
        rec({ drive: 'G:/', propId: 3, showHash: '' }),
        rec({ drive: 'H:/' }),
        rec({ drive: 'I:/', mode: 'bootloader' }),
      ],
      serialPorts: [],
      known: [{ propId: 4, showHash: 'h1', firmware: '0.1.0', lastSeen: '2026-11-01T10:00:00Z' }],
    };
    const f = buildFleet(show, scan, 'h1');
    const by = (id: number) => f.rows.find((r) => r.propId === id)!;
    expect([by(1).status, by(2).status, by(3).status]).toEqual(['current', 'outdated', 'empty']);
    expect(by(1)).toMatchObject({ connected: true, drive: 'E:/', performer: 'B1', firmware: '0.2.0' });
    expect(by(4)).toMatchObject({
      connected: false,
      fromLedger: true,
      status: 'current',
      lastSeen: '2026-11-01T10:00:00Z',
    });
    expect(f.untagged.map((r) => r.drive)).toEqual(['H:/']);
    expect(f.bootloader).toHaveLength(1);
    expect(f.connectedCount).toBe(4);
    expect(f.connectedCurrent).toBe(1);
    expect(f.showCurrent).toBe(2);
  });

  it('prefers a connected receiver over the ledger and shows props outside the show', () => {
    const scan: ReceiverScan = {
      receivers: [rec({ propId: 5, showHash: 'h1' }), rec({ drive: 'F:/', propId: 200, showHash: 'x' })],
      serialPorts: [],
      known: [{ propId: 5, showHash: 'stale', firmware: '', lastSeen: '2026-10-01T00:00:00Z' }],
    };
    const f = buildFleet(show, scan, 'h1');
    expect(f.rows.find((r) => r.propId === 5)).toMatchObject({ status: 'current', fromLedger: false });
    expect(f.rows.find((r) => r.propId === 200)).toMatchObject({
      inShow: false,
      performer: null,
      status: 'outdated',
    });
  });

  it('flags two receivers claiming the same prop', () => {
    const scan: ReceiverScan = {
      receivers: [rec({ propId: 7 }), rec({ drive: 'F:/', propId: 7 })],
      serialPorts: [],
      known: [],
    };
    expect(buildFleet(show, scan, 'h1').duplicateProps).toEqual([7]);
  });

  it('reports unknown rather than outdated while the current hash is not known', () => {
    const scan: ReceiverScan = { receivers: [rec({ propId: 1, showHash: 'h1' })], serialPorts: [], known: [] };
    expect(buildFleet(show, scan, null).rows[0]!.status).toBe('unknown');
  });
});
