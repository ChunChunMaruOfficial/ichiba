export const t = {
  start: "Вход или регистрация", email: "Введите почту", code: "Введите код", password: "Введите пароль",
  back: "Назад", next: "Продолжить", signIn: "Войти", byEmail: "Войти по почте", address: "Электронная почта",
  oneClick: "Продолжить в один клик", menu: "Действия с аккаунтом", other: "Войти в другой аккаунт",
  forget: "Забыть этот аккаунт", social: (name: string) => `Войти через ${name}`,
  consent: "Продолжая, вы принимаете", terms: "Соглашение", and: "и", privacy: "Политику конфиденциальности",
  sent: "Мы отправили код на", otp: "Код из 6 цифр", resend: "Отправить ещё раз", after: "через",
  byPassword: "Войти по паролю", change: "Изменить почту", getCode: "Получить код на почту",
  secret: "Пароль", show: "Показать", hide: "Скрыть", forgot: "Забыли пароль?",
  recovery: "Восстановить пароль", newPassword: "Новый пароль", save: "Сохранить и войти",
  minimum: "Минимум 8 символов", invalid: "Неверный код, попробуйте ещё раз",
  failed: "Не удалось выполнить запрос. Попробуйте ещё раз.", blocked: "Слишком много попыток. Повторите через",
  seller: "Бренд, магазин или свой гардероб?", shop: "Откройте лавку на ichiba",
};
export const link = "min-h-12 text-sm font-medium underline underline-offset-4 disabled:no-underline disabled:text-muted";
export function maskEmail(email: string) {
  const [name, domain] = email.split("@");
  return name.slice(0, 2) + "***@" + domain;
}
