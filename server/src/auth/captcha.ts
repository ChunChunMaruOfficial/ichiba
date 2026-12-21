import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { createHmac } from 'node:crypto';
import { createChallenge, randomInt, verifySolution, type Payload } from 'altcha-lib';
import { deriveKey } from 'altcha-lib/algorithms/pbkdf2';
import type { RedisService } from '../redis/redis.js';

const ttl = 300;
const used = new Map<string, number>();

function options() {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new ServiceUnavailableException('Проверка временно недоступна');
  const key = (purpose:string) => createHmac('sha256',secret).update('ichiba:registration:'+purpose).digest('hex');
  return {deriveKey, hmacSignatureSecret:key('challenge'), hmacKeySignatureSecret:key('solution')};
}

export function registrationChallenge() {
  return createChallenge({
    ...options(), algorithm:'PBKDF2/SHA-256', cost:2000, counter:randomInt(300,900),
    expiresAt:new Date(Date.now()+ttl*1000),
  });
}

export async function requireCaptcha(proof:string,redis:RedisService) {
  const invalid = () => new BadRequestException({code:'CAPTCHA_INVALID',message:'Пройдите проверку ещё раз'});
  const config = options();
  let nonce:string;
  try {
    const {challenge,solution}:Payload = JSON.parse(Buffer.from(proof,'base64').toString('utf8'));
    if (!challenge.signature || challenge.parameters.cost !== 2000 ||
        challenge.parameters.algorithm !== 'PBKDF2/SHA-256' ||
        !(await verifySolution({...config,challenge,solution})).verified) throw invalid();
    nonce=challenge.parameters.nonce;
  } catch { throw invalid(); }
  const client=redis.client;
  if (client) {
    if (await client.set('ichiba:registration:'+nonce,'1','EX',ttl+10,'NX') !== 'OK') throw invalid();
  } else {
    const now=Date.now();
    for (const [id,end] of used) if (end<now) used.delete(id);
    if (used.has(nonce)) throw invalid();
    used.set(nonce,now+(ttl+10)*1000);
  }
}
