import { pipeline } from '@huggingface/transformers';
import { TONE_CONFIG } from '../utils/config.js';
import { logError } from '../utils/common';

const GENERATION_CONFIG = {
  max_new_tokens: 64,
  temperature: 0.35,
  top_p: 0.7,
  do_sample: true,
};

function buildPrompt(vegetableName, tone) {
  const toneLabel = tone || TONE_CONFIG.defaultTone;

  return `Describe vegetable ${vegetableName} in ${toneLabel} way with one sentences. Focus on its health benefits or unique characteristics.`;
}

function normalizeFact(text, vegetableName) {
  if (!text || typeof text !== 'string') return null;

  let fact = text
    .replace(/^["'\s]+|["'\s]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!fact) return null;

  const match = fact.match(/^[^.!?]+[.!?]?/);
  if (match) {
    fact = match[0].trim();
  }

  const mentionsVegetable = fact.toLowerCase().includes(vegetableName.toLowerCase());
  if (!mentionsVegetable) {
    fact = `${vegetableName}: ${fact}`;
  }

  return fact || null;
}

export class RootFactsService {
  constructor() {
    this.pipe = null;
    this.loaded = false;
    this.generating = false;
    this.tone = TONE_CONFIG.defaultTone;
    this.backend = null;
    this.lastLabel = null;
  }

  async loadModel() {
    const modelId = 'Xenova/LaMini-Flan-T5-77M';

    this.pipe = await pipeline('text2text-generation', modelId, {
      device: 'wasm',
    });

    this.loaded = true;
  }

  setTone(tone) {
    if (TONE_CONFIG.availableTones.some((t) => t.value === tone)) {
      this.tone = tone;
    }
  }

  async generateFacts(label) {
    if (this.generating) return null;
    if (!label || typeof label !== 'string') return null;

    const trimmed = label.trim();
    if (!trimmed) return null;

    this.generating = true;
    this.lastLabel = trimmed;

    try {
      const prompt = buildPrompt(trimmed, this.tone);

      const result = await this.pipe(prompt, GENERATION_CONFIG);
      const output = result[0]?.generated_text || null;

      if (this.lastLabel !== trimmed) return null;

      return normalizeFact(output, trimmed);
    } catch (err) {
      logError('Fun fact generation failed', err);
      return null;
    } finally {
      this.generating = false;
    }
  }

  isReady() {
    return this.loaded;
  }
}
