import { Resolver, Mutation, Query, Subscription, Args, ID, Context } from '@nestjs/graphql';
import { ForbiddenException, Inject, UseGuards } from '@nestjs/common';
import { PubSub } from 'graphql-subscriptions';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { Message } from './schemas/message.schema';
import { MessagesService } from './messages.service';
import { ConversationsService } from '../conversations/conversations.service';
import { AiService } from '../ai/ai.service';
import { GqlAuthGuard } from '../common/guards/gql-auth.guard';
import { CurrentUser, JwtUser } from '../common/decorators/current-user.decorator';
import { SendMessageGqlInput } from './dto/send-message.input';

export const PUB_SUB = 'PUB_SUB';
const MESSAGE_SENT_EVENT = 'MESSAGE_SENT';

@Resolver(() => Message)
export class MessagesResolver {
  constructor(
    private readonly messagesService: MessagesService,
    private readonly conversationsService: ConversationsService,
    private readonly aiService: AiService,
    @Inject(PUB_SUB) private readonly pubSub: PubSub,
    @InjectQueue('notifications') private readonly notificationsQueue: Queue,
  ) {}

  @Mutation(() => Message)
  @UseGuards(GqlAuthGuard)
  async sendMessage(
    @Args('input') input: SendMessageGqlInput,
    @CurrentUser() user: JwtUser,
  ): Promise<Message> {
    const convo = await this.conversationsService.assertParticipant(
      input.conversationId,
      user.id,
    );

    const message = await this.messagesService.create(user.id, {
      conversationId: input.conversationId,
      body: input.body,
    });

    await this.conversationsService.touch(input.conversationId);

    // Notify other participants via BullMQ
    const recipients = convo.participantIds
      .map((id) => id.toString())
      .filter((id) => id !== user.id);

    for (const recipientId of recipients) {
      await this.notificationsQueue.add('new-message', {
        recipientId,
        senderId: user.id,
        messageId: message.id,
        conversationId: input.conversationId,
        preview: input.body.slice(0, 60),
      });
    }

    // Publish for GraphQL subscriptions
    await this.pubSub.publish(MESSAGE_SENT_EVENT, { messageReceived: message });

    return message;
  }

  @Query(() => [Message], { name: 'messages' })
  @UseGuards(GqlAuthGuard)
  async messages(
    @Args('conversationId', { type: () => ID }) conversationId: string,
    @CurrentUser() user: JwtUser,
  ): Promise<Message[]> {
    await this.conversationsService.assertParticipant(conversationId, user.id);
    return this.messagesService.findByConversation(conversationId);
  }

  @Mutation(() => String, { name: 'suggestReply' })
  @UseGuards(GqlAuthGuard)
  async suggestReply(
    @Args('messageId', { type: () => ID }) messageId: string,
    @CurrentUser() user: JwtUser,
  ): Promise<string> {
    const message = await this.messagesService.findById(messageId);
    // An unknown message and someone else's message get the same answer, so ids cannot be probed.
    if (!message) throw new ForbiddenException('Not a participant');
    await this.conversationsService.assertParticipant(message.conversationId.toString(), user.id);
    return this.aiService.suggestReply(message.body);
  }

  @Subscription(() => Message, {
    filter: (
      payload: { messageReceived: Message },
      variables: { conversationId: string },
    ) =>
      payload.messageReceived.conversationId.toString() === variables.conversationId,
  })
  async messageReceived(
    @Args('conversationId', { type: () => ID }) conversationId: string,
    @Context() ctx: { user?: JwtUser },
  ) {
    if (!ctx.user) throw new ForbiddenException('Authentication required');
    await this.conversationsService.assertParticipant(conversationId, ctx.user.id);
    return this.pubSub.asyncIterator(MESSAGE_SENT_EVENT);
  }
}
