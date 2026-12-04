import { PrismaService } from '../../prisma/prisma.service';
import { ListPendingApprovalsDto } from './dto/list-pending-approvals.dto';
import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { SubmitApprovalDecisionDto } from './dto/submit-approval-decision.dto';
@Injectable()
export class ApprovalsService {
  constructor(private readonly prisma: PrismaService) {}

  async listPending(dto: ListPendingApprovalsDto) {
    const page = dto.page ?? 1;
    const limit = dto.limit ?? 20;
    const skip = (page - 1) * limit;

    const [approvals, total] = await this.prisma.$transaction([
      this.prisma.complaint_approvals.findMany({
        where: {
          approval_status: 'PENDING',
        },
        include: {
          complaints: {
            select: {
              id: true,
              reference_no: true,
              customer_name: true,
              customer_contact: true,
              message: true,
              category: true,
              priority: true,
              sentiment: true,
              ai_summary: true,
              recommended_action: true,
              escalation_required: true,
              created_at: true,
            },
          },
        },
        orderBy: {
          created_at: 'asc',
        },
        skip,
        take: limit,
      }),

      this.prisma.complaint_approvals.count({
        where: {
          approval_status: 'PENDING',
        },
      }),
    ]);

    return {
      success: true,
      message: 'Pending approvals retrieved successfully',
      data: {
        approvals,
        pagination: {
          page,
          limit,
          total,
          total_pages: Math.ceil(total / limit),
        },
      },
    };
  }

  async submitDecision(dto: SubmitApprovalDecisionDto) {
    return this.prisma.$transaction(async (tx) => {
      // 1. Lock the approval record.
      const approvals = await tx.$queryRaw<
        Array<{
          id: string;
          complaint_id: string;
          approval_status: string;
        }>
      >`
      SELECT
        id,
        complaint_id,
        approval_status
      FROM complaint_approvals
      WHERE complaint_id = ${dto.complaint_id}::uuid
      FOR UPDATE
    `;

      const approval = approvals[0];

      if (!approval) {
        throw new NotFoundException('Approval record not found');
      }

      // 2. Prevent duplicate decisions.
      if (approval.approval_status !== 'PENDING') {
        throw new ConflictException('This approval has already been processed');
      }

      // Verify that the complaint is awaiting approval.
      const complaints = await tx.$queryRaw<
        Array<{ processing_status: string }>
      >`
  SELECT processing_status
  FROM complaints
  WHERE id = ${dto.complaint_id}::uuid
  FOR UPDATE
`;

      const complaint = complaints[0];

      if (!complaint) {
        throw new NotFoundException('Complaint not found');
      }

      if (complaint.processing_status !== 'AWAITING_APPROVAL') {
        throw new ConflictException('Complaint is not awaiting approval');
      }

      // 3. Update approval record.
      await tx.$executeRaw`
      UPDATE complaint_approvals
      SET
        approval_status = ${dto.decision},
        reviewer = ${dto.reviewer},
        comments = ${dto.comments ?? null},
        reviewed_at = NOW()
      WHERE id = ${approval.id}::uuid
    `;

      // 4. Update complaint status.
      const nextStatus = dto.decision === 'APPROVED' ? 'ROUTED' : 'REJECTED';

      await tx.$executeRaw`
      UPDATE complaints
      SET
        processing_status = ${nextStatus},
        updated_at = NOW()
      WHERE id = ${dto.complaint_id}::uuid
        AND processing_status = 'AWAITING_APPROVAL'
    `;

      // 5. Rejection closes the current queue assignment.
      if (dto.decision === 'REJECTED') {
        await tx.$executeRaw`
        UPDATE complaint_queue_entries
        SET
          is_current = FALSE,
          closed_at = NOW()
        WHERE
          complaint_id = ${dto.complaint_id}::uuid
          AND is_current = TRUE
      `;
      }

      return {
        success: true,
        message:
          dto.decision === 'APPROVED'
            ? 'Complaint approval granted successfully'
            : 'Complaint rejected successfully',
        data: {
          complaint_id: dto.complaint_id,
          approval_status: dto.decision,
          processing_status: nextStatus,
          reviewer: dto.reviewer,
        },
      };
    });
  }
}
