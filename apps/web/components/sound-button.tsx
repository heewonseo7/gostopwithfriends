import type { GameSession } from "../hooks/use-game-session.ts";

export function SoundButton({ sound }: Pick<GameSession, "sound">) {
  return (
    <button
      type="button"
      className="sound-button"
      aria-label="Card sounds"
      aria-pressed={sound.enabled}
      title={sound.enabled ? "Mute card sounds" : "Turn on card sounds"}
      onClick={sound.toggle}
    >
      <svg
        aria-hidden="true"
        width="21"
        height="21"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M3 9h4l5-4v14l-5-4H3z" fill="currentColor" />
        {sound.enabled ? (
          <path d="M16 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14" />
        ) : (
          <path d="m16 9 6 6m0-6-6 6" />
        )}
      </svg>
    </button>
  );
}
