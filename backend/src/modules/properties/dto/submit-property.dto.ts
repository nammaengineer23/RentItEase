import { ApiProperty } from '@nestjs/swagger';
import { Equals, IsBoolean } from 'class-validator';

export class SubmitPropertyDto {
  @ApiProperty({
    example: true,
    description:
      'Explicit acceptance of the current RentItEase Terms & Conditions',
  })
  @IsBoolean()
  @Equals(true)
  accepted!: boolean;
}
