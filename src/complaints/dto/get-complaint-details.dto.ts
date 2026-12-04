import { IsUUID } from 'class-validator';

export class GetComplaintDetailsDto {
  @IsUUID()
  complaint_id: string;
}
