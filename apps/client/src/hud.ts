import type { WebGLInfo } from "three";

const byId = (id: string) => {
  const e = document.getElementById(id);
  if (!e) throw new Error(`#${id} missing`);
  return e;
};

export function createHud(onToggleNight: () => void) {
  const button = byId("time");
  const stats = byId("stats");
  let frames = 0;
  let since = performance.now();
  button.addEventListener("click", () => {
    onToggleNight();
    button.blur(); // Keep the keyboard on the game.
  });
  window.addEventListener("keydown", (e) => {
    if (e.repeat) return;
    if (e.code === "KeyN") onToggleNight();
    if (e.code === "KeyP") stats.hidden = !stats.hidden;
  });
  return {
    setNight(isNight: boolean) {
      button.textContent = isNight ? "Day" : "Night";
    },
    /** The prayer whose time it is, and the hour by the sun. */
    setTime(name: string, hour: number) {
      const h = Math.floor(hour);
      const m = Math.floor((hour - h) * 60);
      const text = `${name} · ${h}:${String(m).padStart(2, "0")}`;
      if (button.textContent !== text) button.textContent = text;
    },
    frame(info: WebGLInfo, scale: number) {
      frames++;
      const now = performance.now();
      if (now - since < 500) return;
      const fps = Math.round((frames * 1000) / (now - since));
      frames = 0;
      since = now;
      const { calls, triangles } = info.render;
      const thousands = Math.round(triangles / 1000);
      stats.textContent = `${fps} fps · ${calls} draws · ${thousands}k tris · ${Math.round(scale * 100)}% res`;
    },
  };
}
