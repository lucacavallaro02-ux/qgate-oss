// qgate: free, open source proof-of-work add-on that runs next to reCAPTCHA on your own server.
import { createQgate as create, type QgateOptions } from "./qgate.ts";
import { nodeAdapter } from "./node.ts";

/** createQgate(options) plus `node.*` adapters for node:http / Express. */
export function createQgate(options: QgateOptions) {
  const q = create(options);
  return {
    ...q,
    node: {
      challengeHandler: nodeAdapter(q.challengeHandler),
      answerHandler: nodeAdapter(q.answerHandler),
    },
  };
}

export {
  createTokenVerifier,
  DEFAULT_MAX_HASH_RATE,
  HARD_LIMIT_PER_MINUTE,
  type ErrorCode,
  type QgateOptions,
  type RequestContext,
  type VerifyOptions,
  type VerifyResult,
  type VerifyWithRecaptchaInput,
  type VerifyWithRecaptchaResult,
} from "./qgate.ts";
export type { EscalationOptions } from "./escalation.ts";
export type { LimitOptions } from "./limits.ts";
export { memoryStore, redisStore, sqlStore, sqlStoreSchema, type RedisLike, type Store } from "./store.ts";
export { computeScore, parseSignals, type Signals } from "./score.ts";
export { generateSecret, parseSecret, QgateConfigError } from "./keys.ts";
export { verifyRecaptcha, SITEVERIFY_URL, type RecaptchaResult } from "./recaptcha.ts";
export type Qgate = ReturnType<typeof createQgate>;
