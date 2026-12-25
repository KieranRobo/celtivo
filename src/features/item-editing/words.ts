/** "leg 1: no flight number" → "Leg 1: no flight number." */
export const sentence = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
