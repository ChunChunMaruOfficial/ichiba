import { render, fireEvent, cleanup } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { Deal } from "@/lib/types";
import { EripCard, PaymentChoice } from "./erip";

afterEach(cleanup);

test("ERIP choice does not submit a checkout form", () => {
  const change = vi.fn();
  const submit = vi.fn();
  const view = render(<form onSubmit={submit}><PaymentChoice value={false} change={change} /></form>);
  fireEvent.click(view.getByText("ЕРИП"));
  expect(change).toHaveBeenCalledWith(true);
  expect(submit).not.toHaveBeenCalled();
});

test("link and QR only appear after acceptance, never while reviewing or after payment", () => {
  const url = "https://pay.raschet.by/?service=123";
  const card = (status: string, state: string) => <EripCard deal={{ status, number: 1, role: "buyer", priceTotal: 120,
    erip: { url, status: state } } as Deal} threadId="chat" update={() => {}} />;
  const view = render(card("PENDING_SELLER", "pending"));
  expect(view.queryByRole("link")).toBeNull();
  view.rerender(card("WAITING_HANDOVER", "pending"));
  expect(view.getByRole("link").getAttribute("href")).toBe(url);
  expect(view.container.querySelector("svg")).toBeTruthy();
  for (const state of ["review","paid","rejected"]) {
    view.rerender(card("WAITING_HANDOVER", state));
    expect(view.queryByRole("link")).toBeNull();
  }
});
