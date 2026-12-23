import { invoke } from "@tauri-apps/api/core";
import { isTauri } from "./apiUrl";
import { defaultUiSettings } from "@/stores/settings";

function parseHex(color: string) {
  const value = color.replace("#", "");
  const normalized = value.length === 3 ? [...value].map(char => char + char).join("") : value;
  return [0, 2, 4].map(index => Number.parseInt(normalized.slice(index, index + 2), 16));
}

export function mixColor(color: string, base: string, percent: number) {
  const source = parseHex(color);
  const target = parseHex(base);
  const channels = source.map((value, index) => Math.round(value * percent / 100 + target[index]! * (1 - percent / 100)));
  return `#${channels.map(value => value.toString(16).padStart(2, "0")).join("")}`;
}

function relativeLuminance(color: string) {
  const channels = parseHex(color).map(value => {
    const channel = value / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return channels[0]! * 0.2126 + channels[1]! * 0.7152 + channels[2]! * 0.0722;
}

export function primaryInk(color: string) {
  const luminance = relativeLuminance(color);
  return luminance > 0.23 ? "#151515" : luminance > 0.179 ? "#000000" : "#ffffff";
}

export function accentTextColor(color: string, dark: boolean) {
  // 使用更接近文字按钮按下状态的中性色背景计算可读的强调文字。
  const surface = relativeLuminance(dark ? "#393939" : "#e6e8eb");
  const neutral = dark ? "#ffffff" : "#151515";
  for (let percent = 100; percent >= 0; percent -= 5) {
    const accent = mixColor(color, neutral, percent);
    const luminance = relativeLuminance(accent);
    const contrast = (Math.max(luminance, surface) + 0.05) / (Math.min(luminance, surface) + 0.05);
    if (contrast >= 4.5) return accent;
  }
  return neutral;
}

export function brandColors(primaryColor: string, dark: boolean) {
  if (primaryColor.toLowerCase() === defaultUiSettings.primaryColor) {
    return dark
      ? { start: "#ffe96b", middle: "#f7e35a", end: "#91e66e", ink: "#1d1d1d" }
      : { start: "#fff08a", middle: "#f8e77a", end: "#b0ea88", ink: "#1d1d1d" };
  }
  const base = dark ? "#141414" : "#fff";
  return {
    start: mixColor(primaryColor, base, dark ? 52 : 28),
    middle: mixColor(primaryColor, base, 40),
    end: mixColor(primaryColor, base, dark ? 28 : 54),
    ink: dark ? "#f7f8f5" : "#1d1d1d",
  };
}

function drawIcon(primaryColor: string, dark: boolean) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1024;
  const context = canvas.getContext("2d");
  if (!context) return;
  const colors = brandColors(primaryColor, dark);
  const gradient = context.createLinearGradient(160, 110, 880, 930);
  gradient.addColorStop(0, colors.start);
  gradient.addColorStop(0.52, colors.middle);
  gradient.addColorStop(1, colors.end);
  context.beginPath();
  context.roundRect(64, 64, 896, 896, 210);
  context.fillStyle = gradient;
  context.fill();
  context.beginPath();
  context.moveTo(300, 330);
  context.lineTo(512, 696);
  context.lineTo(724, 330);
  context.strokeStyle = colors.ink;
  context.lineWidth = 124;
  context.lineCap = "round";
  context.lineJoin = "round";
  context.stroke();
  return canvas.toDataURL("image/png");
}

let timer: number | undefined;
let pending: { primaryColor: string; dark: boolean } | undefined;
let appliedKey = "";
let applying = false;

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
  scheduleIconUpdate();
}

function scheduleIconUpdate() {
  if (timer !== undefined || applying) return;
  timer = window.setTimeout(async () => {
    timer = undefined;
    const current = pending;
    pending = undefined;
    if (!current) return;
    applying = true;
    try { await applyIcon(current.primaryColor, current.dark); }
    finally {
      applying = false;
      if (pending) scheduleIconUpdate();
    }
  }, 150);
}
