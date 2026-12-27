import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { blank } from "./shipping";
import { Points } from "./shipping-services";

vi.mock("swr", () => ({
  default: (key: unknown) => ({
    data: key ? [{ city: "Минск", code: "220021", address: "ОПС 220021, Партызанскі праспект, 107", postalCode: "220021", lat: 53, lon: 27 }] : undefined,
  }),
}));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

test.each(["список", "карта"])("полный адрес отделения без дублирования города — %s", mode => {
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  const save = vi.fn();
  function Form() {
    const [a, set] = useState(blank());
    return <Points a={a} change={value => { save(value); set(value); }} />;
  }
  render(<Form />);
  const field = screen.getByRole("textbox") as HTMLTextAreaElement;
  fireEvent.change(field, { target: { value: "220021" } });
  if (mode === "карта") {
    fireEvent.click(screen.getByText("На карте"));
    fireEvent.click(screen.getByText(/Выбрать ·/));
  } else {
    fireEvent.click(screen.getByText("Минск,"));
  }
  const address = "ОПС 220021, Партызанскі праспект, 107";
  expect(field.value).toBe("Минск, " + address);
  expect(save).toHaveBeenLastCalledWith(expect.objectContaining({ city: "Минск", address, pointCode: "220021", postalCode: "220021" }));
  fireEvent.change(field, { target: { value: "Другой адрес" } });
  expect(field.value).toBe("Другой адрес");
});

