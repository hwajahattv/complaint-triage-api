import { Body, Controller, Post } from '@nestjs/common';
import { ApprovalsService } from './approvals.service';
import { ListPendingApprovalsDto } from './dto/list-pending-approvals.dto';
import { SubmitApprovalDecisionDto } from './dto/submit-approval-decision.dto';

@Controller('complaints/approvals')
export class ApprovalsController {
  constructor(private readonly approvalsService: ApprovalsService) {}

  @Post('pending')
  async listPending(@Body() dto: ListPendingApprovalsDto) {
    return this.approvalsService.listPending(dto);
  }

  @Post('decision')
  async submitDecision(@Body() dto: SubmitApprovalDecisionDto) {
    return this.approvalsService.submitDecision(dto);
  }
}
