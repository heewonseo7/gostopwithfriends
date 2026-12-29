"use client";

import { useEffect, useRef, useState } from "react";
import type { PresentationState } from "../lib/turn-feedback.ts";
import { samples, tableCues } from "../lib/table-sound.ts";

const preference = "gostop.table-sound";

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
  function play(cues: ReturnType<typeof tableCues>) {
    const audio = context;
    if (!audio || !strip || audio.state !== "running" || document.hidden) return;
    const start = audio.currentTime;
    for (const cue of cues) {
      const source = audio.createBufferSource();
      source.buffer = strip;
      source.playbackRate.value = cue.rate;
      const gain = audio.createGain();
      gain.gain.value = cue.level;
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
  const player = useRef<ReturnType<typeof createPlayer> | null>(null);
  const last = useRef<string | null>(null);

  useEffect(() => {
    try {
      setEnabled(localStorage.getItem(preference) !== "off");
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
    else if (event !== last.current) player.current?.play(tableCues(feedback, dealId));
    last.current = event;
  }, [enabled, paused, feedback, dealId]);
  const toggle = () => {
    if (enabled) player.current?.silence();
    else player.current?.unlock();
    setEnabled(!enabled);
    try {
      localStorage.setItem(preference, enabled ? "off" : "on");
    } catch {
      /* Storage is optional. */
    }
  };
  return { enabled, toggle };
}
