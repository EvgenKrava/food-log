import { PLATE_ITEMS_MAX, PlateReadingSchema, type PlateReading } from '@foodlog/contracts';
import { z } from 'zod';
import { askAboutPhoto, bedrock, DEFAULT_PHOTO_MODEL, type ConverseSender } from './photo-model.ts';
import type { LabelImage, PlateHints, PlateReader } from './ports.ts';

const PlateOutputSchema = z.object({
  isFood: z.boolean().describe('false if the photo shows no food or drink'),
  items: z
    .array(
      z.object({
        name: z
          .string()
          .describe(
            'Short everyday name of the food in the requested language, e.g. "Borscht with sour cream" when it is English',
          ),
        grams: z.number().describe('Estimated weight of this portion in grams (ml for drinks)'),
        kcal: z.number().describe('Typical energy in kcal per 100 g of this food as served'),
        protein: z.number().describe('Protein in grams per 100 g'),
        fat: z.number().describe('Fat in grams per 100 g'),
        carbs: z.number().describe('Carbohydrates in grams per 100 g'),
      }),
    )
    .describe(
      `Each separate food or drink, at most ${PLATE_ITEMS_MAX}; empty when isFood is false`,
    ),
});

const LANGUAGE: Record<PlateHints['language'], string> = {
  uk: 'Ukrainian',
  en: 'English',
  ru: 'Russian',
};

const system = (
  language: string,
) => `You estimate what a person is about to eat from a photo of a plate or table.
List every separate food or drink that is actually served for eating (sauce or sour cream counts; plates, cutlery and packaging do not).
Split a plate into its components when they are clearly separate (e.g. buckwheat, cutlet, salad), but keep a mixed dish such as soup, pasta or a salad as one item.
For each, estimate the portion weight in grams from its size against the plate, cutlery or hands, and give typical home-cooked values per 100 g.
Prefer realistic Ukrainian and Eastern European home cooking when unsure. Name the foods in ${language}.
If the person adds a note, trust it over what you see.`;

export class BedrockPlateReader implements PlateReader {
  private readonly model: string;
  private readonly client: ConverseSender;

  constructor(model = DEFAULT_PHOTO_MODEL, client: ConverseSender = bedrock()) {
    this.model = model;
    this.client = client;
  }

  async read(image: LabelImage, { note, language }: PlateHints): Promise<PlateReading> {
    const names = LANGUAGE[language];
    return PlateReadingSchema.parse(
      await askAboutPhoto(this.client, {
        model: this.model,
        image,
        system: system(names),
        prompt: `What is on this plate?${note ? ` Note from me: ${note}` : ''}\nWrite every food name in ${names}.`,
        schema: PlateOutputSchema,
        reader: 'plate reader',
      }),
    );
  }
}
