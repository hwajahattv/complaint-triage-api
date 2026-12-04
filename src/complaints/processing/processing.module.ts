import { Module } from '@nestjs/common';
import { ProcessingController } from './processing.controller';
import { ProcessingService } from './processing.service';
import { ApiKeyGuard } from 'src/common/guards/api-key.guard';

@Module({
  controllers: [ProcessingController],
  providers: [ProcessingService, ApiKeyGuard],
})
export class ProcessingModule {}
