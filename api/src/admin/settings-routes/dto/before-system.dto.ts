import { IsIn, IsString, Matches, MaxLength } from 'class-validator';

import { IsStorableText } from '../../../common/text/is-storable-text';

/** Reopening the setting of counts before the system needs a reason (decision 0521). */
export class ReopenBeforeSystemDto {
  /**
   * Non-blank, as every reason that reaches `audit_log.reason` is: `@Matches(/\S/)` refuses
   * `" "`, which `@MinLength(1)` would let through.
   */
  @IsString()
  @Matches(/\S/, { message: 'reason must not be blank' })
  @MaxLength(500)
  @IsStorableText()
  reason!: string;
}

/** Who may change a count already set: the Admin alone, or with Network Admins (decision 0521). */
export class BeforeSystemChangesByDto {
  @IsIn(['ADMIN', 'ADMIN_AND_NETWORK_ADMINS'])
  changes_by!: 'ADMIN' | 'ADMIN_AND_NETWORK_ADMINS';
}
