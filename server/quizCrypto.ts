import crypto from 'node:crypto';
import type { QuizQuestionFull } from '../src/types/study';

// Read from environment when provided; otherwise generate an in-memory key for this process.
const SECRET_BYTES = process.env.QUIZ_SECRET && process.env.QUIZ_SECRET.length >= 16
  ? crypto.createHash('sha256').update(process.env.QUIZ_SECRET).digest()
  : crypto.randomBytes(32);

export interface SealedQuizPayload {
  ownerId: string;
  quizId: string;
  questions: QuizQuestionFull[];
  createdAtMs: number;
}

export function sealQuizAnswerKey(payload: SealedQuizPayload): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', SECRET_BYTES, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf-8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${authTag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function unsealQuizAnswerKey(token: string, expectedOwnerId: string): SealedQuizPayload {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Invalid quiz answer key token format.');
  }
  const [ivB64, tagB64, dataB64] = parts;
  const iv = Buffer.from(ivB64, 'base64url');
  const authTag = Buffer.from(tagB64, 'base64url');
  const encrypted = Buffer.from(dataB64, 'base64url');

  const decipher = crypto.createDecipheriv('aes-256-gcm', SECRET_BYTES, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  const parsed = JSON.parse(decrypted.toString('utf-8')) as SealedQuizPayload;

  if (parsed.ownerId !== expectedOwnerId) {
    throw new Error('Quiz ownership verification failed.');
  }
  return parsed;
}
