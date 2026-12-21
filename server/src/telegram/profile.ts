/** Public descriptions and commands. The owner manages the display name in BotFather. */
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Logger } from '@nestjs/common';
import type { RedisService } from '../redis/redis.js';
import { siteUrl } from './cards.js';
import { tg, tgUpload } from './bot-api.js';

export const BOT_NAME = 'Ichiba';

/** Up to 512 characters: shown in an empty chat, before /start. */
export const BOT_DESCRIPTION = 'Уведомления о покупках, продажах и сообщениях. Для ответов и управления вещами откройте ichiba pocket. Подключение — в настройках Ichiba.';
export const BOT_SHORT_DESCRIPTION = 'Центр уведомлений ichiba';

export interface BotCommand {
  command: string;
  description: string;
}

/** Everyone's menu (the «/» list). */
export const SHOP_COMMANDS: BotCommand[] = [
  { command: 'start', description: 'Запустить бота' },
];

/** Admins' extra commands, first in their list. Споры об отзывах и журнальная муть живут в экранах (items 11, 14). */
export const ADMIN_COMMANDS: BotCommand[] = [
  { command: 'admin', description: 'Админка' },
  { command: 'lock', description: 'Закрыть админку' },
];

/** An admin's chat in the shared bot: the admin panel first, then everything a shop owner has. */
export const adminChatCommands = (): BotCommand[] => [ADMIN_COMMANDS[0], ...SHOP_COMMANDS];

const logger = new Logger('TelegramProfile');

/** Writes the descriptions and the default command list where Telegram has something else. */
export async function applyProfile() {
  const step = async (what: string, current: () => Promise<string>, set: () => Promise<unknown>, want: string) => {
    try {
      if ((await current()) === want) return;
      await set();
      logger.log(`${what} updated`);
    } catch (e) {
      logger.warn(`${what}: ${(e as Error).message}`);
    }
  };
  await step('description', () => tg<{ description: string }>('getMyDescription').then((r) => r.description), () => tg('setMyDescription', { description: BOT_DESCRIPTION }), BOT_DESCRIPTION);
  await step(
    'short description',
    () => tg<{ short_description: string }>('getMyShortDescription').then((r) => r.short_description),
    () => tg('setMyShortDescription', { short_description: BOT_SHORT_DESCRIPTION }),
    BOT_SHORT_DESCRIPTION,
  );
  const url = siteUrl('/telegram');
  if (url) {
    const text = 'ichiba pocket';
    await step('menu button', () => tg<{text?:string;web_app?:{url:string}}>('getChatMenuButton').then(b => JSON.stringify([b.text,b.web_app?.url])),
      () => tg('setChatMenuButton', { menu_button: { type: 'web_app', text, web_app: { url } } }), JSON.stringify([text,url]));
  }
  const want = JSON.stringify(SHOP_COMMANDS);
  await step('commands', () => tg<BotCommand[]>('getMyCommands').then((r) => JSON.stringify(r.map(({ command, description }) => ({ command, description })))), () => tg('setMyCommands', { commands: SHOP_COMMANDS }), want);
}

/** The bot's picture: the ichiba seal (design/brand/export/ichiba-logo-1024.png cropped to the circle), a JPG. */
export const AVATAR_PATH = join(process.cwd(), 'assets', 'bot-avatar.jpg');

/**
 * Sets the bot's profile photo (Bot API setMyProfilePhoto) once per picture: the file's fingerprint is kept in
 * Redis, so restarts don't upload it again; a new picture (another file) is uploaded on the next boot. Without Redis
 * it is uploaded on every boot, which is harmless. Never fails the setup.
 */
export async function applyAvatar(redis: RedisService) {
  let data: Buffer;
  try {
    data = await readFile(AVATAR_PATH);
  } catch {
    return;
  }
  const key = `ichiba:tg:avatar:${createHash('sha256').update(data).digest('hex').slice(0, 16)}`;
  try {
    if (redis.client && (await redis.client.get(key))) return;
  } catch {
    // Redis down: upload anyway.
  }
  try {
    await tgUpload('setMyProfilePhoto', { photo: JSON.stringify({ type: 'static', photo: 'attach://avatar' }) }, { avatar: { data, name: 'avatar.jpg', type: 'image/jpeg' } });
    await redis.client?.set(key, '1').catch(() => undefined);
    logger.log('profile photo updated');
  } catch (e) {
    logger.warn(`profile photo: ${(e as Error).message}`);
  }
}
