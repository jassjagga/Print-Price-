import { formatPrice, parsePrice, makePdf, buildSheets, sheetSvg, signLabel, priceValues, supportsText } from './sign-core.js';
import { clearanceTitle, examples, smallExamples, types } from './templates.js';

const $ = id => document.getElementById(id);
const storageKey = 'print-price-pages-v2';
const editIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 4 5 5M4 20l5-1L20 8a2 2 0 0 0-5-5L4 14z"/></svg>';
const deleteIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7"/></svg>';

const fields = {
  title: {label: 'Product name', placeholder: 'Enter product name', max: 100},
  now: {label: 'Now price', placeholder: '2.48', max: 12, mode: 'decimal', prefix: '$'},
  was: {label: 'Was price', placeholder: '10.47', max: 12, mode: 'decimal', prefix: '$'},
  percent: {label: 'Percent off', placeholder: '25', max: 3, mode: 'numeric', prefix: '%'},
  country: {label: 'Country of origin', placeholder: 'Mexico', max: 64},
  code: {label: 'Product code', placeholder: '4720', max: 20, mode: 'numeric'},
};

const fieldOrder = {
  was: ['was'],
  save: ['title', 'now', 'was', 'code'],
  clearance: ['title', 'percent'],
  produceWas: ['unit', 'was'],
  produceLb: ['title', 'unit', 'now', 'was', 'country', 'code'],
  produceEach: ['title', 'now', 'was', 'country', 'code'],
  full: ['title', 'now', 'showLb'],
  small: ['produce', 'unit', 'title', 'now', 'country', 'code'],
};

const typeDescriptions = {
  was: 'Previous price only',
  save: 'Current price, previous price, and savings',
  clearance: 'Percentage discount',
  produceWas: 'Previous produce price per pound',
  produceLb: 'Produce savings by weight',
  produceEach: 'Produce savings per item',
  full: 'One large sign per sheet',
  small: 'Up to four signs per sheet',
};

const isChecked = value => value === true || value === 'on';
const produceFields = ['unit', 'country'];
const activeFields = (signType, values) => fieldOrder[signType].filter(name =>
  signType !== 'small' || isChecked(values.produce) || !produceFields.includes(name));
const signCount = count => count + (count === 1 ? ' sign' : ' signs');
const sheetCount = count => count + (count === 1 ? ' sheet' : ' sheets');

const isOptionalField = (signType, name) =>
  name === 'code' || name === 'country' || (signType === 'produceLb' && name === 'title');

let pages = [];
let selected = 0;
let type = 'was';
let editing = null;
let toastTimer;
let activeUrl;

try {
  const current = localStorage.getItem(storageKey);
  if (current !== null) {
    const saved = JSON.parse(current);
    if (Array.isArray(saved)) pages = saved.filter(sign => Object.hasOwn(fieldOrder, sign?.type) && !readPage(sign.type, sign).error);
  } else {
    const old = JSON.parse(localStorage.getItem('was-price-signs-v1'));
    if (Array.isArray(old)) {
      pages = old.filter(cents => Number.isInteger(cents) && cents >= 0 && cents <= 99999999)
        .map(was => ({type: 'was', was}));
    }
  }
} catch { /* Storage is optional. */ }

function persist() {
  try { localStorage.setItem(storageKey, JSON.stringify(pages)); } catch { /* Keep the current session usable. */ }
}

function tell(message, undo) {
  clearTimeout(toastTimer);
  const toast = $('toast');
  toast.replaceChildren(document.createTextNode(message));
  if (undo) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Undo';
    button.addEventListener('click', () => {
      undo();
      toast.hidden = true;
    });
    toast.append(button);
  }
  toast.hidden = false;
  toastTimer = setTimeout(() => { toast.hidden = true; }, undo ? 10000 : 5000);
}

