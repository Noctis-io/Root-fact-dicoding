import { pipeline } from '@huggingface/transformers';
import { TONE_CONFIG } from '../utils/config.js';
import { logError } from '../utils/common';

const GENERATION_CONFIG = {
  max_new_tokens: 64,
  temperature: 0.2,
  top_p: 0.85,
  do_sample: true,
};

const VEGETABLE_CONTEXT = {
  Beetroot: 'Beetroot is a root vegetable rich in folate and manganese. Its deep red color comes from betalain pigments that act as antioxidants.',
  Paprika: 'Paprika is a spice made from grinding dried peppers. It is rich in vitamin C and vitamin A and adds color and flavor to dishes.',
  Cabbage: 'Cabbage is a leafy vegetable from the Brassica family. It is high in vitamin K and vitamin C and can be eaten raw, fermented, or cooked.',
  Carrot: 'Carrots are root vegetables rich in beta-carotene, which the body converts to vitamin A. They are good for eye health and can be eaten raw or cooked.',
  Cauliflower: 'Cauliflower is a cruciferous vegetable low in calories but high in fiber, vitamin C, and vitamin K. It can be roasted, riced, or used as a low-carb alternative.',
  Chilli: 'Chillies contain capsaicin, which gives them their heat. They are rich in vitamin C and vitamin A and are used to add spice to dishes worldwide.',
  Corn: 'Corn is a cereal grain that is a good source of fiber, vitamin C, and B vitamins. It can be eaten on the cob, popped, or ground into flour.',
  Cucumber: 'Cucumber has very high water content, about 96%. It is low in calories and contains vitamin K and potassium. It is often eaten raw in salads.',
  eggplant: 'Eggplant is a purple vegetable from the nightshade family. It is low in calories and a good source of fiber and antioxidants like nasunin.',
  Garlic: 'Garlic is a bulb vegetable known for its strong flavor. It contains allicin, a compound with potential health benefits, and is used as a seasoning worldwide.',
  Ginger: 'Ginger is a rhizome used as a spice and for medicinal purposes. It contains gingerol, which has anti-inflammatory properties, and is common in Asian cuisine.',
  Lettuce: 'Lettuce is a leafy vegetable with high water content and low calories. It provides small amounts of vitamin A and vitamin K and is used in salads and sandwiches.',
  Onion: 'Onion is a bulb vegetable that contains quercetin, an antioxidant with anti-inflammatory properties. It is used as a flavor base in many cuisines.',
  Peas: 'Peas are small green legumes rich in plant-based protein, fiber, and vitamins A, C, and K. They are often used in soups, stews, and as a side dish.',
  Potato: 'Potato is a starchy root vegetable and a good source of vitamin C, potassium, and vitamin B6. It can be boiled, baked, fried, or mashed.',
  Turnip: 'Turnip is a root vegetable from the Brassica family with a slightly peppery flavor. It is low in calories and a good source of vitamin C and fiber.',
  Soybean: 'Soybean is a legume native to East Asia, rich in complete protein, fiber, and healthy fats. It is used to make tofu, tempeh, soy milk, and many other products.',
  Spinach: 'Spinach is a leafy green rich in iron, vitamin K, vitamin A, and folate. It is low in calories and high in antioxidants, eaten raw or cooked.',
};

function buildPrompt(vegetableName, tone) {
  const context = VEGETABLE_CONTEXT[vegetableName];
  if (!context) return `Fact about ${vegetableName}:`;

  const toneInstruction = {
    normal: 'Use a neutral and informative tone.',
    funny: 'Use a lighthearted and fun tone.',
    professional: 'Use a formal and educational tone.',
    casual: 'Use a relaxed and conversational tone.',
  }[tone] || 'Use a neutral and informative tone.';

  return `Grounded context: ${context}

Task: Write one short sentence about ${vegetableName} using ONLY the context above.
Rules:
- Use only information from the grounded context
- Do not add any outside knowledge
- Start directly with the sentence
- ${toneInstruction}

Sentence:`;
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
    this.lastGenerationId = null;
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
    const generationId = Date.now();
    this.lastGenerationId = generationId;

    try {
      const prompt = buildPrompt(trimmed, this.tone);

      const result = await this.pipe(prompt, GENERATION_CONFIG);
      const output = result[0]?.generated_text || null;

      if (this.lastGenerationId !== generationId) return null;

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
