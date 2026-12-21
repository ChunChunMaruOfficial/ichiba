import { api, ApiError } from "@/lib/api";
import { track } from "@/lib/analytics";
import type { Me } from "@/lib/types";
import type { TelegramUser } from "../components/SocialButton";

export type Session = { user: Me; isNew: boolean };
export type Result = Session | { signup: { token: string; suggestion: string } };
export interface AuthApi {
  requestCode(email: string): Promise<number>;
  verifyCode(email: string, code: string): Promise<Result>;
  loginWithPassword(email: string, password: string): Promise<Session | { needsVerification: true }>;
  loginWithGoogle(idToken: string): Promise<Result>;
  loginWithTelegram(user: TelegramUser): Promise<Result>;
}

export async function createAccount({token,suggestion}: {token:string;suggestion:string}, captcha:string) {
  const session = await api<Session>("/auth/complete", { body: { token, username: suggestion, captcha, acceptPrivacy: true } });
  track("sign_up");
  return session;
}

export const auth: AuthApi = {
  async requestCode(login) {
    try {
      const result = await api<{ resendIn: number }>("/auth/start", { body: { login } });
      return result.resendIn;
    } catch (e) {
      if (e instanceof ApiError && e.status === 429 && typeof e.data.resendIn === "number") return e.data.resendIn;
      throw e;
    }
  },
  verifyCode: (login, code) => api<Result>("/auth/confirm", { body: { login, code } }),
  loginWithPassword: (login, password) => api("/auth/login", { body: { login, password } }),
  loginWithGoogle: (idToken) => api<Result>("/auth/google", { body: { idToken } }),
  loginWithTelegram: (user) => api<Result>("/auth/telegram", { body: user }),
};
