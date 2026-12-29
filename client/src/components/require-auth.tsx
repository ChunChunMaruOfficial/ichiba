"use client";

import type { Me } from "@/lib/types";
import { useSession } from "./session";
import { Button, EmptyState, Spinner } from "./ui";

/**
 * Pages that only work signed in (My Wardrobe, Favorites, Purchases…) still open for guests: they say what signing in
 * gives here («Чтобы добавлять вещи в избранное, войдите…») instead of throwing a sign-in window at the tab tap.
 */
export function RequireAuth({ children, reason }: { children: (me: Me) => React.ReactNode; reason?: string }) {
  const { me, loading, openAuth } = useSession();
  if (loading) {
    return (
      <div className="flex justify-center py-24 text-muted">
        <Spinner />
      </div>
    );
  }
  if (!me) {
    const why = reason ? reason[0].toUpperCase() + reason.slice(1) : "Чтобы продолжить";
    return (
      <div className="page-narrow">
        <EmptyState title={`${why}, войдите в аккаунт`}>
          <Button className="h-auto! min-h-11 max-w-full whitespace-normal! py-2" onClick={() => openAuth(window.location.pathname + window.location.search)}>Войти или зарегистрироваться</Button>
        </EmptyState>
      </div>
    );
  }
  return <>{children(me)}</>;
}
