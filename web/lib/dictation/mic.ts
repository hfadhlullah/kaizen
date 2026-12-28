// The microphone dictation uses, per browser (Settings → Keyboard & Dictation picks it). No choice means the system default.
const KEY = "kz-mic";
export const savedMic = () => {
  try {
    return localStorage.getItem(KEY) || "";
  } catch {
    return "";
  }
};
export const saveMic = (id: string) => {
  try {
    localStorage.setItem(KEY, id);
  } catch {
    /* this browser keeps nothing */
  }
};
// Sending by itself: how many quiet seconds after the last word, per browser. 0 is off.
export const SEND_AFTER = [0, 2, 3, 5] as const;
export const sendAfter = () => {
  try {
    const n = Number(localStorage.getItem("kz-send-after") ?? 3);
    return (SEND_AFTER as readonly number[]).includes(n) ? n : 3;
  } catch {
    return 3;
  }
};
export const saveSendAfter = (n: number) => {
  try {
    localStorage.setItem("kz-send-after", String(n));
  } catch {
    /* this browser keeps nothing */
  }
};
export const micAudio = (device = "") => ({
  channelCount: 1,
  noiseSuppression: true,
  echoCancellation: true,
  ...(device ? { deviceId: { exact: device } } : {}),
});

// An unplugged choice falls back to the default, and says so. Anything else is the caller's.
export async function openMic(get: (audio: object) => Promise<MediaStream>, device: string, warn: (m: string) => void) {
  try {
    return await get(micAudio(device));
  } catch (err: any) {
    if (!device || err?.name !== "OverconstrainedError") throw err;
    warn("Chosen microphone not found. Using the default");
    return get(micAudio());
  }
}

// Calls `cb` when the inputs may have changed: one was plugged in or out, or the microphone was allowed (they have names then).
export function onMics(cb: () => void) {
  const md = navigator.mediaDevices;
  md?.addEventListener?.("devicechange", cb);
  let perm: PermissionStatus | null = null,
    off = false;
  void navigator.permissions?.query({ name: "microphone" as PermissionName }).then(
    (p) => !off && (perm = p).addEventListener("change", cb),
    () => {},
  );
  return () => {
    off = true;
    md?.removeEventListener?.("devicechange", cb);
    perm?.removeEventListener("change", cb);
  };
}
// The inputs to pick from. Device names appear only once the browser has microphone permission.
export async function listMics(): Promise<{ id: string; label: string }[]> {
  if (!navigator.mediaDevices?.enumerateDevices) return [];
  const all = await navigator.mediaDevices.enumerateDevices().catch(() => []);
  return all
    .filter((d) => d.kind === "audioinput" && d.deviceId && d.deviceId !== "default")
    .map((d, i) => ({ id: d.deviceId, label: d.label || `Microphone ${i + 1}` }));
}
