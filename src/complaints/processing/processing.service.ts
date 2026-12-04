import { PrismaService } from '../../prisma/prisma.service';
import { ClaimComplaintsDto } from './dto/claim-complaints.dto';
import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';

import { SubmitProcessingResultDto } from './dto/submit-processing-result.dto';
import { SubmitProcessingFailureDto } from './dto/submit-processing-failure.dto';

@Injectable()
export class ProcessingService {
  constructor(private readonly prisma: PrismaService) {}

  async claim(dto: ClaimComplaintsDto) {
    const workerId = dto.worker_id;
    const limit = dto.limit ?? 10;
    const leaseSeconds = dto.lease_seconds ?? 300;

    return this.prisma.$transaction(async (tx) => {
      // 1. Mark exhausted claims with expired leases as FAILED.
      await tx.$executeRaw`
        UPDATE complaints
        SET
          processing_status = 'FAILED',
          claim_token = NULL,
          claimed_by = NULL,
          claimed_at = NULL,
          lease_expires_at = NULL,
          last_processing_error = COALESCE(
            last_processing_error,
            'Processing lease expired; retry limit exceeded'
          ),
          updated_at = NOW()
        WHERE
          processing_status = 'PROCESSING'
          AND lease_expires_at <= NOW()
          AND processing_attempts >= 3
      `;

      // 2. Claim eligible complaints atomically.
      const claimed = await tx.$queryRaw<
        Array<{
          id: string;
          reference_no: string;
          customer_name: string;
          customer_contact: string | null;
          message: string;
          source_channel: string;
          claim_token: string;
          processing_attempts: number;
          lease_expires_at: Date;
        }>
      >`
        WITH candidates AS (
          SELECT id
          FROM complaints
          WHERE
            processing_status = 'RECEIVED'
            OR (
              processing_status = 'PROCESSING'
              AND lease_expires_at <= NOW()
              AND processing_attempts < 3
            )
          ORDER BY created_at, id
          LIMIT ${limit}
          FOR UPDATE SKIP LOCKED
        ),
        claimed AS (
          UPDATE complaints AS c
          SET
            processing_status = 'PROCESSING',
            claim_token = gen_random_uuid(),
            claimed_by = ${workerId},
            claimed_at = NOW(),
            lease_expires_at = NOW() + (${leaseSeconds} * INTERVAL '1 second'),
            processing_attempts = c.processing_attempts + 1,
            last_processing_error = NULL,
            updated_at = NOW()
          FROM candidates
          WHERE c.id = candidates.id
          RETURNING
            c.id,
            c.reference_no,
            c.customer_name,
            c.customer_contact,
            c.message,
            c.source_channel,
            c.claim_token,
            c.processing_attempts,
            c.lease_expires_at
        )
        SELECT * FROM claimed
        ORDER BY reference_no
      `;

      return {
        success: true,
        message: `${claimed.length} complaint(s) claimed successfully`,
        data: {
          total: claimed.length,
          complaints: claimed,
        },
      };
    });
  }