function readPage(signType, values) {
  const sign = {type: signType};
  for (const name of activeFields(signType, values)) {
    const raw = String(values[name] ?? '').trim().normalize('NFC');
    if (name === 'now' || name === 'was') {
      const cents = typeof values[name] === 'number' ? values[name] : parsePrice(raw);
      if (!Number.isInteger(cents) || cents < 0 || cents > 99999999) {
        return {error: 'Enter a valid ' + fields[name].label.toLowerCase() + ' with up to two decimal places.', field: name};
      }
      sign[name] = cents;
    } else if (name === 'percent') {
      const percent = Number(raw);
      if (!/^\d{1,3}$/.test(raw) || percent < 1 || percent > 100) {
        return {error: 'Enter a whole percentage from 1 to 100.', field: name};
      }
      sign.percent = percent;
    } else if (name === 'unit') {
      sign.unit = signType === 'small' && raw === 'each' ? 'each' : raw === 'kg' ? 'kg' : 'lb';
    } else if (name === 'produce' || name === 'showLb') {
      sign[name] = isChecked(values[name]);
    } else {
      if (name === 'title' && !raw && signType !== 'clearance' && !isOptionalField(signType, name)) return {error: 'Enter the product name.', field: name};
      if (name === 'code' && raw && !/^\d+$/.test(raw)) return {error: 'Use digits for the product code.', field: name};
      if (!supportsText(raw)) return {error: 'Use letters, numbers or standard punctuation in this field.', field: name};
      sign[name] = raw || (signType === 'clearance' && name === 'title' ? clearanceTitle : '');
    }
  }
  if (sign.now > sign.was) return {error: 'The Was price must be at least the Now price.', field: 'was'};
  return {sign};
}

function formData() {
  return Object.fromEntries(new FormData($('price-form')));
}

function hasDraft() {
  return activeFields(type, formData()).some(name => {
    if (['unit', 'produce', 'showLb'].includes(name)) return false;
    const value = $(name).value.trim();
    return value && !(type === 'clearance' && name === 'title' && value === clearanceTitle);
  });
}

function showError(result) {
  $('price-error').textContent = result?.error || '';
  $('price-error').hidden = !result?.error;
  for (const input of $('fields').querySelectorAll('input')) {
    input.setAttribute('aria-invalid', String(input.id === result?.field));
  }
  if (result?.field) $(result.field)?.focus();
}

function renderFields(sign) {
  const container = $('fields');
  container.replaceChildren();
  for (const name of fieldOrder[type]) {
    const group = document.createElement('div');
    group.className = 'field-group';
    const label = document.createElement('label');
    label.htmlFor = name;
    if (name === 'produce' || name === 'showLb') {
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.id = input.name = name;
      input.checked = isChecked(sign?.[name]);
      group.classList.add('checkbox-field');
      label.textContent = name === 'produce' ? 'Produce' : 'Show lb after the price';
      group.append(input, label);
    } else if (name === 'unit') {
      label.textContent = 'Enter prices per';
      const select = document.createElement('select');
      select.id = select.name = name;
      select.add(new Option('Pound (lb)', 'lb'));
      select.add(new Option('Kilogram (kg)', 'kg'));
      if (type === 'small') select.add(new Option('Each', 'each'));
      select.value = sign?.unit || 'lb';
      group.append(label, select);
    } else {
      const config = fields[name];
      label.textContent = type === 'clearance' && name === 'title' ? 'Title' : config.label;
      if ((type === 'small' || type === 'full') && name === 'now') label.textContent = 'Price';
      if (isOptionalField(type, name)) label.textContent += ' (optional)';
      const input = document.createElement('input');
      input.id = input.name = name;
      input.type = 'text';
      input.maxLength = config.max;
      input.placeholder = config.placeholder;
      input.autocomplete = 'off';
      input.setAttribute('aria-describedby', 'price-error');
      if (config.mode) input.inputMode = config.mode;
      const price = name === 'now' || name === 'was';
      if (sign?.[name] !== undefined) input.value = price ? formatPrice(sign[name]) : sign[name];
      else if (type === 'clearance' && name === 'title') input.value = clearanceTitle;
      const wrapper = document.createElement('div');
      wrapper.className = config.prefix ? 'price-field' : 'plain-field';
      if (config.prefix) {
        const prefix = document.createElement('span');
        prefix.setAttribute('aria-hidden', 'true');
        prefix.textContent = config.prefix;
        wrapper.append(prefix);
      }
      wrapper.append(input);
      group.append(label, wrapper);
    }
    container.append(group);
  }
  updateProduceFields();
  $('builder-title').textContent = types[type];
  $('builder-description').textContent = typeDescriptions[type];
  $('add-label').textContent = editing === null ? 'Add sign' : 'Save sign';
  $('add-icon').textContent = editing === null ? '+' : '✓';
  $('cancel-edit').hidden = editing === null;
  showError(null);
}

