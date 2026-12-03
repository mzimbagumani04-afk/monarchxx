import { useState } from "react";

export default function JoinMateIdsStep({ mateIds, setMateIds, onSubmit, submitting }: any) {
  const filledCount = mateIds.filter((id: string) => id.trim() !== "").length;

  return (
    <div>
      <p>Fill only who you want. Leave the rest empty.</p>

      {mateIds.map((value: string, index: number) => (
        <input
          key={index}
          value={value}
          placeholder={`Player ${index + 1} - optional`}
          onChange={(e) => {
            const next = [...mateIds];
            next[index] = e.target.value;
            setMateIds(next);
          }}
        />
      ))}

      <button
        onClick={onSubmit}
        disabled={submitting || filledCount < 1}
      >
        {submitting ? "Joining..." : `SUBMIT - ${filledCount} players`}
      </button>
    </div>
  );
}
