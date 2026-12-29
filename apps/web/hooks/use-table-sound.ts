"use client";

import { useEffect, useRef, useState } from "react";
import type { PresentationState } from "../lib/turn-feedback.ts";
import { cueGain, previewSlap, samples, tableCues, type SoundLevel } from "../lib/table-sound.ts";

const preference = "gostop.table-sound";
const volumeKey = "gostop.volume";

function createPlayer() {
  let context: AudioContext | null = null;
  let strip: AudioBuffer | null = null;
  const voices = new Set<AudioBufferSourceNode>();
  function silence() {
    for (const voice of voices) voice.stop();
    voices.clear();
  }
  // Browsers require a user gesture. Decoding is off the play path and
  // a slow download never queues old hits for playback.
  function unlock() {
    if (!window.AudioContext || document.hidden) return;
    try {
      if (!context) {
        const audio = new AudioContext({ latencyHint: "interactive" });
        context = audio;
        void fetch("/assets/audio/hwatu.wav")
          .then((response) => response.arrayBuffer())
          .then((data) => audio.decodeAudioData(data))
          .then((buffer) => {
            strip = buffer;
          })
          .catch(() => {
            /* Gameplay remains available without audio. */
          });
      }
      if (context.state !== "running") void context.resume().catch(() => {});
    } catch {
      /* Audio may be disabled by the browser. */
    }
  }
  function play(cues: ReturnType<typeof tableCues>, level: SoundLevel) {
    const audio = context;
    if (level === "off" || !audio || !strip || audio.state !== "running" || document.hidden)
      return false;
    const start = audio.currentTime;
    for (const cue of cues) {
      const source = audio.createBufferSource();
      source.buffer = strip;
      source.playbackRate.value = cue.rate;
      const gain = audio.createGain();
      gain.gain.value = cueGain(level, cue);
      source.connect(gain).connect(audio.destination);
      source.onended = () => {
        voices.delete(source);
        source.disconnect();
        gain.disconnect();
      };
      voices.add(source);
      const [offset, length] = samples[cue.sample];
      source.start(start + cue.delay / 1000, offset, length);
    }
    return true;
  }
  return {
    unlock,
    play,
    silence,
    dispose() {
      silence();
      void context?.close().catch(() => {});
    },
  };
}

export function useTableSound({ client, feedback, dealId }: PresentationState) {
  const [enabled, setEnabled] = useState(true);
  const [volume, setVolume] = useState<"soft" | "full">("full");
  const level: SoundLevel = enabled ? volume : "off";
  const player = useRef<ReturnType<typeof createPlayer> | null>(null);
  const last = useRef<string | null>(null);

  useEffect(() => {
    try {
      setEnabled(localStorage.getItem(preference) !== "off");
      setVolume(localStorage.getItem(volumeKey) === "soft" ? "soft" : "full");
    } catch {
      /* In-memory preference only. */
    }
    const audio = createPlayer();
    player.current = audio;
    const visibility = () => {
      if (document.hidden) audio.silence();
    };
    document.addEventListener("visibilitychange", visibility);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      audio.dispose();
      player.current = null;
    };
  }, []);
  useEffect(() => {
    if (!enabled) return;
    const unlock = () => player.current?.unlock();
    window.addEventListener("click", unlock, true);
    window.addEventListener("keydown", unlock, true);
    return () => {
      window.removeEventListener("click", unlock, true);
      window.removeEventListener("keydown", unlock, true);
    };
  }, [enabled]);

  const paused =
    client.connection !== "connected" || !client.room || !!client.room.disconnected.length;
  useEffect(() => {
    const event = dealId ?? feedback?.id ?? null;
    if (!enabled || paused || !event) player.current?.silence();
    else if (event !== last.current) player.current?.play(tableCues(feedback, dealId), level);
    last.current = event;
  }, [enabled, paused, feedback, dealId, level]);
  function select(level: SoundLevel) {
    player.current?.silence();
    if (level !== "off") {
      player.current?.unlock();
      setVolume(level);
    }
    setEnabled(level !== "off");
    try {
      localStorage.setItem(preference, level === "off" ? "off" : "on");
      if (level !== "off") localStorage.setItem(volumeKey, level);
    } catch {
      /* Storage is optional. */
    }
  }
  return {
    enabled,
    level,
    select,
    toggle: () => select(enabled ? "off" : volume),
    preview: () => {
      player.current?.silence();
      return player.current?.play([previewSlap], level) ?? false;
    },
  };
}