function updateProduceFields() {
  if (type !== 'small') return;
  for (const name of produceFields) {
    const input = $(name);
    input.disabled = !$('produce').checked;
    input.closest('.field-group').hidden = input.disabled;
  }
}

function openType(nextType, editIndex = null) {
  type = nextType;
  editing = editIndex;
  $('picker').hidden = true;
  $('builder').hidden = false;
  renderFields(editIndex === null ? null : pages[editIndex]);
  renderPages();
  syncHeader();
  $('builder-title').focus({preventScroll: true});
  window.scrollTo(0, 0);
}

function goHome() {
  $('builder').hidden = true;
  $('picker').hidden = false;
  syncHeader();
  $('picker-title').focus({preventScroll: true});
  window.scrollTo(0, 0);
}

function syncHeader() {
  $('resume').hidden = !pages.length || $('picker').hidden;
  $('resume').textContent = signCount(pages.length) + ' saved';
}

function focusFirst() {
  $('fields').querySelector('input')?.focus();
}

function commit() {
  const result = readPage(type, formData());
  if (!result.sign) {
    showError(result);
    return false;
  }
  if (editing === null) {
    pages.push(result.sign);
    selected = pages.length - 1;
  } else {
    pages[editing] = result.sign;
    selected = editing;
  }
  editing = null;
  renderFields();
  persist();
  renderPages();
  return true;
}

function renderPages() {
  const list = $('page-list');
  list.replaceChildren();
  pages.forEach((sign, index) => {
    const row = document.createElement('li');
    row.className = 'page-row' + (index === selected ? ' selected' : '');
    const select = document.createElement('button');
    select.type = 'button';
    select.className = 'page-select';
    select.setAttribute('aria-label', 'Preview sign ' + (index + 1) + ', ' + signLabel(sign));
    select.setAttribute('aria-pressed', String(index === selected));
    const number = document.createElement('span');
    number.className = 'row-number';
    number.textContent = index + 1;
    const details = document.createElement('span');
    details.className = 'row-details';
    const title = document.createElement('span');
    title.className = 'row-price';
    title.textContent = signLabel(sign);
    const signType = document.createElement('span');
    signType.className = 'row-type';
    signType.textContent = types[sign.type];
    details.append(title, signType);
    select.append(number, details);
    select.addEventListener('click', () => {
      selected = index;
      editing = null;
      renderFields();
      renderPages();
      $('page-list').querySelectorAll('.page-select')[index]?.focus();
    });
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.className = 'icon-button';
    edit.innerHTML = editIcon;
    edit.setAttribute('aria-label', 'Edit sign ' + (index + 1));
    edit.addEventListener('click', () => {
      selected = index;
      openType(sign.type, index);
      focusFirst();
    });
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'icon-button delete';
    remove.innerHTML = deleteIcon;
    remove.setAttribute('aria-label', 'Remove sign ' + (index + 1));
    remove.addEventListener('click', () => {
      pages.splice(index, 1);
      if (index < selected) selected--;
      selected = Math.max(0, Math.min(selected, pages.length - 1));
      if (editing === index) {
        editing = null;
        renderFields();
      } else if (editing !== null && editing > index) editing--;
      persist();
      renderPages();
      tell('Sign removed.', () => {
        pages.splice(Math.min(index, pages.length), 0, sign);
        if (editing !== null && editing >= index) editing++;
        persist();
        renderPages();
      });
      const next = list.querySelectorAll('.delete')[Math.min(index, pages.length - 1)];
      if (next) next.focus();
      else focusFirst();
    });
    row.append(select, edit, remove);
    list.append(row);
  });
  $('page-count').textContent = pages.length;
  $('pages-empty').hidden = pages.length > 0;
  $('clear-all').hidden = !pages.length;
  updatePreview();
}

