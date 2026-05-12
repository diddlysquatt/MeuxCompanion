import { useRealtimeVoiceSession } from "../../hooks/useRealtimeVoiceSession";

interface VoiceSessionPanelProps {
  disabled?: boolean;
  characterId?: string;
  deviceId?: string;
  vadSensitivity?: number;
  showTranscript?: boolean;
}

export function VoiceSessionPanel({
  disabled = false,
  characterId,
  deviceId,
  vadSensitivity,
  showTranscript = true,
}: VoiceSessionPanelProps) {
  const session = useRealtimeVoiceSession();
  const active = session.connected || session.state === "requesting_token" || session.state === "connecting";
  const starting = session.state === "requesting_token" || session.state === "connecting";
  const startDisabledReason = disabled
    ? "Save an xAI realtime voice key before starting Live Voice"
    : starting
      ? "Live Voice session is connecting"
      : undefined;
  const actionTitle = startDisabledReason ?? (active ? "Stop Live Voice session" : "Start Live Voice session");

  return (
    <div className="rounded-xl border border-cyan-300/20 bg-cyan-500/10 p-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-[0.22em] text-cyan-100">
            Voice Session
          </div>
          <div className="mt-1 text-[11px] uppercase tracking-[0.18em] text-white/50">
            {session.state.replace(/_/g, " ")}
          </div>
        </div>
        <button
          type="button"
          disabled={disabled || starting}
          onClick={() => {
            if (active) session.stop();
            else void session.start({ characterId, deviceId, vadSensitivity });
          }}
          title={actionTitle}
          aria-label={active ? "Stop Live Voice session" : "Start Live Voice session"}
          className="rounded-full border border-cyan-200/35 bg-cyan-300/10 px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-cyan-50 transition hover:bg-cyan-300/20 disabled:cursor-not-allowed disabled:opacity-45"
        >
          {active ? "Stop" : "Start"}
        </button>
      </div>

      {disabled && (
        <div className="mt-2 rounded-lg border border-amber-300/25 bg-amber-400/10 px-3 py-2 text-[11px] text-amber-100/85">
          Save an xAI realtime key before starting Live Voice.
        </div>
      )}
      {session.token?.character_name && (
        <div className="mt-2 rounded-lg border border-cyan-300/15 bg-cyan-300/5 px-3 py-2 text-[10px] uppercase tracking-[0.18em] text-cyan-100/75">
          Context: {session.token.character_name}
          {session.saveState !== "idle" && (
            <span className="ml-2 text-cyan-100/45">· transcript {session.saveState}</span>
          )}
        </div>
      )}
      {session.error && (
        <div className="mt-2 rounded-lg border border-rose-300/25 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-100/85">
          {session.error}
        </div>
      )}
      {(active || session.micLevel > 0 || session.outputAudioActive) && (
        <div className="mt-2 grid grid-cols-2 gap-1.5 text-[10px] uppercase tracking-[0.18em] text-white/50">
          <div className="rounded-lg border border-white/10 bg-white/[0.02] px-2.5 py-2">
            <div>Mic</div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-cyan-300 transition-[width]"
                style={{ width: `${Math.round(session.micLevel * 100)}%` }}
              />
            </div>
          </div>
          <div className="rounded-lg border border-white/10 bg-white/[0.02] px-2.5 py-2">
            <div>Output</div>
            <div className="mt-1 font-semibold text-white/75">
              {session.outputAudioActive ? "playing" : "waiting"}
            </div>
          </div>
        </div>
      )}
      {showTranscript && session.transcript.length > 0 && (
        <div className="mt-2 max-h-32 space-y-1 overflow-y-auto rounded-lg border border-white/10 bg-white/[0.02] p-2 scrollbar-thin scrollbar-rose">
          {session.transcript.slice(-8).map((event, index) => (
            <div key={`${event.role}-${index}`} className="text-[11px] leading-relaxed text-white/70">
              <span className="mr-1 font-semibold uppercase tracking-[0.16em] text-cyan-100/70">{event.role}</span>
              {event.text}
              {event.partial && <span className="ml-1 text-white/35">...</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
