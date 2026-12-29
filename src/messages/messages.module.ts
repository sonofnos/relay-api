import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { BullModule } from '@nestjs/bullmq';
import { Message, MessageSchema } from './schemas/message.schema';
import { MessagesService } from './messages.service';
import { MessagesResolver, PUB_SUB } from './messages.resolver';
import { ConversationsModule } from '../conversations/conversations.module';
import { AiModule } from '../ai/ai.module';
import { PubSub } from 'graphql-subscriptions';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: Message.name, schema: MessageSchema }]),
    BullModule.registerQueue({ name: 'notifications' }),
    ConversationsModule,
    AiModule,
  ],
  providers: [
    MessagesService,
    MessagesResolver,
    { provide: PUB_SUB, useValue: new PubSub() },
  ],
  exports: [MessagesService],
})
export class MessagesModule {}
