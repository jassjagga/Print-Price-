import { glyphs } from './glyphs.js';
import { clearanceNote, toKg, toLb, types } from './templates.js';

export const PAGE = { width: 297, height: 210 };
const SMALL_SIGN = { width: 127, height: 101.6 };
const FULL_SIGN = { width: 279.4, height: 177.8 };
const SMALL_COLUMNS = 2;
const SMALL_CAPACITY = 4;

export const MAX_PRICE = 99999999;

export function parsePrice(raw) {
  const value = String(raw).trim().replace(/^\$\s*/, '');
  if (!/^(?:\d{1,6}|\d{1,3}(?:,\d{3}){1})(?:\.\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ''] = value.replaceAll(',', '').split('.');
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(cents) && cents <= MAX_PRICE ? cents : null;
}

export function formatPrice(cents) {
  return `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;
}

const advance = (value, scale) => [...value].reduce((width, char) => width + glyphs[char].width * scale, 0);

// Physical measurements in millimetres, estimated from the supplied A4 photo.
// The three-sided frame and asymmetric paper margins are intentional.
export function layoutSign(cents) {
  const [whole, fraction] = formatPrice(cents).split('.');
  const numberScale = 82 / 747;
  const centScale = 34 / 747;
  const dollarScale = 43 / 889;
  const naturalWidth = advance(whole, numberScale) + advance(fraction, centScale);
  const fit = Math.min(1, 185 / naturalWidth);
  const wholeScale = numberScale * fit;
  const smallScale = centScale * fit;
  const numberX = 43;
  const numberTop = 61.5;
  return [
    { text: 'Was:', x: 23, baseline: 48, sx: 0.022, sy: 0.020 },
    { text: '$', x: 15, baseline: numberTop + glyphs.$.bbox[3] * dollarScale, sx: dollarScale, sy: dollarScale },
    { text: whole, x: numberX, baseline: numberTop + 724 * wholeScale, sx: wholeScale, sy: wholeScale },
    { text: fraction, x: numberX + advance(whole, wholeScale), baseline: numberTop + 724 * smallScale, sx: smallScale, sy: smallScale },
  ];
}

const keyFor = (char, regular) => (regular ? 'r' : '') + char;
const glyphFor = (char, regular) => glyphs[keyFor(char, regular)];
export const supportsText = text => [...text].every(char => Boolean(glyphFor(char)));
const measure = (text, scale, regular) => [...text].reduce((width, char) => width + glyphFor(char, regular).width * scale, 0);
const legacy = value => typeof value === 'number' ? { type: 'was', was: value } : value;

export const isWeightedSmall = sign => sign.type === 'small' && sign.produce && ['lb', 'kg'].includes(sign.unit);

export function priceValues(sign) {
  if (isWeightedSmall(sign)) {
    return { now: toLb(sign.now, sign.unit), kg: toKg(sign.now, sign.unit) };
  }
  if (sign.type === 'produceWas' || sign.type === 'produceLb') {
    return {
      was: toLb(sign.was, sign.unit),
      now: toLb(sign.now, sign.unit),
      kg: toKg(sign.now, sign.unit),
    };
  }
  return sign;
}

export function signLabel(value) {
  const sign = legacy(value);
  if (sign.type === 'clearance') return sign.title + ' · ' + sign.percent + '% off';
  const {now, was} = priceValues(sign);
  const unit = sign.type === 'produceLb' || sign.type === 'produceWas' || isWeightedSmall(sign) || (sign.type === 'full' && sign.showLb) ? ' / lb' : '';
  const display = cents => cents < 100 ? cents + '¢' : '$' + formatPrice(cents);
  const price = now === undefined ? 'Was ' + display(was) : display(now) + (was === undefined ? '' : ' · Was ' + display(was));
  return (sign.title ? sign.title + ' · ' : '') + price + unit;
}

function signLayout(sign) {
  const {now, was, kg} = priceValues(sign);

  const runs = [];
  function text(value, x, baseline, scale, {align = 'left', max = 270, regular = false, stretch = 1} = {}) {
    if (!value) return;
    const natural = measure(value, scale * stretch, regular);
    const fit = Math.min(1, max / natural);
    const width = natural * fit;
    const start = x - (align === 'center' ? width / 2 : align === 'right' ? width : 0);
    runs.push({text: value, x: start, baseline, sx: scale * stretch * fit, sy: scale * fit, regular});
  }
  function price(cents, x, top, scale, max, align = 'center', suffix = '', stretch = 1) {
    const [whole, fraction] = formatPrice(cents).split('.');
    const parts = cents < 100
      ? [[String(cents), scale, 724], ['¢', scale * .4, glyphs['¢'].bbox[3]]]
      : [['$', scale * .4, 763], [whole, scale, 724], [fraction, scale * .4, 724]];
    if (suffix) parts.push([suffix, scale * .17, 0]);
    const width = parts.reduce((sum, [part, size]) => sum + measure(part, size * stretch), 0);
    const fit = Math.min(1, max / width);
    let left = x - (align === 'center' ? width * fit / 2 : 0);
    for (const [part, size, cap] of parts) {
      text(part, left, top + (cap ? cap * size * fit : scale * 690 * fit), size * fit, {stretch});
      left += measure(part, size * stretch * fit);
    }
    return left;
  }
  if (sign.type === 'full') {
    const center = FULL_SIGN.width / 2;
    text(sign.title, center, 44, .014, {align: 'center', max: 242});
    price(now, center, 58, .112, 240, 'center', sign.showLb ? ' lb' : '');
    return runs;
  }
  if (sign.type === 'small') {
    const center = SMALL_SIGN.width / 2;
    text(sign.title, center, 28, .009, {align: 'center', max: 111});
    price(now, center, 40, .052, 111, 'center', '', .72);
    if (isWeightedSmall(sign)) text('lb / $' + formatPrice(kg) + ' kg', 119, 81, .0058, {align: 'right', max: 103});
    if (sign.produce && sign.country) text('Product of ' + sign.country, 119, 87, .0058, {align: 'right', max: 103});
    text(sign.code, 8, 95, .0057, {regular: true, max: 111});
    return runs;
  }
  if (hasFrame(sign)) {
    const original = layoutSign(was);
    const weighted = sign.type === 'produceWas';
    if (was < 100) {
      runs.push(original[0]);
      price(was, 15, 61.5, 82 / 747, 210, 'left', weighted ? ' lb' : '');
      return runs;
    }
    if (!weighted) return original;
    const [dollar, whole, fraction] = original.slice(1);
    const numberEnd = fraction.x + advance(fraction.text, fraction.sx);
    const fit = Math.min(1, 175 / (numberEnd - whole.x));
    runs.push(original[0], dollar);
    for (const run of [whole, fraction]) {
      runs.push({...run, x: whole.x + (run.x - whole.x) * fit, baseline: 61.5 + (run.baseline - 61.5) * fit, sx: run.sx * fit, sy: run.sy * fit});
    }
    text('lb', whole.x + (numberEnd - whole.x) * fit + 3, 61.5 + (whole.baseline - 61.5) * fit, .018);
    return runs;
  }
  if (sign.type === 'clearance') {
    text(sign.title, 148.5, 58, .017, {align: 'center', max: 242});
    const digits = String(sign.percent);
    const digitScale = digits.length > 2 ? .073 : .100;
    const digitsWidth = measure(digits, digitScale);
    const signWidth = measure('%', .060);
    const left = (297 - digitsWidth - signWidth - 2) / 2;
    text(digits, left, 139, digitScale);
    text('%', left + digitsWidth + 2, 112, .060);
    text('off', left + digitsWidth + 2 + signWidth / 2, 138, .029, {align: 'center'});
    text('original price', 148.5, 157, .017, {align: 'center', regular: true});
    text(clearanceNote, 148.5, 178, .0068, {align: 'center', regular: true});
    return runs;
  }
  const weighted = sign.type === 'produceLb';
  text(sign.title, 148.5, 53, .014, {align: 'center', max: 260});
  const right = price(now, weighted ? 139 : 148.5, 65, weighted ? .105 : .112, weighted ? 205 : 255);
  if (weighted) {
    const [whole, fraction] = formatPrice(kg).split('.');
    const start = Math.min(right + 2, 225);
    const unit = 'lb/' + whole;
    text(unit, start, 133, .015);
    const centsX = start + measure(unit, .015);
    text(fraction, centsX, 127, .010);
    text('kg', centsX + measure(fraction, .010), 133, .015);
  }
  const saveX = 34;
  const savePriceX = saveX + measure('Save', .026) + 5;
  text('Save', saveX, 171, .026);
  price(was - now, savePriceX, 155, .022, 145 - savePriceX, 'left');
  const wasStart = 158;
  text('Was', wasStart, 171, .026);
  const oldPriceX = wasStart + measure('Was', .026) + 5;
  price(was, oldPriceX, 155, .022, 260 - oldPriceX, 'left');
  if (weighted) {
    text(sign.code, 34, 181, .008, {max: 90});
    text(sign.country && 'Product of ' + sign.country, 163, 181, .009, {max: 97});
  } else {
    text(sign.country && 'Product of ' + sign.country, 34, 181, .009, {max: 150});
    text(sign.code, 260, 181, .007, {align: 'right', regular: true});
  }
  return runs;
}

const hasFrame = sign => sign.type === 'was' || sign.type === 'produceWas';

function eachGlyph(sign, callback) {
  for (const run of signLayout(sign)) {
    let x = run.x;
    for (const char of run.text) {
      const key = keyFor(char, run.regular);
      const glyph = glyphs[key];
      if (glyph.bbox) callback(key, x, run.baseline, run.sx, run.sy);
      x += glyph.width * run.sx;
    }
  }
}

const escapeXml = value => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

// Keep batch order. A full-size sign closes the preceding four-up sheet.
export function buildSheets(signs) {
  const sheets = [];
  for (const [index, value] of signs.entries()) {
    const sign = legacy(value);
    const last = sheets.at(-1);
    if (sign.type === 'small' && last?.[0].sign.type === 'small' && last.length < SMALL_CAPACITY) {
      last.push({sign, index});
    } else {
      sheets.push([{sign, index}]);
    }
  }
  return sheets;
}

function position(sign, slot) {
  if (sign.type === 'full') return [(PAGE.width - FULL_SIGN.width) / 2, (PAGE.height - FULL_SIGN.height) / 2];
  if (sign.type !== 'small') return [0, 0];
  const column = slot % SMALL_COLUMNS;
  const row = Math.floor(slot / SMALL_COLUMNS);
  return [(PAGE.width - 2 * SMALL_SIGN.width) / 2 + column * SMALL_SIGN.width,
    (PAGE.height - 2 * SMALL_SIGN.height) / 2 + row * SMALL_SIGN.height];
}

const sheetLabel = sheet => sheet.map(({sign}) => signLabel(sign)).join('; ');

export function sheetSvg(sheet) {
  let content = '';
  for (const [slot, {sign}] of sheet.entries()) {
    const [offsetX, offsetY] = position(sign, slot);
    if (hasFrame(sign)) content += '<path d="M 6 10.5 H 239.5 V 166.5 H 6" fill="none" stroke="black" stroke-width="0.45"/>';
    eachGlyph(sign, (char, x, y, sx, sy) => {
      content += '<path d="' + glyphs[char].svg + '" transform="translate(' + (x + offsetX) + ' ' + (y + offsetY) + ') scale(' + sx + ' ' + -sy + ')"/>';
    });
  }
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 297 210" role="img" aria-label="' +
    escapeXml(sheetLabel(sheet)) + '"><rect width="297" height="210" fill="white"/><g fill="black">' + content + '</g></svg>';
}
const num = value => Number(value.toFixed(6)).toString();
const pdfText = value => '<FEFF' + value.split('').map(char => char.charCodeAt(0).toString(16).padStart(4, '0')).join('') + '>';

export function makePdf(prices) {
  if (!Array.isArray(prices) || !prices.length || prices.some(value => !Object.hasOwn(types, legacy(value)?.type))) {
    throw new Error('Add at least one valid price.');
  }
  const signs = prices.map(legacy);
  const sheets = buildSheets(signs);
  const used = new Set();
  for (const sign of signs) eachGlyph(sign, key => used.add(key));
  const objects = [null];
  const reserve = () => (objects.push(''), objects.length - 1);
  const add = content => (objects.push(content), objects.length - 1);
  const stream = (dictionary, content) => `<< ${dictionary} /Length ${content.length} >>\nstream\n${content}\nendstream`;
  const catalog = reserve();
  const pages = reserve();
  const forms = new Map();
  let resourceIndex = 0;
  for (const char of used) {
    const glyph = glyphs[char];
    const name = `G${resourceIndex++}`;
    const id = add(stream(`/Type /XObject /Subtype /Form /FormType 1 /BBox [${glyph.bbox.join(' ')}] /Resources << >>`, `${glyph.pdf}\nf`));
    forms.set(char, { name, id });
  }
  const resources = `<< /XObject << ${[...forms.values()].map(f => `/${f.name} ${f.id} 0 R`).join(' ')} >> >>`;
  const kids = [];
  const mm = 72 / 25.4;
  for (const sheet of sheets) {
    const commands = [`q ${num(mm)} 0 0 ${num(-mm)} 0 ${num(PAGE.height * mm)} cm`, '0 G 0 g 0.45 w'];
    for (const [slot, {sign}] of sheet.entries()) {
      const [offsetX, offsetY] = position(sign, slot);
      if (hasFrame(sign)) commands.push('6 10.5 m 239.5 10.5 l 239.5 166.5 l 6 166.5 l S');
      commands.push(`/Span << /ActualText ${pdfText(signLabel(sign))} >> BDC`);
      eachGlyph(sign, (char, x, y, sx, sy) => {
        commands.push(`q ${num(sx)} 0 0 ${num(-sy)} ${num(x + offsetX)} ${num(y + offsetY)} cm /${forms.get(char).name} Do Q`);
      });
      commands.push('EMC');
    }
    commands.push('Q');
    const content = add(stream('', commands.join('\n')));
    const page = add(`<< /Type /Page /Parent ${pages} 0 R /MediaBox [0 0 ${num(PAGE.width * mm)} ${num(PAGE.height * mm)}] /Resources ${resources} /Contents ${content} 0 R >>`);
    kids.push(`${page} 0 R`);
  }
  objects[pages] = `<< /Type /Pages /Count ${sheets.length} /Kids [${kids.join(' ')}] >>`;
  objects[catalog] = `<< /Type /Catalog /Pages ${pages} 0 R /ViewerPreferences << /PrintScaling /None >> >>`;
  const info = add('<< /Title (Print Price) /Creator (Print Price) >>');
  let pdf = '%PDF-1.4\n% Print Price\n';
  const offsets = [0];
  for (let id = 1; id < objects.length; id++) {
    offsets.push(pdf.length);
    pdf += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  pdf += offsets.slice(1).map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
  pdf += `trailer\n<< /Size ${objects.length} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
}
