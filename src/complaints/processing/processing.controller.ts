import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { ProcessingService } from './processing.service';
import { ClaimComplaintsDto } from './dto/claim-complaints.dto';
import { SubmitProcessingResultDto } from './dto/submit-processing-result.dto';
import { SubmitProcessingFailureDto } from './dto/submit-processing-failure.dto';
import { ApiKeyGuard } from 'src/common/guards/api-key.guard';

@Controller('complaints/processing')
@UseGuards(ApiKeyGuard)
export class ProcessingController {
  constructor(private readonly processingService: ProcessingService) {}

  @Post('claim')
  async claim(@Body() dto: ClaimComplaintsDto) {
    return this.processingService.claim(dto);
  }

  @Post('result')
  async submitResult(@Body() dto: SubmitProcessingResultDto) {
    return this.processingService.submitResult(dto);
  }

  @Post('fail')
  async submitFailure(@Body() dto: SubmitProcessingFailureDto) {
    return this.processingService.submitFailure(dto);
  }
}
