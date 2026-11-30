"use client";

import { REPLAY_EVENT } from "./intro/Intro";

export default function ReplayButton({ label = "Replay the intro" }: { label?: string }) {
  return (
    <button
      type="button"
      className="replay"
      onClick={() => window.dispatchEvent(new Event(REPLAY_EVENT))}
    >
      {label}
    </button>
  );
}
