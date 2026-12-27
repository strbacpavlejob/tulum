import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';

/** A QR code that opened the web app, e.g. a sticker's ?src=s-etf. */
export class StickerScanDto {
  @ApiProperty({ description: 'The tag from ?src=, e.g. s-etf or p07' })
  @Matches(/^[A-Za-z0-9_-]{1,32}$/)
  src!: string;

  @ApiPropertyOptional({
    maxLength: 200,
    description: 'The page the code opened, e.g. / or /v/<venue id>',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  path?: string;

  @ApiPropertyOptional({
    description:
      "A random id the browser keeps, to tell one phone's repeat scans from many phones",
  })
  @IsOptional()
  @Matches(/^[A-Za-z0-9_-]{8,64}$/)
  visitor_id?: string;

  @ApiPropertyOptional({
    description: 'Where the app runs, e.g. web-ios or web-android-instagram',
  })
  @IsOptional()
  @Matches(/^[a-z0-9-]{1,64}$/)
  platform?: string;
}
