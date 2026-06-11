import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type UserDocument = HydratedDocument<User>;

@Schema({ timestamps: true })
export class User {
  /** Optional: Telegram-only accounts have no email. */
  @Prop({ unique: true, sparse: true, lowercase: true, trim: true })
  email?: string;

  /** Optional: Google/Telegram accounts have no password. */
  @Prop()
  passwordHash?: string;

  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ unique: true, sparse: true })
  googleId?: string;

  @Prop({ unique: true, sparse: true })
  telegramId?: string;

  @Prop()
  photoUrl?: string;
}

export const UserSchema = SchemaFactory.createForClass(User);
