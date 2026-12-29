import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AvatarCropper } from "./avatar-cropper";

vi.mock("./ui", () => ({
  Modal: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Button: ({ children, onClick }: React.ComponentProps<"button">) => <button onClick={onClick}>{children}</button>,
  Spinner: () => null,
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each([[1600, 900], [900, 1600]])("keeps the original %i × %i cover and exports only the selected pixels", async (width, height) => {
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("Image", class {
    naturalWidth = width;
    naturalHeight = height;
    onload?: () => void;
    set src(_url: string) { this.onload?.(); }
  });
  const drawImage = vi.fn();
  const getContext = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(callback => callback(new Blob()));
  const original = vi.fn();
  const save = vi.fn();
  const view = render(<AvatarCropper src="blob:cover" open cover onOriginal={original} onSave={save} onClose={vi.fn()} />);
  const submit = () => fireEvent.click(view.getByText("Сохранить"));
  submit();
  expect(original).toHaveBeenCalledOnce();
  expect(getContext).not.toHaveBeenCalled();

  fireEvent.change(view.getByLabelText("Масштаб"), { target: { value: "2" } });
  submit();
  await waitFor(() => expect(save).toHaveBeenCalledOnce());
  const args = drawImage.mock.calls[0].slice(1);
  [width / 4, height / 4, width / 2, height / 2, 0, 0, width / 2, height / 2].forEach((v, i) => expect(args[i]).toBeCloseTo(v));
});
