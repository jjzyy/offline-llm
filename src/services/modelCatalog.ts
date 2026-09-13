import type { ModelCatalogEntry } from '../types';

// Curated tiers (decision D06). n_ctx sized per tier per D11: smaller models
// can afford a larger context window on the same RAM budget, so Best Quality
// gets a smaller default than Fast & Light / Balanced.
//
// minRecommendedRamGiB backs the D23 soft RAM warning. Each value is
// (model file size + KV cache at this n_ctx + native compute buffers + ~120MB
// RN/Hermes runtime overhead), divided by ~0.70 — the rough fraction of a
// device's total RAM iOS actually lets one foreground app use before
// jetsam-killing it (an engineering rule of thumb, not an Apple-documented
// constant). Only the Fast & Light compute-buffer figure is a real
// measurement (258.5 MiB, observed in this app's own llama.cpp load logs);
// Balanced and Best Quality are extrapolated from it by how compute buffers
// scale with hidden size and context length, not yet measured directly —
// worth replacing with real on-device numbers once those tiers get tested.
export const MODEL_CATALOG: ModelCatalogEntry[] = [
  {
    id: 'fast-llama-3.2-1b',
    tier: 'fast',
    tierLabel: 'Fast & Light',
    name: 'Llama 3.2 1B Instruct',
    tradeoff:
      'Loads in seconds and replies almost instantly. Weakest at nuance, cultural context, and longer reasoning — best for quick lookups and casual chat.',
    filename: 'Llama-3.2-1B-Instruct-Q4_K_M.gguf',
    downloadUrl:
      'https://huggingface.co/bartowski/Llama-3.2-1B-Instruct-GGUF/resolve/main/Llama-3.2-1B-Instruct-Q4_K_M.gguf?download=true',
    approxSizeBytes: 808 * 1024 * 1024,
    contextSize: 4096,
    minRecommendedRamGiB: 3,
  },
  {
    id: 'balanced-qwen2.5-3b',
    tier: 'balanced',
    tierLabel: 'Balanced',
    name: 'Qwen2.5 3B Instruct',
    tradeoff:
      'Noticeably better reasoning and language nuance than Fast & Light, while still replying quickly on most phones.',
    filename: 'Qwen2.5-3B-Instruct-Q4_K_M.gguf',
    downloadUrl:
      'https://huggingface.co/bartowski/Qwen2.5-3B-Instruct-GGUF/resolve/main/Qwen2.5-3B-Instruct-Q4_K_M.gguf?download=true',
    approxSizeBytes: Math.round(1.93 * 1024 * 1024 * 1024),
    contextSize: 4096,
    minRecommendedRamGiB: 5,
  },
  {
    id: 'best-qwen2.5-7b',
    tier: 'best',
    tierLabel: 'Best Quality',
    name: 'Qwen2.5 7B Instruct',
    tradeoff:
      'Closest to a "real" LLM feel. Slower per response and a bigger download — needs a modern iPhone with enough RAM (see warning before downloading).',
    filename: 'Qwen2.5-7B-Instruct-Q4_K_M.gguf',
    downloadUrl:
      'https://huggingface.co/bartowski/Qwen2.5-7B-Instruct-GGUF/resolve/main/Qwen2.5-7B-Instruct-Q4_K_M.gguf?download=true',
    approxSizeBytes: Math.round(4.68 * 1024 * 1024 * 1024),
    contextSize: 2048,
    minRecommendedRamGiB: 8,
  },
];

export function getCatalogEntry(id: string): ModelCatalogEntry | undefined {
  return MODEL_CATALOG.find(entry => entry.id === id);
}
