import { Controller, Post } from '@nestjs/common';
import { PrismaService } from './prisma/prisma.service';

@Controller('health')
export class AppController {
  constructor(private readonly prisma: PrismaService) {}

  @Post('database')
  async checkDatabase() {
    const queues = await this.prisma.queues.findMany({
      select: {
        id: true,
        code: true,
        name: true,
        is_active: true,
      },
      orderBy: {
        code: 'asc',
      },
    });

    return {
      success: true,
      message: 'Database connection successful',
      data: {
        totalQueues: queues.length,
        queues,
      },
    };
  }
}
