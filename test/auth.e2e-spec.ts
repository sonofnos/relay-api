import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import { MongoDBContainer, StartedMongoDBContainer } from '@testcontainers/mongodb';
import { RedisContainer, StartedRedisContainer } from '@testcontainers/redis';
import { AppModule } from '../src/app.module';

describe('Auth (e2e)', () => {
  let app: INestApplication;
  let mongoContainer: StartedMongoDBContainer;
  let redisContainer: StartedRedisContainer;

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
  });

  afterAll(async () => {
    await app?.close();
    await Promise.all([mongoContainer?.stop(), redisContainer?.stop()]);
  });

  const gql = (query: string, token?: string) =>
    request(app.getHttpServer())
      .post('/graphql')
      .set(token ? { Authorization: `Bearer ${token}` } : {})
      .send({ query });

  it('signs up a new user', async () => {
    const res = await gql(`
      mutation {
        signUp(input: { email: "alice@test.com", password: "pass1234", name: "Alice" }) {
          accessToken
          user { id email name }
        }
      }
    `);

    expect(res.status).toBe(200);
    expect(res.body.errors).toBeUndefined();
    expect(res.body.data.signUp.accessToken).toBeDefined();
    expect(res.body.data.signUp.user.email).toBe('alice@test.com');
  });

  it('rejects duplicate email on sign up', async () => {
    await gql(`mutation { signUp(input: { email: "dup@test.com", password: "pass", name: "X" }) { accessToken user { id } } }`);
    const res = await gql(`mutation { signUp(input: { email: "dup@test.com", password: "pass", name: "Y" }) { accessToken user { id } } }`);
    expect(res.body.errors).toBeDefined();
  });

  it('signs in with correct credentials', async () => {
    await gql(`mutation { signUp(input: { email: "bob@test.com", password: "password123", name: "Bob" }) { accessToken user { id } } }`);
    const res = await gql(`mutation { signIn(input: { email: "bob@test.com", password: "password123" }) { accessToken user { id email } } }`);
    expect(res.body.errors).toBeUndefined();
    expect(res.body.data.signIn.accessToken).toBeDefined();
  });

  it('rejects sign in with wrong password', async () => {
    await gql(`mutation { signUp(input: { email: "carol@test.com", password: "correct", name: "Carol" }) { accessToken user { id } } }`);
    const res = await gql(`mutation { signIn(input: { email: "carol@test.com", password: "wrong" }) { accessToken user { id } } }`);
    expect(res.body.errors).toBeDefined();
  });

  it('returns current user profile from JWT', async () => {
    const signUp = await gql(`mutation { signUp(input: { email: "dave@test.com", password: "pass", name: "Dave" }) { accessToken user { id } } }`);
    const token = signUp.body.data.signUp.accessToken as string;
    const res = await gql(`query { me { id email name } }`, token);
    expect(res.body.errors).toBeUndefined();
    expect(res.body.data.me.name).toBe('Dave');
  });

  it('rejects unauthenticated access to me query', async () => {
    const res = await gql(`query { me { id } }`);
    expect(res.body.errors).toBeDefined();
  });
});
