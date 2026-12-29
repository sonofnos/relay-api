import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Field, ID, ObjectType } from '@nestjs/graphql';
import { HydratedDocument, Types } from 'mongoose';

@ObjectType()
@Schema({ timestamps: false })
export class Message {
  @Field(() => ID)
  declare id: string;

  @Field(() => ID)
  @Prop({ type: Types.ObjectId, required: true, ref: 'Conversation', index: true })
  conversationId: Types.ObjectId;

  @Field(() => ID)
  @Prop({ type: Types.ObjectId, required: true, ref: 'User' })
  senderId: Types.ObjectId;

  @Field()
  @Prop({ required: true, trim: true })
  body: string;

  @Field({ nullable: true })
  @Prop()
  aiSuggestion?: string;

  @Field()
  @Prop({ default: () => new Date() })
  sentAt: Date;
}

export type MessageDocument = HydratedDocument<Message>;
export const MessageSchema = SchemaFactory.createForClass(Message);

MessageSchema.index({ conversationId: 1, sentAt: -1 });
