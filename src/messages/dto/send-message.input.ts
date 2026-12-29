import { InputType, Field, ID } from '@nestjs/graphql';

@InputType()
export class SendMessageGqlInput {
  @Field(() => ID)
  conversationId: string;

  @Field()
  body: string;
}
