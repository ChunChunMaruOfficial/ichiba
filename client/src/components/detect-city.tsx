"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { IconPin } from "./ui";

// Match locally. Only the chosen city can become part of the profile.
const centers: Record<string, [number, number]> = {
  Минск: [53.90, 27.56], Брест: [52.10, 23.69], Витебск: [55.19, 30.20],
  Гомель: [52.43, 30.99], Гродно: [53.67, 23.83], Могилёв: [53.90, 30.33],
  Бобруйск: [53.14, 29.22], Барановичи: [53.13, 26.02], Борисов: [54.23, 28.50], Пинск: [52.12, 26.10],
};

export function DetectCity({ onPick }: { onPick: (city: string) => void }) {
  const [status, setStatus] = useState("");
  const button = useRef<HTMLButtonElement>(null);
  const pick = useRef(onPick);
  useLayoutEffect(() => { pick.current = onPick; }, [onPick]);
  const busy = status === "Определяем…";
  function locate() {
    const fail = () => setStatus("Выберите город вручную");
    if (!navigator.geolocation) return fail();
    setStatus("Определяем…");
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (!button.current) return;
      const { latitude, longitude, accuracy } = coords;
      const [city, km] = Object.entries(centers).map(([name, [lat, lon]]) =>
        [name, 111 * Math.hypot(lat - latitude, (lon - longitude) * Math.cos(lat * Math.PI / 180))] as const
      ).sort((a, b) => a[1] - b[1])[0];
      if (km > 25 || accuracy > 25000) return fail();
      pick.current(city);
      setStatus("");
    }, fail, { timeout: 8000, maximumAge: 120000 });
  }
  return (
    <div className="flex flex-wrap items-center gap-x-2 text-sm">
      <button type="button" ref={button} disabled={busy} onClick={locate} className="inline-flex min-h-9 items-center gap-1 text-indigo hover:underline">
        <IconPin className="size-4" />{busy ? status : "Определить город"}
      </button>
      <span role="status" className="text-muted">{!busy && status}</span>
    </div>
  );
}
