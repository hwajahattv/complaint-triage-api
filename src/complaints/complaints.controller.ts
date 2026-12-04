import { Body, Controller, Post } from '@nestjs/common';
import { ComplaintsService } from './complaints.service';
import { CreateComplaintDto } from './dto/create-complaint.dto';
import { GetComplaintDetailsDto } from './dto/get-complaint-details.dto';
import { ListQueueComplaintsDto } from './dto/list-queue-complaints.dto';

@Controller('complaints')
export class ComplaintsController {
  constructor(private readonly complaintsService: ComplaintsService) {}

  @Post()
  async create(@Body() dto: CreateComplaintDto) {
    return this.complaintsService.create(dto);
  }

  @Post('details')
  async getDetails(@Body() dto: GetComplaintDetailsDto) {
    return this.complaintsService.getDetails(dto.complaint_id);
  }

  @Post('queues/list')
  async listQueueComplaints(@Body() dto: ListQueueComplaintsDto) {
    return this.complaintsService.listQueueComplaints(dto);
  }
}
