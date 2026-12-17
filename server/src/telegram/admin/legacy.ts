import type { Routes } from './ctx.js';
import { go, toast } from './ui.js';

/**
 * Screens that used to change data from the bot (items 8–9 of the hardening) now live only in the site's admin
 * panel. Old messages keep their buttons alive for up to three days, so the old routes answer softly and do
 * nothing. Nothing here touches the database.
 */
const retired = (what: string) => async () => toast(`Кнопка устарела — ${what}. Откройте /admin.`, go('home'), true);

export const legacyRoutes: Routes = {
  // The database section became read-only (item 8).
  'db.cols': retired('правка полей убрана из бота'),
  'db.edit': retired('правка полей убрана из бота'),
  'db.confirm': retired('правка полей убрана из бота'),
  'db.save': retired('правка полей убрана из бота'),
  'db.del': retired('удаление строк убрано из бота'),
  'db.del2': retired('удаление строк убрано из бота'),
  'db.deldo': retired('удаление строк убрано из бота'),
  // Roles, passwords and account deletion are site-only now (item 9).
  'user.role': retired('роли меняются на сайте'),
  'user.roledo': retired('роли меняются на сайте'),
  'user.pass': retired('пароли задаются на сайте'),
  'user.passdo': retired('пароли задаются на сайте'),
  'user.del': retired('удаление аккаунтов — на сайте'),
  'user.del2': retired('удаление аккаунтов — на сайте'),
  'user.deldo': retired('удаление аккаунтов — на сайте'),
};
