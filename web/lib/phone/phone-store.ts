// The phone's Home (agents, computers, recent runs, usage) and Runs pages: which one shows, the computers and the usage the
// board reads for them. The runs and agents are the side menu's data (lib/rail). components/phone/phone-home.tsx draws it.
import { create } from "zustand";
import type { Computer, Net, Usage } from "./phone-home.ts";

export type PhoneMode = "home" | "device" | null;
export const usePhone = create<{
  mode: PhoneMode;
  net: Net;
  /** The other computers on the tailnet with a kaizen board; null until the first answer. */
  boards: Computer[] | null;
  usage: Usage[];
  allDevices: boolean;
}>()(() => ({
  mode: null,
  net: { self: null, tailscale: false },
  boards: null,
  usage: [],
  allDevices: false,
}));
const fetchNet = async () => {
  try {
    const [p, u] = await Promise.all([
      fetch("/phone").then((r) => r.json()),
      fetch("/usage").then((r) => (r.ok ? r.json() : [])),
    ]);
    usePhone.setState({
      net: { self: p.self ?? null, tailscale: !!p.tailscale },
      usage: u,
    });
  } catch {
    /* the page keeps what it had */
  }
};
// Finding them asks each computer, so it is read when the list shows (a phone's Home, the footer's switch), not on a timer.
export async function loadBoards() {
  try {
    const r = await fetch("/boards");
    if (r.ok) usePhone.setState({ boards: await r.json() });
  } catch {
    /* the list keeps what it had */
  }
}
// Home (computers) or Runs (this machine); null when neither shows. Home reads the computers each time it opens.
export function openPhone(mode: PhoneMode) {
  usePhone.setState({ mode });
  if (mode === "home") {
    void fetchNet();
    void loadBoards();
  }
}
export const toggleDevices = () => usePhone.setState((s) => ({ allDevices: !s.allDevices }));
