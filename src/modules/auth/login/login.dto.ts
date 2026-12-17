import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';

export class LoginDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(254)
  email: string;

  @IsString()
  @Matches(/^[\s\S]+$/u)
  password: string;
}

export class ConfirmLoginDto {
  @ValidateIf((dto: ConfirmLoginDto) => dto.token === undefined)
  @IsUUID('4')
  attemptId?: string;

  @ValidateIf((dto: ConfirmLoginDto) => dto.token === undefined)
  @Matches(/^[0-9]{6}$/)
  code?: string;

  @ValidateIf((dto: ConfirmLoginDto) => dto.token !== undefined)
  @Matches(
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.[A-Za-z0-9_-]{43}$/i,
  )
  token?: string;
}

export class ResendLoginDto {
  @IsUUID('4')
  attemptId: string;
}
