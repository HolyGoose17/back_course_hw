import {
  Check,
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  Unique,
} from 'typeorm';
import { User } from '../../users/user.entity';
import type { ConfirmationMethod } from '../auth.constants';

@Entity('registration_attempts')
@Unique('uq_registration_user', ['user'])
@Unique('uq_registration_secret', ['secretMac'])
@Check('ck_registration_method', `"method" IN ('otp', 'magic_link')`)
export class RegistrationAttempt {
  @PrimaryColumn('uuid')
  id: string;

  @ManyToOne(() => User, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'user_id',
    foreignKeyConstraintName: 'fk_registration_user',
  })
  user: User;

  @Column('varchar')
  method: ConfirmationMethod;

  @Column({ name: 'secret_mac', type: 'bytea', select: false })
  secretMac: Buffer;

  @Column({ name: 'failed_entries', type: 'smallint', default: 0 })
  failedEntries: number;

  @Column({ name: 'issued_at', type: 'timestamptz' })
  issuedAt: Date;
}
