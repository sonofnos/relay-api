import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { createClient } from 'graphql-ws';
import { AddressInfo } from 'node:net';
import * as request from 'supertest';
import WebSocket = require('ws');
import { MongoDBContainer, StartedMongoDBContainer } from '@testcontainers/mongodb';
import { RedisContainer, StartedRedisContainer } from '@testcontainers/redis';
import { AppModule } from '../src/app.module';
import { AiService } from '../src/ai/ai.service';

/**
 * Who is allowed to see a conversation, over every route into it:
 * the subscription socket and the AI reply suggestion, as well as the plain query.
 */
describe('Conversation access (e2e)', () => {
  let app: INestApplication;
  let mongo: StartedMongoDBContainer;
  let redis: StartedRedisContainer;
  let port: number;
  let alice: string;
  let bob: string;
  let mallory: string;
  let conversationId: string;
  const suggestSpy = jest.fn();

  const gql = (query: string, token?: string) =>
    request(app.getHttpServer()).post('/graphql').set(token ? { Authorization: `Bearer ${token}` } : {}).send({ query });

  const signUp = async (name: string) =>
    (await gql(`mutation { signUp(input: { email: "${name}-access@test.com", password: "p", name: "${name}" }) { accessToken user { id } } }`)).body.data.signUp;

  /** Open a real WebSocket subscription and record what it receives. */
  function listen(token: string | undefined, id: string) {
    const seen = { messages: [] as { id: string; body: string }[], errors: [] as unknown[], closeCode: undefined as number | undefined };
    const client = createClient({
      url: `ws://127.0.0.1:${port}/graphql`,
      webSocketImpl: WebSocket,
      connectionParams: token ? { authorization: `Bearer ${token}` } : {},
      retryAttempts: 0,
    });
    client.on('closed', (e) => { seen.closeCode = (e as { code?: number }).code; });
    const stop = client.subscribe(
      { query: `subscription { messageReceived(conversationId: "${id}") { id body } }` },
      { next: (d) => seen.messages.push((d.data as any).messageReceived), error: (e) => seen.errors.push(e), complete: () => undefined },
    );
    return { seen, close: () => { stop(); void client.dispose(); } };
  }
  const settle = (ms = 700) => new Promise((r) => setTimeout(r, ms));

  beforeAll(async () => {
    [mongo, redis] = await Promise.all([new MongoDBContainer('mongo:7').start(), new RedisContainer('redis:7-alpine').start()]);
    process.env.MONGODB_URI = `${mongo.getConnectionString()}/relay?directConnection=true`;
    process.env.REDIS_HOST = redis.getHost();
    process.env.REDIS_PORT = String(redis.getMappedPort(6379));
    process.env.JWT_SECRET = 'test-secret';

    const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AiService)
      .useValue({ suggestReply: suggestSpy.mockResolvedValue('sure, sounds good') })
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
    await app.listen(0);
    port = (app.getHttpServer().address() as AddressInfo).port;

    const a = await signUp('alice');
    const b = await signUp('bob');
    const m = await signUp('mallory');
    [alice, bob, mallory] = [a.accessToken, b.accessToken, m.accessToken];
    const convo = await gql(`mutation { startConversation(participantId: "${b.user.id}") { id } }`, alice);
    conversationId = convo.body.data.startConversation.id;
  });

  afterAll(async () => {
    await app?.close();
    await Promise.all([mongo?.stop(), redis?.stop()]);
  });

  const send = (token: string, body: string) =>
    gql(`mutation { sendMessage(input: { conversationId: "${conversationId}", body: "${body}" }) { id } }`, token);

  describe('subscription', () => {
    it('delivers new messages to a participant', async () => {
      const bobs = listen(bob, conversationId);
      await settle();
      await send(alice, 'hello bob');
      await settle();
      bobs.close();
      expect(bobs.seen.messages.map((m) => m.body)).toEqual(['hello bob']);
    });

    it('refuses a connection with no token', async () => {
      const anon = listen(undefined, conversationId);
      await settle();
      await send(alice, 'secret one');
      await settle();
      anon.close();
      expect(anon.seen.messages).toEqual([]);
      expect(anon.seen.closeCode).toBe(4403);
    });

    it('refuses a logged-in user who is not in the conversation', async () => {
      const eve = listen(mallory, conversationId);
      await settle();
      await send(alice, 'secret two');
      await settle();
      eve.close();
      expect(eve.seen.messages).toEqual([]);
      expect(eve.seen.errors.length).toBeGreaterThan(0);
    });

    it('refuses a forged token', async () => {
      const forged = listen('eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.bad', conversationId);
      await settle();
      forged.close();
      expect(forged.seen.closeCode).toBe(4403);
    });
  });

  describe('suggestReply', () => {
    it('works for a participant', async () => {
      const sent = await send(alice, 'lunch?');
      const id = sent.body.data.sendMessage.id;
      const res = await gql(`mutation { suggestReply(messageId: "${id}") }`, bob);
      expect(res.body.data.suggestReply).toBe('sure, sounds good');
    });

    it('does not send someone else\'s message to the AI for a user outside the conversation', async () => {
      const sent = await send(alice, 'private plans');
      const id = sent.body.data.sendMessage.id;
      suggestSpy.mockClear();
      const res = await gql(`mutation { suggestReply(messageId: "${id}") }`, mallory);
      expect(res.body.errors?.[0]?.message).toMatch(/Not a participant/);
      expect(suggestSpy).not.toHaveBeenCalled();
    });

    it('still requires a login', async () => {
      const sent = await send(alice, 'hi');
      const res = await gql(`mutation { suggestReply(messageId: "${sent.body.data.sendMessage.id}") }`);
      expect(res.body.errors).toBeDefined();
    });
  });
});
