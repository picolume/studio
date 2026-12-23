import type { Show } from './model';

/**
 * Joins the show's roster with what Studio knows about receivers: those
 * plugged in now, and the ledger of receivers seen before.
 *
 * A receiver is "current" when the show.bin it holds has the same hash as the
 * show compiled right now. A connected receiver is the source of truth; the
 * ledger only fills in props that are not plugged in.
 */

import { RECEIVER_FORMAT, formatOf, type WireShow } from './compile';

/** What a show file asks of a receiver. */
export interface Needs {
  format: number;
  features?: readonly string[];
}
/** A show without custom looks, which every receiver since 0.3.0 plays. */
const exported: Needs = { format: RECEIVER_FORMAT };
export const needsOf = (wire: WireShow): Needs => ({ format: formatOf(wire) });

const versions = (r: ReceiverInfo) => r.formats ?? (r.format ? [r.format] : []);
/** What a receiver declares, such as "v5, v7". */
export const declared = (r: ReceiverInfo) =>
  [
    versions(r)
      .map((n) => 'v' + n)
      .join(', '),
    ...(r.features ?? []),
  ]
    .filter(Boolean)
    .join(' · ');

// Only a version or feature that firmware names counts. A higher version alone
// promises neither v5 playback nor any particular layered effect.
export function receiverIssue(r: ReceiverInfo, needs = exported): string | null {
  if (r.mode !== 'upload') return 'Reconnect in upload mode';
  if (r.idSource !== 'device' || r.propId == null || !r.board) return 'Receiver identity unconfirmed';
  if (!r.firmware) return 'Firmware version missing';
  if (!r.format) return 'Show format unconfirmed';
  if (!versions(r).includes(needs.format)) return 'Needs a firmware update to play this show';
  const missing = needs.features?.find((f) => !r.features?.includes(f));
  return missing ? 'Does not play ' + missing : null;
}

export function compatible(r: ReceiverInfo, needs = exported) {
  return receiverIssue(r, needs) === null;
}
export interface LightRequest {
  pattern: number;
  total: number;
  type: number;
  order: number;
  cap: number;
  offset: number;
  count: number;
  color: string;
}
export interface ReceiverInfo {
  format?: number;
  /** Every show file version and extra feature the firmware says it plays. */
  formats?: number[] | null;
  features?: string[] | null;
  board?: string;
  testPort?: string;
  drive: string;
  mode: 'upload' | 'bootloader';
  propId: number | null;
  /** "device" when firmware reported the prop ID, "studio" when Studio tagged it. */
  idSource: string;
  firmware: string;
  showHash: string;
  showSize: number;
}

export interface ReceiverRecord {
  propId: number;
  showHash: string;
  firmware: string;
  lastSeen: string;
  uploadedAt?: string;
}

export interface ReceiverScan {
  bundle?: { version: string; sha256: string } | null;
  receivers: ReceiverInfo[];
  serialPorts: { name: string }[];
  known: ReceiverRecord[];
}

export type PropStatus = 'current' | 'outdated' | 'empty' | 'unknown';

export interface PropRow {
  propId: number;
  performer: string | null;
  sectionColor: string | null;
  profile: string | null;
  inShow: boolean;
  connected: boolean;
  drive: string | null;
  status: PropStatus;
  /** True when the status comes from the ledger rather than a connected receiver. */
  fromLedger: boolean;
  firmware: string;
  lastSeen: string | null;
}

export interface Fleet {
  rows: PropRow[];
  /** Connected receivers in upload mode with no prop ID yet. */
  untagged: ReceiverInfo[];
  bootloader: ReceiverInfo[];
  /** Prop IDs claimed by more than one connected receiver. */
  duplicateProps: number[];
  connectedCount: number;
  connectedCurrent: number;
  showCurrent: number;
  showTotal: number;
}

function statusOf(hash: string, current: string | null): PropStatus {
  if (!hash) return 'empty';
  if (!current) return 'unknown';
  return hash === current ? 'current' : 'outdated';
}

export function buildFleet(show: Show, scan: ReceiverScan | null, currentHash: string | null): Fleet {
  const receivers = scan?.receivers ?? [];
  const uploadMode = receivers.filter((r) => r.mode === 'upload');
  const byProp = new Map<number, ReceiverInfo[]>();
  for (const r of uploadMode) if (r.propId != null) byProp.set(r.propId, [...(byProp.get(r.propId) ?? []), r]);
  const ledger = new Map((scan?.known ?? []).map((k) => [k.propId, k]));
  const sections = new Map(show.sections.map((s) => [s.id, s]));
  const profiles = new Map(show.profiles.map((p) => [p.id, p]));

  const rows: PropRow[] = [];
  const seen = new Set<number>();
  const pushRow = (propId: number, base: Pick<PropRow, 'performer' | 'sectionColor' | 'profile' | 'inShow'>) => {
    seen.add(propId);
    const live = byProp.get(propId)?.[0];
    const rec = ledger.get(propId);
    if (live) {
      rows.push({
        ...base,
        propId,
        connected: true,
        drive: live.drive,
        status: statusOf(live.showHash, currentHash),
        fromLedger: false,
        firmware: live.firmware,
        lastSeen: null,
      });
    } else if (rec) {
      rows.push({
        ...base,
        propId,
        connected: false,
        drive: null,
        status: statusOf(rec.showHash, currentHash),
        fromLedger: true,
        firmware: rec.firmware,
        lastSeen: rec.lastSeen,
      });
    } else {
      rows.push({
        ...base,
        propId,
        connected: false,
        drive: null,
        status: 'unknown',
        fromLedger: false,
        firmware: '',
        lastSeen: null,
      });
    }
  };

  for (const p of show.performers) {
    if (p.propId == null || seen.has(p.propId)) continue;
    const sec = p.sectionId ? sections.get(p.sectionId) : undefined;
    pushRow(p.propId, {
      performer: p.label,
      sectionColor: sec?.color ?? null,
      profile: p.profileId ? (profiles.get(p.profileId)?.name ?? null) : null,
      inShow: true,
    });
  }
  for (const id of [...byProp.keys(), ...ledger.keys()]) {
    if (!seen.has(id)) pushRow(id, { performer: null, sectionColor: null, profile: null, inShow: false });
  }
  rows.sort((a, b) => a.propId - b.propId);

  const inShow = rows.filter((r) => r.inShow);
  return {
    rows,
    untagged: uploadMode.filter((r) => r.propId == null),
    bootloader: receivers.filter((r) => r.mode === 'bootloader'),
    duplicateProps: [...byProp].filter(([, list]) => list.length > 1).map(([id]) => id),
    connectedCount: uploadMode.length,
    connectedCurrent: currentHash ? uploadMode.filter((r) => r.showHash === currentHash).length : 0,
    showCurrent: inShow.filter((r) => r.status === 'current').length,
    showTotal: inShow.length,
  };
}
