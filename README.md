# relay-api

A small messaging backend. Two people sign up, start a conversation, send each other messages and see them arrive live, and every message queues a notification job in the background. It is a NestJS app with GraphQL on top, MongoDB for storage and BullMQ on Redis for the jobs.

I built it to put three things in one project that I had not used together before: GraphQL subscriptions, BullMQ workers and MongoDB. It is a portfolio project. There is no mobile app behind it and nothing is deployed anywhere.

## What you can do with it

Everything goes through one GraphQL endpoint at `/graphql`.

- `signUp` and `signIn` return a JWT. Every other operation needs it in an `Authorization: Bearer` header.
- `startConversation(participantId)` opens a conversation with another user. Starting it again with the same person returns the same conversation instead of making a second one.
- `sendMessage` saves a message, bumps the conversation's `updatedAt`, publishes it to subscribers and adds one notification job for each other person in the conversation.
- `messages(conversationId)` reads a conversation, newest first. It takes a `limit` and a `before` date for paging, and there is an index on `{ conversationId, sentAt }` behind it.
- `messageReceived(conversationId)` is a subscription over `graphql-ws`. New messages in that conversation are pushed to the client.
- `suggestReply(messageId)` asks OpenAI (`gpt-4o-mini`) for a short reply to a message.
- `me` and `conversations` return the signed-in user and their conversations.

The notification worker picks up each job, writes a `Notification` document and logs a line where a real push provider would be called. That last step is a stub. Nothing is sent to anyone's phone.

## Who is allowed to see what

This is the part I got wrong first, so it gets its own section.

Only the people in a conversation can read it, and that has to hold on every route into it, including the less obvious ones. The plain `messages` query checked this from the start. Two other routes did not:

- The subscription had no check at all. Anyone, logged in or not, who knew a conversation id could open a WebSocket and watch its messages arrive.
- `suggestReply` took a message id and sent that message's text to OpenAI for any logged-in user, whether or not they were in the conversation.

Both are fixed. A WebSocket now has to prove who it is when it connects: the token goes in the connection params (browsers cannot set headers on a WebSocket), and the server closes the socket with code 4403 if it is missing or forged. Subscribing then checks that the user is in the conversation, and `suggestReply` checks the same before it touches the message. A message id that does not exist gets the same answer as one you are not allowed to see, so ids cannot be probed.

The JWT secret has no default. An earlier version fell back to a placeholder when `JWT_SECRET` was missing, which in a public repo would let anyone forge a token. The app now refuses to start without a secret of at least eight characters.

## Running it

You need Docker.

```
export JWT_SECRET=$(openssl rand -hex 32)
docker compose up
```

Then open `http://localhost:3000/graphql`. `OPENAI_API_KEY` is optional. Without it, `suggestReply` returns a placeholder line, and I have never run it against the live API.

To work on it without Docker for the app itself, start MongoDB and Redis, then `npm install`, set `JWT_SECRET`, and `npm run start:dev`. The settings are `MONGODB_URI`, `REDIS_HOST` and `REDIS_PORT`.

## Tests

`npm run test:e2e` runs 23 tests, and it needs Docker because the tests start real MongoDB 7 and Redis 7 containers with Testcontainers.

- 6 on sign up and sign in
- 7 on conversations and messages, including that a non-participant cannot read and that sending a message adds a BullMQ job
- 7 on access: a participant receives messages over a real WebSocket, an anonymous or forged connection is refused, a logged-in stranger cannot subscribe, and a stranger's `suggestReply` never reaches the AI
- 3 on the JWT secret rules

The AI is replaced by a stub in the access tests, so they check that the model is not called for a stranger without needing a key.

I broke four of the protections on purpose, one at a time, to check the tests notice: the membership check on reads, the socket authentication, the participant check on subscribe, and the participant check on `suggestReply`. Each made at least one test fail.

## What went wrong while building it

The tests did not pass when I first came back to this project. The app read `MONGODB_URI` and the Redis settings when the module file was imported, which is before the test's setup had started its containers. So the app always tried `localhost`, and the tests only passed on a machine that happened to have MongoDB and Redis running. The settings are now read when the app starts. Along with that I added `directConnection=true` to the test connection string, which a single-node replica set needs.

The two access holes above were found by writing the tests for them first and watching them fail.

## What is not done

- Subscriptions use an in-memory `PubSub`, so they only work with one API instance. With two instances, a message sent through one would not reach a subscriber on the other. The fix is a Redis-backed PubSub, and I have not done it.
- Push notifications are a stub.
- There are no password rules. The tests sign up with one-letter passwords.
- No rate limiting, no refresh tokens (a token lasts seven days), and no way to edit or delete a message.
- The subscription tests cover the access rules and one delivery. They do not cover reconnecting, and nothing tests paging.

## Layout

```
src/auth            sign up, sign in, JWT, the secret check
src/conversations   conversations and the participant check
src/messages        messages, paging, the subscription
src/notifications   the BullMQ worker and Notification documents
src/ai              the OpenAI reply suggestion
test                end-to-end tests against real MongoDB and Redis
```
