import { ApiError } from "@/lib/api";
import type { AuthApi, Session } from "./auth";

// Inject only in tests or a standalone preview. No cookies or network calls.
export function mockAuth(session: Session, delay = 400): AuthApi {
  const wait = () => new Promise<void>((resolve) => setTimeout(resolve, delay));
  async function check(valid: boolean) {
    await wait();
    if (!valid) throw new ApiError(401, "invalid");
    return session;
  }
  return {
    requestCode: async () => { await wait(); return 60; },
    verifyCode: (_, code) => check(code === "123456"),
    loginWithPassword: (_, password) => check(password === "example-password"),
    loginWithGoogle: () => check(true),
    loginWithTelegram: () => check(true),
  };
}
