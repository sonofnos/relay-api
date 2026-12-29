import { Module } from '@nestjs/common';
import { GraphQLModule } from '@nestjs/graphql';
import { ApolloDriver, ApolloDriverConfig } from '@nestjs/apollo';
import { MongooseModule } from '@nestjs/mongoose';
import { BullModule } from '@nestjs/bullmq';
import { join } from 'path';
import { verify } from 'jsonwebtoken';
import { jwtSecret } from './auth/jwt-secret';
import { JwtUser } from './common/decorators/current-user.decorator';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { ConversationsModule } from './conversations/conversations.module';
import { MessagesModule } from './messages/messages.module';
import { NotificationsModule } from './notifications/notifications.module';
import { AiModule } from './ai/ai.module';

@Module({
  imports: [
    GraphQLModule.forRoot<ApolloDriverConfig>({
      driver: ApolloDriver,
      autoSchemaFile: join(process.cwd(), 'src/schema.gql'),
      sortSchema: true,
      subscriptions: {
        'graphql-ws': {
          // The socket has to prove who it is before it can subscribe to anything. The token travels in
          // the connection params, because browsers cannot set headers on a WebSocket.
          onConnect: (ctx) => {
            const params = ctx.connectionParams ?? {};
            const raw = params.authorization ?? params.Authorization;
            const token = typeof raw === 'string' ? raw.replace(/^Bearer\s+/i, '') : '';
            try {
              const payload = verify(token, jwtSecret()) as { sub: string; email: string };
              (ctx.extra as { user?: JwtUser }).user = { id: payload.sub, email: payload.email };
            } catch {
              return false; // closes the socket with 4403
            }
          },
        },
      },
      context: ({ req, extra }: { req?: unknown; extra?: { user?: JwtUser } }) => ({ req, user: extra?.user }),
    }),
    // The settings are read when the app starts, not when this file is imported.
    // Reading them at import time meant the tests connected to localhost before
    // their containers had even started.
    MongooseModule.forRootAsync({
      useFactory: () => ({ uri: process.env.MONGODB_URI ?? 'mongodb://localhost:27017/relay' }),
    }),
    BullModule.forRootAsync({
      useFactory: () => ({
        connection: {
          host: process.env.REDIS_HOST ?? 'localhost',
          port: parseInt(process.env.REDIS_PORT ?? '6379', 10),
        },
      }),
    }),
    AuthModule,
    UsersModule,
    ConversationsModule,
    MessagesModule,
    NotificationsModule,
    AiModule,
  ],
})
export class AppModule {}
