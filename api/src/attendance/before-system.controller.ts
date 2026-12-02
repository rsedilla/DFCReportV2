import { Body, Controller, Get, Param, Put } from '@nestjs/common';

import { RequiresCapability } from '../auth/authorization/authorization.decorators';
import { type Actor } from '../auth/authorization/authorization.service';
import { Capability } from '../auth/authorization/capabilities';
import { CurrentActor } from '../auth/current-actor.decorator';
import {
  CurrentIdempotency,
  type CurrentClaim,
} from '../common/idempotency/current-idempotency.decorator';

import { BeforeSystemService, type BeforeSystemView } from './before-system.service';
import { SetBeforeSystemDto } from './dto/before-system.dto';

/**
 * Attendance before the system (SKILL.md sections 9 and 12, decision 0521).
 *
 * **The count is read and set under `dcc.take_attendance` against the person**, which the
 * Admin holds over the church and a Network Admin over their Network; the service then
 * requires one of those two roles, and a Network Admin's reach under `cell.take_attendance`
 * too. **A person's Cell stage is read under `cell.view_subtree`**, as their current Cell is
 * (decision 0248), and names no period, so it asks about now.
 */
@Controller()
export class BeforeSystemController {
  constructor(private readonly beforeSystem: BeforeSystemService) {}

  @Get('people/:id/before-the-system')
  @RequiresCapability(Capability.DccTakeAttendance, { kind: 'person', from: 'params.id' })
  async read(
    @Param('id') personId: string,
    @CurrentActor() actor: Actor,
  ): Promise<BeforeSystemView> {
    return this.beforeSystem.read(actor, personId);
  }

  @Put('people/:id/before-the-system')
  @RequiresCapability(Capability.DccTakeAttendance, { kind: 'person', from: 'params.id' })
  async set(
    @Param('id') personId: string,
    @Body() body: SetBeforeSystemDto,
    @CurrentActor() actor: Actor,
    @CurrentIdempotency() claim: CurrentClaim,
  ): Promise<BeforeSystemView> {
    return this.beforeSystem.set(
      actor,
      personId,
      {
        dcc_count: body.dcc_count,
        cell_count: body.cell_count,
        reason: body.reason.trim(),
        version: body.version,
      },
      claim,
    );
  }

  @Get('cells/people/:id/attendance')
  @RequiresCapability(Capability.CellViewSubtree, { kind: 'person', from: 'params.id' })
  async cellStage(@Param('id') personId: string): Promise<Record<string, unknown>> {
    return this.beforeSystem.cellStage(personId);
  }
}
