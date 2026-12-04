import {
  CanActivate,
  ExecutionContext,
  Injectable,
  InternalServerErrorException,
  UnauthorizedException,
} from '@nestjs/common';

import { timingSafeEqual } from 'crypto';

@Injectable()
export class ApiKeyGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const configuredApiKey = process.env.N8N_API_KEY;

    if (!configuredApiKey) {
      throw new InternalServerErrorException(
        'API key authentication is not configured',
      );
    }

    const request = context.switchToHttp().getRequest();

    const providedApiKey = request.headers['x-api-key'];

    if (
      typeof providedApiKey !== 'string' ||
      !this.isValidApiKey(providedApiKey, configuredApiKey)
    ) {
      throw new UnauthorizedException('Invalid or missing API key');
    }

    return true;
  }

  private isValidApiKey(
    providedApiKey: string,
    configuredApiKey: string,
  ): boolean {
    const provided = Buffer.from(providedApiKey, 'utf8');
    const configured = Buffer.from(configuredApiKey, 'utf8');

    if (provided.length !== configured.length) {
      return false;
    }

    return timingSafeEqual(provided, configured);
  }
}
