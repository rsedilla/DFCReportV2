import { IsInt, IsString, Matches, Max, MaxLength, Min } from 'class-validator';

import { IsStorableText } from '../../common/text/is-storable-text';

/**
 * `PUT /api/v1/people/{id}/before-the-system` (decision 0521): how many DCC Sundays and Cell
 * Group meetings a person attended before the system, each 0 to 5, shown as None, VIP, 2nd Timer,
 * 3rd Timer, 4th Timer and Regular (decision 0522),
 * with the reason, which is required every time.
 */
export class SetBeforeSystemDto {
  @IsInt({ message: 'dcc_count must be a whole number' })
  @Min(0, { message: 'dcc_count must be 0 to 5' })
  @Max(5, { message: 'dcc_count must be 0 to 5' })
  dcc_count!: number;

  @IsInt({ message: 'cell_count must be a whole number' })
  @Min(0, { message: 'cell_count must be 0 to 5' })
  @Max(5, { message: 'cell_count must be 0 to 5' })
  cell_count!: number;

  /** Non-blank, as every reason reaching `audit_log.reason` is. */
  @IsString()
  @Matches(/\S/, { message: 'reason must not be blank' })
  @MaxLength(500)
  @IsStorableText()
  reason!: string;

  /** How many counts the client saw saved for this record, 0 where none had been. */
  @IsInt()
  @Min(0)
  version!: number;
}
