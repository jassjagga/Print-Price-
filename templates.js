export const types = {
  was: 'Was Price',
  save: 'Save Was Price',
  clearance: '% Clearance',
  produceWas: 'Produce Was Price',
  produceLb: 'Produce lb Save Was',
  produceEach: 'Produce Save Was Price',
  full: '11x7 sign',
  small: '5x4 sign',
};

export const clearanceTitle = 'All Christmas inflatables';
export const clearanceNote = 'Some exclusions may apply. Discount applied at checkout while quantities last.';
export const poundsPerKg = 1 / 0.45359237;
export const toLb = (cents, unit) => unit === 'kg' ? Math.round(cents * 0.45359237) : cents;
export const toKg = (cents, unit) => unit === 'lb' ? Math.round(cents * poundsPerKg) : cents;

export const examples = {
  was: { type: 'was', was: 1047 },
  save: { type: 'save', title: 'SPK GLOW 135G', now: 248, was: 298, code: '50850233' },
  clearance: { type: 'clearance', title: clearanceTitle, percent: 25 },
  produceWas: { type: 'produceWas', was: 1047, unit: 'lb' },
  produceLb: { type: 'produceLb', title: 'Avocados', now: 270, was: 349, unit: 'lb', country: 'Mexico', code: '4720' },
  full: { type: 'full', title: 'CRISPY PLAIN NAAN 5P', now: 196 },
  small: { type: 'small', title: 'BULK GALA', now: 248, produce: true, unit: 'lb', code: '30021501' },
  produceEach: { type: 'produceEach', title: 'Avocados', now: 248, was: 298, country: 'Mexico', code: '4720' },
};

export const smallExamples = [
  examples.small,
  { type: 'small', title: 'Organic Celery', now: 293, produce: true, unit: 'each', country: 'USA', code: '30031075' },
  { type: 'small', title: '3LB GALA', now: 398, code: '50247835' },
  { type: 'small', title: '3LB GALA', now: 398, code: '50247835' },
];
