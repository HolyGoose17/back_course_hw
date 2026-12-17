import {
  Check,
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from 'typeorm';
import { User } from '../../users/user.entity';
import type { ConfirmationMethod } from '../auth.constants';

export type LoginConsumedReason =
  | 'confirmed'
  | 'attempts_exhausted'
  | 'replaced'
  | 'user_inactive';

@Entity('login_attempts')
@Index('uq_login_attempt_open', ['user'], {
  unique: true,
  where: '"consumed_at" IS NULL',
})
@Check('ck_login_method', `"method" IN ('otp', 'magic_link')`)
@Check(
  'ck_login_consumed',
  `(("consumed_at" IS NULL AND "consumed_reason" IS NULL) OR ("consumed_at" IS NOT NULL AND "consumed_reason" IN ('confirmed', 'attempts_exhausted', 'replaced', 'user_inactive')))`,
)
export class LoginAttempt {
  @PrimaryColumn('uuid')
  id: string;

  @ManyToOne(() => User, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'user_id',
    foreignKeyConstraintName: 'fk_login_user',
  })
  user: User;

  @Column('varchar')
  method: ConfirmationMethod;

  @Column({ name: 'secret_hash', type: 'bytea', select: false })
  secretHash: Buffer;

  @Column({ type: 'smallint', default: 0 })
  attempts: number;

  @Column({ name: 'last_sent_at', type: 'timestamptz' })
  lastSentAt: Date;

  @Column({ name: 'consumed_at', type: 'timestamptz', nullable: true })
  consumedAt: Date | null;

  @Column({ name: 'consumed_reason', type: 'varchar', nullable: true })
  consumedReason: LoginConsumedReason | null;
}
