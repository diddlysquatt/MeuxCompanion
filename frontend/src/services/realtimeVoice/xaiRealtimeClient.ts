export interface XaiRealtimeSessionToken {
  provider: "xai";
  character_id?: string;
  character_name?: string;
  model: string;
  voice: string;
  instructions?: string;
  websocket_url: string;
  browser_protocol_prefix: string;
  turn_detection: string;
  client_secret: unknown;
}

export type XaiRealtimeEventHandler = (event: Record<string, unknown>) => void;

export interface XaiRealtimeClientOptions {
  onMicLevel?: (level: number) => void;
  onOutputAudio?: (active: boolean) => void;
  onConnectionProblem?: (message: string) => void;
}

function extractClientSecretValue(payload: unknown): string {
  if (!payload || typeof payload !== "object") return "";
  const record = payload as Record<string, unknown>;
  if (typeof record.value === "string") return record.value;
  const nested = record.client_secret;
  if (nested && typeof nested === "object" && typeof (nested as Record<string, unknown>).value === "string") {
    return String((nested as Record<string, unknown>).value);
  }
  if (typeof record.secret === "string") return record.secret;
  return "";
}

function base64FromInt16(samples: Int16Array): string {
  const bytes = new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength);
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const chunk = bytes.subarray(offset, offset + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function int16FromBase64(base64: string): Int16Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Int16Array(bytes.buffer);
}

function downsampleTo24Khz(input: Float32Array, inputSampleRate: number): Float32Array {
  const targetSampleRate = 24000;
  if (inputSampleRate === targetSampleRate) return input;
  if (inputSampleRate < targetSampleRate) return input;

  const ratio = inputSampleRate / targetSampleRate;
  const outputLength = Math.max(1, Math.round(input.length / ratio));
  const output = new Float32Array(outputLength);
  for (let i = 0; i < outputLength; i += 1) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j += 1) {
      sum += input[j];
      count += 1;
    }
    output[i] = count > 0 ? sum / count : input[start] || 0;
  }
  return output;
}

function floatToPcm16(input: Float32Array): Int16Array {
  const output = new Int16Array(input.length);
  for (let i = 0; i < input.length; i += 1) {
    const sample = Math.max(-1, Math.min(1, input[i]));
    output[i] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
  }
  return output;
}

function audioDeltaFromEvent(event: Record<string, unknown>): string {
  if (typeof event.delta === "string") return event.delta;
  if (typeof event.audio === "string") return event.audio;
  const item = event.item;
  if (item && typeof item === "object" && typeof (item as Record<string, unknown>).audio === "string") {
    return String((item as Record<string, unknown>).audio);
  }
  return "";
}

export class XaiRealtimeClient {
  private socket: WebSocket | null = null;
  private readonly handlers = new Set<XaiRealtimeEventHandler>();
  private readonly token: XaiRealtimeSessionToken;
  private readonly options: XaiRealtimeClientOptions;
  private inputStream: MediaStream | null = null;
  private inputContext: AudioContext | null = null;
  private inputSource: MediaStreamAudioSourceNode | null = null;
  private inputProcessor: ScriptProcessorNode | null = null;
  private inputMute: GainNode | null = null;
  private outputContext: AudioContext | null = null;
  private nextOutputTime = 0;
  private activeOutputSources = new Set<AudioBufferSourceNode>();

  constructor(token: XaiRealtimeSessionToken, options: XaiRealtimeClientOptions = {}) {
    this.token = token;
    this.options = options;
  }

  connect(options: { vadSensitivity?: number } = {}): Promise<void> {
    const secret = extractClientSecretValue(this.token.client_secret);
    if (!secret) {
      return Promise.reject(new Error("xAI realtime session did not return a usable client secret."));
    }

    return new Promise((resolve, reject) => {
      const protocol = `${this.token.browser_protocol_prefix}${secret}`;
      const socket = new WebSocket(this.token.websocket_url, [protocol]);
      this.socket = socket;

      socket.onopen = () => {
        this.sendJson({
          type: "session.update",
          session: {
            voice: this.token.voice,
            instructions:
              this.token.instructions ||
              "You are the active companion in a private desktop app. Keep replies conversational and concise for live voice.",
            audio: {
              input: { format: { type: "audio/pcm", rate: 24000 } },
              output: { format: { type: "audio/pcm", rate: 24000 } },
            },
            turn_detection: {
              type: this.token.turn_detection || "server_vad",
              threshold: options.vadSensitivity ?? 0.55,
            },
          },
        });
        resolve();
      };
      socket.onerror = () => reject(new Error("xAI realtime WebSocket failed to connect."));
      socket.onclose = (event) => {
        if (event.code !== 1000) {
          const detail = event.reason ? `: ${event.reason}` : "";
          this.options.onConnectionProblem?.(`xAI realtime socket closed (${event.code})${detail}`);
        }
      };
      socket.onmessage = (message) => {
        try {
          const parsed = JSON.parse(String(message.data)) as Record<string, unknown>;
          this.handleAudioEvent(parsed);
          for (const handler of this.handlers) handler(parsed);
        } catch {
          for (const handler of this.handlers) handler({ type: "unparsed", data: message.data });
        }
      };
    });
  }

