import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma/prisma.module';
import { ComplaintsModule } from './complaints/complaints.module';
import { ProcessingModule } from './complaints/processing/processing.module';
import { ApprovalsModule } from './complaints/approvals/approvals.module';

@Module({
  imports: [PrismaModule, ComplaintsModule, ProcessingModule, ApprovalsModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