  async submitResult(dto: SubmitProcessingResultDto) {
    return this.prisma.$transaction(async (tx) => {
      // 1. Lock the complaint so concurrent result submissions
      // cannot process it simultaneously.
      const complaints = await tx.$queryRaw<
        Array<{
          id: string;
          processing_status: string;
          claim_token: string | null;
          last_completed_claim_token: string | null;
          lease_valid: boolean;
          category: string | null;
          priority: string | null;
          sentiment: string | null;
          ai_summary: string | null;
          recommended_action: string | null;
          escalation_required: boolean | null;
        }>
      >`
      SELECT
        id,
        processing_status,
        claim_token,
        last_completed_claim_token,
        (lease_expires_at > NOW()) AS lease_valid,
        category,
        priority,
        sentiment,
        ai_summary,
        recommended_action,
        escalation_required
      FROM complaints
      WHERE id = ${dto.complaint_id}::uuid
      FOR UPDATE
    `;

      const complaint = complaints[0];

      if (!complaint) {
        throw new NotFoundException('Complaint not found');
      }

      // 2. Handle duplicate submissions idempotently.
      if (complaint.last_completed_claim_token === dto.claim_token) {
        const sameResult =
          complaint.category === dto.category &&
          complaint.priority === dto.priority &&
          complaint.sentiment === dto.sentiment &&
          complaint.ai_summary === dto.summary &&
          complaint.recommended_action === dto.recommended_action &&
          complaint.escalation_required === dto.escalation_required;

        if (!sameResult) {
          throw new ConflictException(
            'This claim token was already completed with a different result',
          );
        }

        return {
          success: true,
          message: 'Processing result was already submitted',
          data: {
            complaint_id: complaint.id,
            processing_status: complaint.processing_status,
            idempotent: true,
          },
        };
      }

      // 3. Validate the active claim.
      if (
        complaint.processing_status !== 'PROCESSING' ||
        complaint.claim_token !== dto.claim_token
      ) {
        throw new ConflictException('Invalid or outdated claim token');
      }

      if (!complaint.lease_valid) {
        throw new UnprocessableEntityException(
          'Complaint processing lease has expired',
        );
      }

      // 4. Find the queue corresponding to the AI priority.
      const queues = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id
      FROM queues
      WHERE code = ${dto.priority}
        AND is_active = TRUE
      FOR SHARE
    `;

      const queue = queues[0];

      if (!queue) {
        throw new NotFoundException(
          `Active queue not found for priority ${dto.priority}`,
        );
      }

      // 5. Determine the next complaint status.
      const isCritical = dto.priority === 'CRITICAL';

      const nextStatus = isCritical ? 'AWAITING_APPROVAL' : 'ROUTED';

      // 6. Save the AI analysis and complete the claim.
      await tx.$executeRaw`
      UPDATE complaints
      SET
        category = ${dto.category},
        priority = ${dto.priority},
        sentiment = ${dto.sentiment},
        ai_summary = ${dto.summary},
        recommended_action = ${dto.recommended_action},
        escalation_required = ${dto.escalation_required},
        processing_status = ${nextStatus},
        last_completed_claim_token = claim_token,
        claim_token = NULL,
        claimed_by = NULL,
        claimed_at = NULL,
        lease_expires_at = NULL,
        last_processing_error = NULL,
        updated_at = NOW()
      WHERE id = ${dto.complaint_id}::uuid
    `;

      // 7. Close any previous current queue assignment.
      await tx.$executeRaw`
      UPDATE complaint_queue_entries
      SET
        is_current = FALSE,
        closed_at = NOW()
      WHERE
        complaint_id = ${dto.complaint_id}::uuid
        AND is_current = TRUE
    `;

      // 8. Assign the complaint to its priority queue.
      await tx.$executeRaw`
      INSERT INTO complaint_queue_entries (
        complaint_id,
        queue_id,
        assigned_by,
        is_current,
        notes
      )
      VALUES (
        ${dto.complaint_id}::uuid,
        ${queue.id}::uuid,
        'AI',
        TRUE,
        ${`Assigned automatically based on AI priority: ${dto.priority}`}
      )
    `;

      // 9. Critical complaints require human approval.
      if (isCritical) {
        await tx.$executeRaw`
        INSERT INTO complaint_approvals (
          complaint_id,
          approval_status
        )
        VALUES (
          ${dto.complaint_id}::uuid,
          'PENDING'
        )
      `;
      }

      return {
        success: true,
        message: isCritical
          ? 'Complaint processed and sent for human approval'
          : 'Complaint processed and routed successfully',
        data: {
          complaint_id: dto.complaint_id,
          priority: dto.priority,
          processing_status: nextStatus,
          queue_code: dto.priority,
          approval_required: isCritical,
          idempotent: false,
        },
      };
    });
  }

  async submitFailure(dto: SubmitProcessingFailureDto) {
    return this.prisma.$transaction(async (tx) => {
      const complaints = await tx.$queryRaw<
        Array<{
          id: string;
          processing_status: string;
          claim_token: string | null;
          processing_attempts: number;
          lease_expires_at: Date | null;
        }>
      >`
      SELECT
        id,
        processing_status,
        claim_token,
        processing_attempts,
        lease_expires_at
      FROM complaints
      WHERE id = ${dto.complaint_id}::uuid
      FOR UPDATE
    `;

      const complaint = complaints[0];

      if (!complaint) {
        throw new NotFoundException('Complaint not found');
      }

      if (complaint.processing_status !== 'PROCESSING') {
        throw new ConflictException(
          'Complaint is not currently being processed',
        );
      }

      if (complaint.claim_token !== dto.claim_token) {
        throw new ConflictException('Invalid claim token for this complaint');
      }

      if (
        !complaint.lease_expires_at ||
        complaint.lease_expires_at <= new Date()
      ) {
        throw new ConflictException('Processing claim has expired');
      }

      if (complaint.processing_attempts < 1) {
        throw new UnprocessableEntityException(
          'Invalid processing attempt count',
        );
      }

      const nextStatus =
        complaint.processing_attempts >= 3 ? 'FAILED' : 'RECEIVED';

      await tx.$executeRaw`
      UPDATE complaints
      SET
        processing_status = ${nextStatus},
        last_processing_error = ${dto.error_message},
        claim_token = NULL,
        claimed_by = NULL,
        claimed_at = NULL,
        lease_expires_at = NULL,
        updated_at = NOW()
      WHERE id = ${dto.complaint_id}::uuid
    `;

      return {
        success: true,
        message:
          nextStatus === 'FAILED'
            ? 'Complaint marked as failed after reaching the retry limit'
            : 'Processing failure recorded; complaint returned for retry',
        data: {
          complaint_id: complaint.id,
          processing_status: nextStatus,
          processing_attempts: complaint.processing_attempts,
          retry_allowed: nextStatus === 'RECEIVED',
          last_processing_error: dto.error_message,
        },
      };
    });
  }
}
