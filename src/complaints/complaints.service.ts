import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateComplaintDto } from './dto/create-complaint.dto';
import { ListQueueComplaintsDto } from './dto/list-queue-complaints.dto';

@Injectable()
export class ComplaintsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateComplaintDto) {
    const complaint = await this.prisma.complaints.create({
      data: {
        customer_name: dto.customer_name,
        customer_contact: dto.customer_contact,
        message: dto.message,
        source_channel: dto.source_channel,
      },
      select: {
        id: true,
        reference_no: true,
        customer_name: true,
        customer_contact: true,
        message: true,
        source_channel: true,
        processing_status: true,
        created_at: true,
      },
    });

    return {
      success: true,
      message: 'Complaint submitted successfully',
      data: complaint,
    };
  }

  async getDetails(complaintId: string) {
    return this.prisma.$transaction(async (tx) => {
      const complaints = await tx.$queryRaw<
        Array<{
          id: string;
          reference_no: string;
          customer_name: string;
          customer_contact: string | null;
          message: string;
          source_channel: string;
          category: string | null;
          priority: string | null;
          sentiment: string | null;
          ai_summary: string | null;
          recommended_action: string | null;
          escalation_required: boolean | null;
          processing_status: string;
          processing_attempts: number;
          last_processing_error: string | null;
          created_at: Date;
          updated_at: Date;
        }>
      >`
      SELECT
        id,
        reference_no,
        customer_name,
        customer_contact,
        message,
        source_channel,
        category,
        priority,
        sentiment,
        ai_summary,
        recommended_action,
        escalation_required,
        processing_status,
        processing_attempts,
        last_processing_error,
        created_at,
        updated_at
      FROM complaints
      WHERE id = ${complaintId}::uuid
    `;

      const complaint = complaints[0];

      if (!complaint) {
        throw new NotFoundException('Complaint not found');
      }

      const queueHistory = await tx.$queryRaw<
        Array<{
          id: string;
          queue_code: string;
          queue_name: string;
          assigned_by: string;
          is_current: boolean;
          notes: string | null;
          assigned_at: Date;
          closed_at: Date | null;
        }>
      >`
      SELECT
        qe.id,
        q.code AS queue_code,
        q.name AS queue_name,
        qe.assigned_by,
        qe.is_current,
        qe.notes,
        qe.assigned_at,
        qe.closed_at
      FROM complaint_queue_entries qe
      INNER JOIN queues q ON q.id = qe.queue_id
      WHERE qe.complaint_id = ${complaintId}::uuid
      ORDER BY qe.assigned_at DESC
    `;

      const approvals = await tx.$queryRaw<
        Array<{
          id: string;
          approval_status: string;
          reviewer: string | null;
          comments: string | null;
          reviewed_at: Date | null;
          created_at: Date;
        }>
      >`
      SELECT
        id,
        approval_status,
        reviewer,
        comments,
        reviewed_at,
        created_at
      FROM complaint_approvals
      WHERE complaint_id = ${complaintId}::uuid
      ORDER BY created_at DESC
    `;

      return {
        success: true,
        message: 'Complaint details retrieved successfully',
        data: {
          complaint,
          queue_history: queueHistory,
          approval_history: approvals,
        },
      };
    });
  }

  async listQueueComplaints(dto: ListQueueComplaintsDto) {
    const page = dto.page ?? 1;
    const limit = dto.limit ?? 20;
    const skip = (page - 1) * limit;

    const queue = await this.prisma.queues.findUnique({
      where: {
        code: dto.queue_code,
      },
      select: {
        id: true,
        code: true,
        name: true,
      },
    });

    if (!queue) {
      throw new NotFoundException('Queue not found');
    }

    const where = {
      queue_id: queue.id,
      is_current: true,
    };

    const [entries, total] = await this.prisma.$transaction([
      this.prisma.complaint_queue_entries.findMany({
        where,
        include: {
          complaints: {
            select: {
              id: true,
              reference_no: true,
              customer_name: true,
              customer_contact: true,
              message: true,
              source_channel: true,
              category: true,
              priority: true,
              sentiment: true,
              ai_summary: true,
              recommended_action: true,
              escalation_required: true,
              processing_status: true,
              created_at: true,
            },
          },
        },
        orderBy: {
          assigned_at: 'desc',
        },
        skip,
        take: limit,
      }),
      this.prisma.complaint_queue_entries.count({
        where,
      }),
    ]);

    return {
      success: true,
      message: 'Queue complaints retrieved successfully',
      data: {
        queue,
        complaints: entries.map((entry) => ({
          queue_entry_id: entry.id,
          assigned_by: entry.assigned_by,
          assigned_at: entry.assigned_at,
          notes: entry.notes,
          complaint: entry.complaints,
        })),
        pagination: {
          page,
          limit,
          total,
          total_pages: Math.ceil(total / limit),
        },
      },
    };
  }
}