function updatePreview() {
  const values = formData();
  const result = readPage(type, values);
  const draft = editing !== null || hasDraft();
  const draftSign = draft ? result.sign : null;
  const batch = [...pages];
  const draftIndex = editing ?? batch.length;
  if (draftSign) batch[draftIndex] = draftSign;
  const sheets = buildSheets(batch);
  const previewIndex = draftSign ? draftIndex : selected;
  const sheetIndex = sheets.findIndex(sheet => sheet.some(entry => entry.index === previewIndex));
  const example = type === 'small' ? smallExamples : [examples[type]];
  $('sign-preview').innerHTML = sheetSvg(sheets[sheetIndex] || buildSheets(example)[0]);
  $('preview-status').textContent = draftSign
    ? (editing === null ? 'New sign' : 'Editing sign')
    : (sheetIndex >= 0 ? 'Sheet ' + (sheetIndex + 1) : 'Example');
  $('preview-caption').textContent = 'A4 landscape · 297 × 210 mm';
  $('download-summary').textContent = batch.length
    ? signCount(batch.length) + ' · ' + sheetCount(sheets.length)
    : 'No signs added';
  $('pager').hidden = sheets.length < 2 || sheetIndex < 0 || draft;
  $('previous').disabled = sheetIndex <= 0;
  $('next').disabled = sheetIndex >= sheets.length - 1;
  $('page-position').textContent = (sheetIndex + 1) + ' / ' + sheets.length;
  $('download').disabled = !pages.length && !result.sign;
  const weighted = type === 'produceLb' || type === 'produceWas' || (type === 'small' && values.produce);
  const converted = weighted && result.sign && values.unit === 'kg';
  $('conversion').hidden = !converted;
  if (converted) {
    const {now, was} = priceValues(result.sign);
    $('conversion').textContent = now === undefined
      ? 'Prints as $' + formatPrice(was) + '/lb'
      : 'Prints as $' + formatPrice(now) + '/lb' + (was === undefined ? '' : ' · Was $' + formatPrice(was) + '/lb');
  }
}

for (const [value, name] of Object.entries(types)) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'sign-type';
  button.innerHTML = '<span class="type-preview" aria-hidden="true">' + sheetSvg(buildSheets(value === 'small' ? smallExamples : [examples[value]])[0]) + '</span>';
  const label = document.createElement('span');
  label.className = 'type-name';
  label.textContent = name;
  const info = document.createElement('span');
  info.className = 'type-info';
  const description = document.createElement('span');
  description.className = 'type-description';
  description.textContent = typeDescriptions[value];
  info.append(label, description);
  button.append(info);
  button.addEventListener('click', () => {
    selected = -1;
    openType(value);
  });
  $('sign-types').append(button);
}
$('resume').addEventListener('click', () => {
  selected = Math.max(0, selected);
  openType(pages[selected]?.type || 'was');
});
$('change-type').addEventListener('click', goHome);
$('another-type').addEventListener('click', goHome);
$('home').addEventListener('click', goHome);
$('price-form').addEventListener('submit', event => {
  event.preventDefault();
  if (commit()) focusFirst();
});
$('price-form').addEventListener('input', () => {
  updateProduceFields();
  showError(null);
  updatePreview();
});
$('cancel-edit').addEventListener('click', () => openType(type));
$('clear-all').addEventListener('click', () => {
  const previous = pages;
  pages = [];
  selected = 0;
  openType(type);
  persist();
  tell('All signs cleared.', () => {
    pages = [...previous, ...pages];
    if (editing !== null) editing += previous.length;
    persist();
    renderPages();
  });
});
function goToAdjacentSheet(direction) {
  const sheets = buildSheets(pages);
  const current = sheets.findIndex(sheet => sheet.some(entry => entry.index === selected));
  const nextSheet = sheets[current + direction];
  if (!nextSheet) return;
  selected = nextSheet[0].index;
  renderPages();
}
$('previous').addEventListener('click', () => goToAdjacentSheet(-1));
$('next').addEventListener('click', () => goToAdjacentSheet(1));
$('download').addEventListener('click', () => {
  if ((editing !== null || hasDraft()) && !commit()) return;
  if (!pages.length) return;
  try {
    const data = makePdf(pages);
    if (activeUrl) URL.revokeObjectURL(activeUrl);
    activeUrl = URL.createObjectURL(new Blob([data], {type: 'application/pdf'}));
    const link = document.createElement('a');
    link.href = activeUrl;
    const numberOfSheets = buildSheets(pages).length;
    link.download = 'Print_Price_' + numberOfSheets + (numberOfSheets === 1 ? '_Page.pdf' : '_Pages.pdf');
    document.body.append(link);
    link.click();
    link.remove();
    tell('PDF ready. ' + sheetCount(numberOfSheets) + '.');
  } catch {
    tell('The PDF could not be created. Please try again.');
  }
});
syncHeader();
