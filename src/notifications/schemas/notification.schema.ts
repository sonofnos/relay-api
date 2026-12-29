import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Field, ID, ObjectType, registerEnumType } from '@nestjs/graphql';
import { HydratedDocument, Types } from 'mongoose';

export enum NotificationType {
  NEW_MESSAGE = 'NEW_MESSAGE',
  SYSTEM = 'SYSTEM',
}

registerEnumType(NotificationType, { name: 'NotificationType' });

@ObjectType()
@Schema({ timestamps: { createdAt: true, updatedAt: false } })
export class Notification {
  @Field(() => ID)
  declare id: string;

  @Field(() => ID)
  @Prop({ type: Types.ObjectId, required: true, ref: 'User', index: true })
  userId: Types.ObjectId;

  @Field(() => NotificationType)
  @Prop({ required: true, enum: NotificationType })
  type: NotificationType;

  @Prop({ type: Object, required: true })
  payload: Record<string, unknown>;

  @Field()
  @Prop({ default: false })
  read: boolean;

  @Field()
  createdAt: Date;
}

export type NotificationDocument = HydratedDocument<Notification>;
export const NotificationSchema = SchemaFactory.createForClass(Notification);

NotificationSchema.index({ userId: 1, createdAt: -1 });
