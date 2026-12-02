import { authenticatedRequest } from '@/lib/session';

/** The Admin's Settings tab (SKILL.md section 7, decision 0425). */
export interface ChurchSettings {
  cell_attention_months: number;
  initial_encoding_open: boolean;
  /** The first Sunday the DCC calendar covers; shown, never changed here. */
  dcc_calendar_start: string | null;
  /** The last Sunday the DCC calendar has been generated to. */
  dcc_calendar_through: string | null;
  /** The verse under Record's welcome; both null where none is shown. */
  record_verse: RecordVerse;
  /** Whether a count of attendance before the system may be set (decision 0521). */
  before_system_open: boolean;
  /** Who may change a count already set (decision 0521). */
  before_system_changes_by: BeforeSystemChangesBy;
}

/** The Admin alone, or the Admin and Network Admins in their own Network (decision 0521). */
export type BeforeSystemChangesBy = 'ADMIN' | 'ADMIN_AND_NETWORK_ADMINS';

/** The verse an administrator sets for Record (decision 0425). */
export interface RecordVerse {
  text: string | null;
  reference: string | null;
}

/** Any signed-in account reads it, because Record shows it to everyone. */
export function getRecordVerse(signal?: AbortSignal): Promise<RecordVerse> {
  return authenticatedRequest<RecordVerse>('/api/v1/settings/record-verse', { signal });
}

export function setRecordVerse(verse: RecordVerse, idempotencyKey: string): Promise<ChurchSettings> {
  return authenticatedRequest<ChurchSettings>('/api/v1/settings/record-verse', {
    method: 'PUT',
    body: verse,
    idempotencyKey,
  });
}

export function getSettings(signal?: AbortSignal): Promise<ChurchSettings> {
  return authenticatedRequest<ChurchSettings>('/api/v1/settings', { signal });
}

export function setCellAttentionMonths(
  months: number,
  idempotencyKey: string,
): Promise<ChurchSettings> {
  return authenticatedRequest<ChurchSettings>('/api/v1/settings/cell-attention-months', {
    method: 'PATCH',
    body: { months },
    idempotencyKey,
  });
}

export function closeInitialEncoding(idempotencyKey: string): Promise<ChurchSettings> {
  return authenticatedRequest<ChurchSettings>('/api/v1/settings/initial-encoding/close', {
    method: 'POST',
    body: {},
    idempotencyKey,
  });
}

/** Closes the setting of counts before the system; the Admin may reopen it (decision 0521). */
export function closeBeforeSystem(idempotencyKey: string): Promise<ChurchSettings> {
  return authenticatedRequest<ChurchSettings>('/api/v1/settings/before-the-system/close', {
    method: 'POST',
    idempotencyKey,
  });
}

/** Reopens it, with the reason, which the Audit Log keeps (decision 0521). */
export function reopenBeforeSystem(reason: string, idempotencyKey: string): Promise<ChurchSettings> {
  return authenticatedRequest<ChurchSettings>('/api/v1/settings/before-the-system/reopen', {
    method: 'POST',
    body: { reason },
    idempotencyKey,
  });
}

/** Who may change a count already set (decision 0521). */
export function setBeforeSystemChangesBy(
  changesBy: BeforeSystemChangesBy,
  idempotencyKey: string,
): Promise<ChurchSettings> {
  return authenticatedRequest<ChurchSettings>('/api/v1/settings/before-the-system/changes-by', {
    method: 'PATCH',
    body: { changes_by: changesBy },
    idempotencyKey,
  });
}
