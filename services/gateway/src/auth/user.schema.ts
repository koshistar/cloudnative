import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { HydratedDocument } from "mongoose";
import { ROLES, type Role } from "@lab/shared";

export type UserDocument = HydratedDocument<User>;

@Schema({ collection: "users", timestamps: true })
export class User {
  @Prop({ required: true, unique: true, index: true })
  username: string;

  /** scrypt$salt$hash */
  @Prop({ required: true })
  passwordHash: string;

  @Prop({ required: true, enum: ROLES, default: "viewer" })
  role: Role;

  @Prop({ default: "" })
  displayName: string;

  @Prop({ default: false })
  disabled: boolean;

  @Prop({ type: Date })
  lastLoginAt?: Date;
}

export const UserSchema = SchemaFactory.createForClass(User);
