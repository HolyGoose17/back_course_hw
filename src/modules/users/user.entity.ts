import { Check, Column, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm';

export enum UserStatus {
  Pending = 'pending',
  Active = 'active',
  Blocked = 'blocked',
  Deleting = 'deleting',
  Deleted = 'deleted',
}

@Entity({ name: 'users' })
@Unique('uq_users_email', ['email'])
@Check(
  'ck_users_status',
  `"status" IN ('pending', 'active', 'blocked', 'deleting', 'deleted')`,
)
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 254 })
  email: string;

  @Column({ name: 'password_hash', type: 'text', select: false })
  passwordHash: string;

  @Column({ type: 'varchar' })
  status: UserStatus;
}