  async startMicrophone(deviceId?: string): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("This browser shell does not expose microphone capture.");
    }

    const audio: MediaTrackConstraints = deviceId
      ? { deviceId: { exact: deviceId }, echoCancellation: true, noiseSuppression: true, autoGainControl: true }
      : { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
    this.inputStream = await navigator.mediaDevices.getUserMedia({ audio });
    this.inputContext = new AudioContext();
    await this.inputContext.resume();

    this.inputSource = this.inputContext.createMediaStreamSource(this.inputStream);
    this.inputProcessor = this.inputContext.createScriptProcessor(4096, 1, 1);
    this.inputMute = this.inputContext.createGain();
    this.inputMute.gain.value = 0;

    this.inputProcessor.onaudioprocess = (event) => {
      const input = event.inputBuffer.getChannelData(0);
      let peak = 0;
      for (let i = 0; i < input.length; i += 1) {
        peak = Math.max(peak, Math.abs(input[i]));
      }
      this.options.onMicLevel?.(Math.min(1, peak * 3));

      const resampled = downsampleTo24Khz(input, this.inputContext?.sampleRate || 48000);
      const pcm = floatToPcm16(resampled);
      const audioBase64 = base64FromInt16(pcm);
      this.sendJson({ type: "input_audio_buffer.append", audio: audioBase64 });
    };

    this.inputSource.connect(this.inputProcessor);
    this.inputProcessor.connect(this.inputMute);
    this.inputMute.connect(this.inputContext.destination);
  }

  private async ensureOutputContext(): Promise<AudioContext> {
    if (!this.outputContext) {
      this.outputContext = new AudioContext({ sampleRate: 24000 });
      this.nextOutputTime = this.outputContext.currentTime;
    }
    if (this.outputContext.state === "suspended") {
      await this.outputContext.resume();
    }
    return this.outputContext;
  }

  private handleAudioEvent(event: Record<string, unknown>): void {
    const type = String(event.type || "");
    if (!type.includes("audio") || !type.includes("delta")) return;
    const delta = audioDeltaFromEvent(event);
    if (!delta) return;
    void this.playPcm16(delta);
  }

  private async playPcm16(base64Audio: string): Promise<void> {
    const context = await this.ensureOutputContext();
    const samples = int16FromBase64(base64Audio);
    const audioBuffer = context.createBuffer(1, samples.length, 24000);
    const channel = audioBuffer.getChannelData(0);
    for (let i = 0; i < samples.length; i += 1) {
      channel[i] = Math.max(-1, Math.min(1, samples[i] / 0x8000));
    }

    const source = context.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(context.destination);
    const startAt = Math.max(context.currentTime + 0.01, this.nextOutputTime);
    this.nextOutputTime = startAt + audioBuffer.duration;
    this.activeOutputSources.add(source);
    this.options.onOutputAudio?.(true);
    source.onended = () => {
      this.activeOutputSources.delete(source);
      if (this.activeOutputSources.size === 0) {
        this.options.onOutputAudio?.(false);
      }
    };
    source.start(startAt);
  }

  onEvent(handler: XaiRealtimeEventHandler): () => void {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  sendJson(payload: Record<string, unknown>): void {
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(payload));
    }
  }

  close(): void {
    this.inputProcessor?.disconnect();
    this.inputSource?.disconnect();
    this.inputMute?.disconnect();
    this.inputStream?.getTracks().forEach((track) => track.stop());
    void this.inputContext?.close();
    this.inputProcessor = null;
    this.inputSource = null;
    this.inputMute = null;
    this.inputStream = null;
    this.inputContext = null;
    for (const source of this.activeOutputSources) {
      try { source.stop(); } catch { /* source may already be stopped */ }
    }
    this.activeOutputSources.clear();
    this.options.onMicLevel?.(0);
    this.options.onOutputAudio?.(false);
    this.socket?.close();
    this.socket = null;
    this.handlers.clear();
  }
}

export async function requestXaiRealtimeSessionToken(characterId = "lilly"): Promise<XaiRealtimeSessionToken> {
  const response = await fetch("/api/voice/realtime/xai/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ character_id: characterId || "lilly" }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.detail || `xAI realtime session failed: ${response.status}`);
  }
  return data as XaiRealtimeSessionToken;
}
