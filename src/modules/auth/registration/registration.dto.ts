import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';

export class RegistrationEmailDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(254)
  email: string;
}

export class RegisterDto extends RegistrationEmailDto {
  @IsString()
  @Matches(/^[\s\S]{8,128}$/u, { message: 'Password must be 8–128 characters' })
  @Matches(/\p{L}/u, { message: 'Password must contain a letter' })
  @Matches(/\p{Nd}/u, { message: 'Password must contain a digit' })
  password: string;
}

export class ConfirmRegistrationDto {
  @ValidateIf((dto: ConfirmRegistrationDto) => dto.token === undefined)
  @IsUUID('4')
  attemptId?: string;

  @ValidateIf((dto: ConfirmRegistrationDto) => dto.token === undefined)
  @Matches(/^[0-9]{6}$/)
  code?: string;

  @ValidateIf((dto: ConfirmRegistrationDto) => dto.token !== undefined)
  @Matches(/^[A-Za-z0-9_-]{43}$/)
  token?: string;
}
