import { jwtSecret } from '../src/auth/jwt-secret';

describe('jwtSecret', () => {
  const original = process.env.JWT_SECRET;
  afterEach(() => {
    if (original === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = original;
  });

  it('refuses to run without a secret', () => {
    delete process.env.JWT_SECRET;
    expect(() => jwtSecret()).toThrow(/JWT_SECRET/);
  });

  it('refuses a secret that is too short to be real', () => {
    process.env.JWT_SECRET = 'abc';
    expect(() => jwtSecret()).toThrow(/JWT_SECRET/);
  });

  it('returns the secret when it is set', () => {
    process.env.JWT_SECRET = 'a-proper-long-secret';
    expect(jwtSecret()).toBe('a-proper-long-secret');
  });
});
