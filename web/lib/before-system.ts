import { type DccClassification } from '@/lib/dcc';
import { authenticatedRequest } from '@/lib/session';

/**
 * Attendance before the system (SKILL.md sections 9 and 12, decision 0521): how many DCC
 * Sundays and Cell Group meetings a person attended before their attendance was recorded
 * here, set by the Admin or a Network Admin with a reason.
 */
export interface BeforeSystem {
  person_id: string;
  /** 0 to 5, each shown as the stage it gives on its own, 5 being "Regular" (decision 0522). */
  dcc_count: number;
  cell_count: number;
  /** Who set the count in force, when and why; null before anybody has. */
  set: { by: { person_id: string | null; name: string }; at: string; reason: string } | null;
  /** Sent back with a change, so one saved meanwhile is not overwritten. */
  version: number;
  /** Whether counts may be set at all now. */
  open: boolean;
  /** Whether this reader may save one now. */
  may_change: boolean;
}

/** The count, read by the Admin and a Network Admin alone; anybody else is refused. */
export function getBeforeSystem(personId: string, signal?: AbortSignal): Promise<BeforeSystem> {
  return authenticatedRequest<BeforeSystem>(
    `/api/v1/people/${encodeURIComponent(personId)}/before-the-system`,
    { signal },
  );
}

export function saveBeforeSystem(
  personId: string,
  body: { dcc_count: number; cell_count: number; reason: string; version: number },
  idempotencyKey: string,
): Promise<BeforeSystem> {
  return authenticatedRequest<BeforeSystem>(
    `/api/v1/people/${encodeURIComponent(personId)}/before-the-system`,
    { method: 'PUT', body, idempotencyKey },
  );
}

/** One person's Cell stage: the meetings recorded here and the count before (decision 0521). */
export interface PersonCellStage {
  person_id: string;
  attended: number;
  before_system: number;
  classification: DccClassification | null;
}

export function getPersonCellStage(personId: string, signal?: AbortSignal): Promise<PersonCellStage> {
  return authenticatedRequest<PersonCellStage>(
    `/api/v1/cells/people/${encodeURIComponent(personId)}/attendance`,
    { signal },
  );
}

/**
 * "None", then each count named for the stage it gives on its own: "VIP", "2nd Timer",
 * "3rd Timer", "4th Timer", "Regular", as the dialog offers them (decision 0522).
 */
export function beforeCountLabel(count: number): string {
  if (count <= 0) return 'None';
  if (count === 1) return 'VIP';
  if (count === 2) return '2nd Timer';
  if (count === 3) return '3rd Timer';
  if (count === 4) return '4th Timer';
  return 'Regular';
}

/** The count in a sentence: "4 before the system", "Regular before the system". */
export function beforeCountInLine(count: number): string {
  return count >= 5 ? 'Regular' : String(count);
}

/** Section 9's and 12's ladder, as the server applies it: none before the first. */
export function stageFor(total: number): DccClassification | null {
  if (total <= 0) return null;
  if (total === 1) return 'VIP';
  if (total === 2) return '2ND_TIMER';
  if (total === 3) return '3RD_TIMER';
  if (total === 4) return '4TH_TIMER';
  return 'REGULAR';
}

/**
 * The line under a stage: "2 Sundays attended here, and 4 before the system", or
 * the recorded count alone where there is none before (decision 0521).
 */
export function attendedLine(attended: number, before: number, one: string, many: string): string {
  const here =
    attended === 0 && before === 0
      ? `No ${many} attended yet`
      : `${attended} ${attended === 1 ? one : many} attended${before > 0 ? ' here' : ''}`;
  return before > 0 ? `${here}, and ${beforeCountInLine(before)} before the system` : here;
}
