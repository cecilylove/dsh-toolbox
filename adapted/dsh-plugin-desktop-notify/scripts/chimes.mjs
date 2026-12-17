// Original glass-key cues. Run `node scripts/chimes.mjs` to rebuild the WAVs.
import { mkdirSync, writeFileSync } from "node:fs"

const rate = 44100
const folder = new URL("../sounds/", import.meta.url)
mkdirSync(folder, { recursive: true })

// [start in seconds, MIDI pitch, relative level, decay time]
const cues = {
  complete: [[0, 76, 0.82, 0.10], [0.122, 83, 1, 0.135]],
  pending: [[0, 81, 1, 0.063], [0.207, 81, 0.94, 0.085]],
  error: [[0, 74, 0.94, 0.11], [0.168, 67, 1, 0.14]],
}

function render(notes) {
  const [last, , , tail] = notes.at(-1)
  const samples = new Float64Array(Math.ceil((last + 5 * tail) * rate))
  for (const [start, pitch, level, decay] of notes) {
    const offset = Math.round(start * rate)
    const freq = 440 * 2 ** ((pitch - 69) / 12)
    for (let i = offset; i < samples.length; i++) {
      const t = (i - offset) / rate
      const phase = 2 * Math.PI * freq * t
      const attack = 1 - Math.exp(-t * 650)
      const body = Math.sin(phase) + 0.14 * Math.sin(phase * 1.003)
      const edge = 0.28 * Math.sin(phase * 2.005) + 0.115 * Math.sin(phase * 3.98)
      const strike = 0.09 * Math.sin(phase * 5.32) * Math.exp(-t * 95)
      const fade = Math.min(1, (samples.length - 1 - i) / (0.035 * rate))
      samples[i] += level * attack * fade * (body * Math.exp(-t / decay) + edge * Math.exp(-2.3 * t / decay) + strike)
    }
  }
  const peak = samples.reduce((p, x) => Math.max(p, Math.abs(x)), 0)
  const wav = Buffer.alloc(44 + samples.length * 2)
  wav.write("RIFF", 0)
  wav.writeUInt32LE(wav.length - 8, 4)
  wav.write("WAVEfmt ", 8)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(rate, 24)
  wav.writeUInt32LE(rate * 2, 28)
  wav.writeUInt16LE(2, 32)
  wav.writeUInt16LE(16, 34)
  wav.write("data", 36)
  wav.writeUInt32LE(wav.length - 44, 40)
  samples.forEach((x, i) => wav.writeInt16LE(Math.round(x / peak * 24500), 44 + 2 * i))
  return wav
}

for (const [name, notes] of Object.entries(cues)) writeFileSync(new URL(`${name}.wav`, folder), render(notes))
