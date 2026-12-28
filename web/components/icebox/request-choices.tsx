import type { ReactElement } from "react";
import { KIND, sameName, setBoard, setOne, type Board, type IceItem } from "@lib/icebox";
import { ClientMark } from "@components/shared";
import { Icon } from "@web/ui";
import { ChoiceMenu, type Choice } from "./choice-menu.tsx";

// Where a request can be put: the Inbox, its project's collections, and a new one.
export const boardChoices = (item: IceItem, boards: Board[]): Choice[] => [
  { value: "", label: "Inbox", on: !item.board },
  ...boards
    .filter((b) => b.dir === item.dir)
    .map((b) => ({
      value: b.name,
      on: sameName(item.board, b.name),
      label: (
        <>
          {b.client && <ClientMark />}
          {b.name}
        </>
      ),
    })),
  {
    value: "\n",
    label: (
      <>
        <Icon name="plus" className="size-3.5" />
        New collection…
      </>
    ),
  },
];
// A request's Collection menu.
export function BoardMenu({ item, boards, children }: { item: IceItem; boards: Board[]; children: ReactElement }) {
  return (
    <ChoiceMenu label="Collection" choices={boardChoices(item, boards)} onPick={(v) => void setBoard(item, v)}>
      {children}
    </ChoiceMenu>
  );
}

// The kinds a request can have; the one set by hand is marked (not one a rule set).
export const kindChoices = (item: IceItem): Choice[] =>
  Object.entries(KIND).map(([value, label]) => ({ value, label, on: item.kind === value && item.sorted !== "rules" }));
export const pickKind = (item: IceItem, v: string) => void setOne(item, { op: "kind", kind: v }, `Kind: ${KIND[v]}`);
// A request's Kind menu: Client, Finding or People say.
export function KindMenu({ item, children }: { item: IceItem; children: ReactElement }) {
  return (
    <ChoiceMenu label="Kind" choices={kindChoices(item)} onPick={(v) => pickKind(item, v)}>
      {children}
    </ChoiceMenu>
  );
}
