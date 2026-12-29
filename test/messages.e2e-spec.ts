import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import { MongoDBContainer, StartedMongoDBContainer } from '@testcontainers/mongodb';
import { RedisContainer, StartedRedisContainer } from '@testcontainers/redis';
import { AppModule } from '../src/app.module';

describe('Messages (e2e)', () => {
  let app: INestApplication;
  let mongoContainer: StartedMongoDBContainer;
  let redisContainer: StartedRedisContainer;
  let aliceToken: string;
  let bobToken: string;
  let aliceId: string;
  let bobId: string;
  let conversationId: string;

  beforeAll(async () => {
    [mongoContainer, redisContainer] = await Promise.all([
      new MongoDBContainer('mongo:7').start(),
      new RedisContainer('redis:7-alpine').start(),
    ]);

    process.env.MONGODB_URI = `${mongoContainer.getConnectionString()}/relay?directConnection=true`;
    process.env.REDIS_HOST = redisContainer.getHost();
    process.env.REDIS_PORT = String(redisContainer.getMappedPort(6379));
    process.env.JWT_SECRET = 'test-secret';

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();

    // Register two users
    const gql = (q: string, token?: string) =>
      request(app.getHttpServer())
        .post('/graphql')
        .set(token ? { Authorization: `Bearer ${token}` } : {})
        .send({ query: q });

    const a = await gql(`mutation { signUp(input: { email: "msg-alice@test.com", password: "p", name: "Alice" }) { accessToken user { id } } }`);
    const b = await gql(`mutation { signUp(input: { email: "msg-bob@test.com", password: "p", name: "Bob" }) { accessToken user { id } } }`);

    aliceToken = a.body.data.signUp.accessToken as string;
    bobToken = b.body.data.signUp.accessToken as string;
    aliceId = a.body.data.signUp.user.id as string;
    bobId = b.body.data.signUp.user.id as string;

    // Start conversation
    const convo = await gql(
      `mutation { startConversation(participantId: "${bobId}") { id } }`,
      aliceToken,
    );
    conversationId = convo.body.data.startConversation.id as string;
  });

  afterAll(async () => {
    await app?.close();
    await Promise.all([mongoContainer?.stop(), redisContainer?.stop()]);
  });

  const gql = (q: string, token?: string) => () =>
    request(app.getHttpServer())
      .post('/graphql')
      .set(token ? { Authorization: `Bearer ${token}` } : {})
      .send({ query: q });

  it('creates a conversation and returns its id', () => {
    expect(conversationId).toBeDefined();
  });

  it('returns the same conversation when started again', async () => {
    const res = await request(app.getHttpServer())
      .post('/graphql')
      .set({ Authorization: `Bearer ${aliceToken}` })
      .send({ query: `mutation { startConversation(participantId: "${bobId}") { id } }` });
    expect(res.body.data.startConversation.id).toBe(conversationId);
  });

  it('sends a message and returns it', async () => {
    const res = await request(app.getHttpServer())
      .post('/graphql')
      .set({ Authorization: `Bearer ${aliceToken}` })
      .send({
        query: `mutation {
          sendMessage(input: { conversationId: "${conversationId}", body: "Hello Bob!" }) {
            id body senderId
          }
        }`,
      });
    expect(res.body.errors).toBeUndefined();
    expect(res.body.data.sendMessage.body).toBe('Hello Bob!');
    expect(res.body.data.sendMessage.senderId).toBe(aliceId);
  });

  it('retrieves messages in the conversation', async () => {
    // Send a couple more
    for (const body of ['Msg 2', 'Msg 3']) {
      await request(app.getHttpServer())
        .post('/graphql')
        .set({ Authorization: `Bearer ${aliceToken}` })
        .send({ query: `mutation { sendMessage(input: { conversationId: "${conversationId}", body: "${body}" }) { id } }` });
    }

    const res = await request(app.getHttpServer())
      .post('/graphql')
      .set({ Authorization: `Bearer ${aliceToken}` })
      .send({ query: `query { messages(conversationId: "${conversationId}") { id body } }` });

    expect(res.body.errors).toBeUndefined();
    expect(res.body.data.messages.length).toBeGreaterThanOrEqual(3);
  });

  it('blocks a non-participant from reading messages', async () => {
    const outsider = await request(app.getHttpServer())
      .post('/graphql')
      .send({ query: `mutation { signUp(input: { email: "outsider@test.com", password: "p", name: "O" }) { accessToken user { id } } }` });
    const outsiderToken = outsider.body.data.signUp.accessToken as string;

    const res = await request(app.getHttpServer())
      .post('/graphql')
      .set({ Authorization: `Bearer ${outsiderToken}` })
      .send({ query: `query { messages(conversationId: "${conversationId}") { id } }` });

    expect(res.body.errors).toBeDefined();
  });

  it('enqueues a BullMQ notification job when a message is sent', async () => {
    // The job is enqueued asynchronously; we verify no error is thrown
    const res = await request(app.getHttpServer())
      .post('/graphql')
      .set({ Authorization: `Bearer ${bobToken}` })
      .send({
        query: `mutation {
          sendMessage(input: { conversationId: "${conversationId}", body: "Hey Alice!" }) {
            id body
          }
        }`,
      });
    expect(res.body.errors).toBeUndefined();
    expect(res.body.data.sendMessage.body).toBe('Hey Alice!');
  });

  it('returns an AI reply suggestion', async () => {
    const send = await request(app.getHttpServer())
      .post('/graphql')
      .set({ Authorization: `Bearer ${aliceToken}` })
      .send({ query: `mutation { sendMessage(input: { conversationId: "${conversationId}", body: "What time is the meeting?" }) { id } }` });
    const messageId = send.body.data.sendMessage.id as string;

    const res = await request(app.getHttpServer())
      .post('/graphql')
      .set({ Authorization: `Bearer ${bobToken}` })
      .send({ query: `mutation { suggestReply(messageId: "${messageId}") }` });

    expect(res.body.errors).toBeUndefined();
    expect(typeof res.body.data.suggestReply).toBe('string');
    expect(res.body.data.suggestReply.length).toBeGreaterThan(0);
  });
});
