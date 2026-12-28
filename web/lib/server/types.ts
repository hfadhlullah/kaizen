// The shapes the server's reads carry and the side menu lists (the cards' own shape stays loose, as /state sends it).
// /state `agents`: one entry per open agent terminal.
export type Agent = {
  key: string;
  dir: string;
  ws?: string;
  agent?: string;
  name: string;
  run?: string;
  asking: boolean;
  busy: boolean;
  last?: string;
  at?: number;
  born?: number;
  land?: string;
};

export type RailTask = {
  id: string;
  dir: string;
  title: string;
  status?: string;
  created?: number;
  updatedAt?: number | string;
  activeRun?: string | null;
  runs?: (string | { id: string })[];
  runIds?: string[];
  legacy?: { kind: string; id?: string };
  attention: { category: string; reason: string; action: string; abandoned?: boolean };
  agents?: { agent: string; state: string; current: boolean }[]; // the tools that worked on it, from its runs
};
// A folder in the Projects folder setting that kaizen has not been used in yet (no .kaizen): `dir` is where its .kaizen would be.
export type Folder = { dir: string; label: string };
// What the side menu and the phone's pages draw (/state?all=1 and /tasks?all=1).
export type RailData = { cards: any[]; projects: any[]; agents: Agent[]; tasks: RailTask[] | null; fresh?: Folder[] };
