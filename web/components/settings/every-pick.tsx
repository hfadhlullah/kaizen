import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@web/ui";

export const EVERY: Record<string, { label: string; when: string }> = {
  day: { label: "day", when: "" },
  week: { label: "week", when: "On Mondays." },
  month: { label: "month", when: "On the 1st." },
};
// The word in a sentence that changes: "Back up every day".
export function EveryPick({
  id,
  value,
  disabled,
  onPick,
}: {
  id: string;
  value: string;
  disabled?: boolean;
  onPick: (every: string) => void;
}) {
  return (
    <Select value={value} disabled={disabled} onValueChange={onPick}>
      <SelectTrigger
        id={id}
        size="sm"
        aria-label="How often"
        className="gap-1 border-transparent bg-transparent px-1 font-semibold text-strong"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {Object.entries(EVERY).map(([k, v]) => (
          <SelectItem key={k} value={k}>
            {v.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
