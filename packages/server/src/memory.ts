// Server side of the experimental memory-hard work (docs/MEMORY_HARD.md): one scrypt evaluation, in
// libuv's thread pool so the event loop stays free.
import { scrypt } from "node:crypto";
import { leadingZeroBits, MEMORY_SALT, memoryInput, type MemoryWork } from "@qgate/protocol";

export function verifyMemoryWork(work: MemoryWork, challenge: string, memoryNonce: string): Promise<boolean> {
  const N = 2 ** work.ln;
  return new Promise((resolve, reject) => {
    // scrypt needs 128 * N * r bytes; Node's default maxmem (32 MiB) is too low from ln = 15.
    const options = { N, r: 8, p: 1, maxmem: 2 * 128 * N * 8 };
    scrypt(memoryInput(challenge, memoryNonce), MEMORY_SALT, 32, options, (err, key) => {
      if (err) reject(err);
      else resolve(leadingZeroBits(key) >= work.k);
    });
  });
}
