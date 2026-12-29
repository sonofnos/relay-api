/**
 * The secret that signs login tokens. There is no default on purpose: a default that ships in a
 * public repo would let anyone forge a token for any user.
 */
export function jwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 8) {
    throw new Error('JWT_SECRET must be set (at least 8 characters)');
  }
  return secret;
}
