import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsEnum,
  IsOptional,
  IsUUID,
} from 'class-validator';

export enum MessageDeleteScope {
  EVERYONE = 'EVERYONE',
  ME = 'ME',
}

export class BulkDeleteMessagesDto {
  @ApiProperty({ type: [String], description: 'IDs of messages to delete' })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(100)
  @IsUUID('4', { each: true })
  messageIds: string[];

  @ApiPropertyOptional({
    enum: MessageDeleteScope,
    default: MessageDeleteScope.EVERYONE,
    description: 'EVERYONE deletes for both participants (sender only); ME hides only for current user',
  })
  @IsEnum(MessageDeleteScope)
  @IsOptional()
  scope?: MessageDeleteScope;
}
