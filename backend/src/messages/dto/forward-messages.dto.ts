import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsOptional,
  IsUUID,
} from 'class-validator';

export class ForwardMessagesDto {
  @ApiProperty({ type: [String], description: 'Message IDs to forward' })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(50)
  @IsUUID('4', { each: true })
  messageIds: string[];

  @ApiPropertyOptional({ description: 'Existing target conversation ID' })
  @IsUUID('4')
  @IsOptional()
  targetConversationId?: string;

  @ApiPropertyOptional({ description: 'Target recipient user ID (creates or reuses conversation)' })
  @IsUUID('4')
  @IsOptional()
  targetRecipientId?: string;
}
