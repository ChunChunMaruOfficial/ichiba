import { api, ApiError } from "@/lib/api";
import { track } from "@/lib/analytics";
import type { Me } from "@/lib/types";
import type { TelegramUser } from "../components/SocialButton";

export type Session = { user: Me; isNew: boolean };
type Result = Session | { signup: { token: string; suggestion: string } };
export interface AuthApi {
  requestCode(email: string): Promise<number>;
  verifyCode(email: string, code: string): Promise<Session>;
  loginWithPassword(email: string, password: string): Promise<Session | { needsVerification: true }>;
  loginWithGoogle(idToken: string): Promise<Session>;
  loginWithTelegram(user: TelegramUser): Promise<Session>;
}

async function finish(result: Result) {
  if ("user" in result) return result;
  const { token, suggestion } = result.signup;
  const session = await api<Session>("/auth/complete", { body: { token, username: suggestion, acceptPrivacy: true } });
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
  verifyCode: (login, code) => api<Result>("/auth/confirm", { body: { login, code } }).then(finish),
  loginWithPassword: (login, password) => api("/auth/login", { body: { login, password } }),
  loginWithGoogle: (idToken) => api<Result>("/auth/google", { body: { idToken } }).then(finish),
  loginWithTelegram: (user) => api<Result>("/auth/telegram", { body: user }).then(finish),
};
