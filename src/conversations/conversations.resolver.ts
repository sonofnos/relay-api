import { Resolver, Mutation, Query, Args, ID } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { Conversation } from './schemas/conversation.schema';
import { ConversationsService } from './conversations.service';
import { GqlAuthGuard } from '../common/guards/gql-auth.guard';
import { CurrentUser, JwtUser } from '../common/decorators/current-user.decorator';

@Resolver(() => Conversation)
export class ConversationsResolver {
  constructor(private readonly conversationsService: ConversationsService) {}

  @Mutation(() => Conversation)
  @UseGuards(GqlAuthGuard)
  async startConversation(
    @Args('participantId', { type: () => ID }) participantId: string,
    @CurrentUser() user: JwtUser,
  ): Promise<Conversation> {
    return this.conversationsService.startOrFind(user.id, participantId);
  }

  @Query(() => [Conversation], { name: 'conversations' })
  @UseGuards(GqlAuthGuard)
  async conversations(@CurrentUser() user: JwtUser): Promise<Conversation[]> {
    return this.conversationsService.findForUser(user.id);
  }
}
