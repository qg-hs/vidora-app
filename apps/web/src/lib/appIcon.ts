import { invoke } from "@tauri-apps/api/core";
import { isTauri } from "./apiUrl";

function parseHex(color: string) {
  const value = color.replace("#", "");
  const normalized = value.length === 3 ? [...value].map(char => char + char).join("") : value;
  return [0, 2, 4].map(index => Number.parseInt(normalized.slice(index, index + 2), 16));
}

// 与 appearance.ts 的 color-mix(in srgb, ...) 保持同一套混色比例。
function mixColor(color: string, base: string, percent: number) {
  const source = parseHex(color);
  const target = parseHex(base);
  const channels = source.map((value, index) => Math.round(value * percent / 100 + target[index]! * (1 - percent / 100)));
  return `rgb(${channels.join(", ")})`;
}

function drawIcon(primaryColor: string, dark: boolean) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1024;
  const context = canvas.getContext("2d");
  if (!context) return;
  const base = dark ? "#141414" : "#fff";
  const gradient = context.createLinearGradient(160, 110, 880, 930);
  gradient.addColorStop(0, mixColor(primaryColor, base, dark ? 52 : 28));
  gradient.addColorStop(0.52, mixColor(primaryColor, base, 40));
  gradient.addColorStop(1, mixColor(primaryColor, base, dark ? 28 : 54));
  context.beginPath();
  context.roundRect(64, 64, 896, 896, 210);
  context.fillStyle = gradient;
  context.fill();
  context.beginPath();
  context.moveTo(300, 330);
  context.lineTo(512, 696);
  context.lineTo(724, 330);
  context.strokeStyle = dark ? "#f7f8f5" : "#1d1d1d";
  context.lineWidth = 124;
  context.lineCap = "round";
  context.lineJoin = "round";
  context.stroke();
  return canvas.toDataURL("image/png");
}

let timer: number | undefined;
let pending: { primaryColor: string; dark: boolean } | undefined;
let appliedKey = "";

async function applyIcon(primaryColor: string, dark: boolean) {
  const key = `${primaryColor.toLowerCase()}:${dark}`;
  if (key === appliedKey) return;
  try {
    const png = drawIcon(primaryColor, dark);
    if (!png) return;
    await invoke("set_app_icon", { png });
    appliedKey = key;
  } catch (error) {
    console.error("同步应用图标失败：", error);
  }
}

export function syncAppIcon(primaryColor: string, dark: boolean) {
  if (!isTauri()) return;
  pending = { primaryColor, dark };
  if (timer !== undefined) return;
  timer = window.setTimeout(() => {
    timer = undefined;
    const current = pending;
    pending = undefined;
    if (current) void applyIcon(current.primaryColor, current.dark);
  }, 150);
}
