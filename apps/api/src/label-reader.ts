import { LabelReadingSchema, type LabelReading } from '@foodlog/contracts';
import { z } from 'zod';
import { askAboutPhoto, bedrock, DEFAULT_PHOTO_MODEL, type ConverseSender } from './photo-model.ts';
import type { LabelImage, LabelReader } from './ports.ts';

// The model is asked for every property, so "not printed" is null here and becomes
// undefined in the LabelReading the domain consumes.
const n = (what: string) => z.number().nullable().describe(what);
const LabelOutputSchema = z.object({
  readable: z
    .boolean()
    .describe('false if the photo is not a nutrition label or is too blurry to read'),
  name: z.string().nullable().describe('Product name as printed, in its original language'),
  brand: z.string().nullable().describe('Brand or manufacturer, if printed'),
  barcode: z.string().nullable().describe('EAN/UPC digits if a barcode number is legible'),
  basis: z
    .enum(['per100g', 'perServing'])
    .describe(
      'Which column the numbers below come from; prefer the per 100 g / 100 ml column when present',
    ),
  servingSizeG: n(
    'Serving size in grams (or ml), only when basis is perServing or a serving is printed',
  ),
  energyKcal: n('Energy in kcal for the chosen basis'),
  energyKj: n('Energy in kJ for the chosen basis, if printed'),
  protein: n('Protein in grams'),
  fat: n('Total fat in grams'),
  carbs: n('Total carbohydrates in grams (not just sugars)'),
});
type LabelOutput = z.infer<typeof LabelOutputSchema>;

const SYSTEM = `You read photos of food packaging nutrition labels (often Ukrainian, Russian, Polish or English).
Report exactly what is printed for one basis column; do not compute or convert anything.
Use a dot as the decimal separator (8,5 on the label is 8.5). Use null for any value that is not printed or not legible.
If the label shows both per 100 g and per serving, use per 100 g.`;

export class BedrockLabelReader implements LabelReader {
  private readonly model: string;
  private readonly client: ConverseSender;

  constructor(model = DEFAULT_PHOTO_MODEL, client: ConverseSender = bedrock()) {
    this.model = model;
    this.client = client;
  }

  async read(image: LabelImage): Promise<LabelReading> {
    return toReading(
      await askAboutPhoto(this.client, {
        model: this.model,
        image,
        system: SYSTEM,
        prompt: 'Read the nutrition facts from this label.',
        schema: LabelOutputSchema,
        reader: 'label reader',
      }),
    );
  }
}

export function toReading(raw: LabelOutput): LabelReading {
  const opt = <T>(v: T | null): T | undefined => (v === null ? undefined : v);
  const amount = (v: number | null): number | undefined => (v === null || v < 0 ? undefined : v);
  return LabelReadingSchema.parse({
    readable: raw.readable,
    name: opt(raw.name),
    brand: opt(raw.brand),
    barcode: opt(raw.barcode),
    basis: raw.basis,
    servingSizeG: raw.servingSizeG !== null && raw.servingSizeG > 0 ? raw.servingSizeG : undefined,
    energyKcal: amount(raw.energyKcal),
    energyKj: amount(raw.energyKj),
    protein: amount(raw.protein),
    fat: amount(raw.fat),
    carbs: amount(raw.carbs),
  });
}
