import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Field, ID, ObjectType } from '@nestjs/graphql';
import { HydratedDocument, Types } from 'mongoose';

@ObjectType()
@Schema({ timestamps: true })
export class Conversation {
  @Field(() => ID)
  declare id: string;

  @Prop({ type: [Types.ObjectId], required: true, ref: 'User' })
  participantIds: Types.ObjectId[];

  @Field()
  updatedAt: Date;
}

export type ConversationDocument = HydratedDocument<Conversation>;
export const ConversationSchema = SchemaFactory.createForClass(Conversation);

ConversationSchema.index({ participantIds: 1 });
