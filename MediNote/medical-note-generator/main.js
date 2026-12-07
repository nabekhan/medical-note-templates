'use strict';

const { createHash } = require('crypto');
const { posix: path } = require('path');
const {
  ItemView, MarkdownView, Modal, Notice, Plugin, Setting, htmlToMarkdown, parseYaml, requestUrl, stringifyYaml,
} = require('obsidian');

const repository = 'nabekhan/medical-note-templates';
const api = 'https://api.github.com/repos/' + repository;
const raw = 'https://raw.githubusercontent.com/' + repository;
const defaultTemplate = 'disease-or-condition-study-note.md';
const chatOrigin = 'https://chatgpt.com';
const temporaryChatUrl = chatOrigin + '/?temporary-chat=true';
const chatViewType = 'medical-note-chatgpt';
const thinkingEfforts = ['Instant', 'Medium', 'High', 'Extra High', 'Pro'];

async function templateCatalog() {
  const ref = (await requestUrl(api + '/git/ref/heads/main')).json.object?.sha;
  if (!/^[a-f0-9]{40}$/.test(ref ?? '')) throw new Error('Could not identify the template revision.');
  const directory = (await requestUrl(api + '/contents/templates?ref=' + ref)).json;
  const templates = directory.filter(file => file.type === 'file' && /^[a-z0-9-]+\.md$/.test(file.name))
    .map(file => file.name).sort();
  if (!templates.length) throw new Error('The template repository has no Markdown templates.');
  return { ref, templates };
}

function templateLabel(file) {
  if (file === defaultTemplate) return 'Condition';
  const label = file.replace(/\.md$/, '').replace(/-/g, ' ').replace(/ study note$/, '');
  return label[0].toUpperCase() + label.slice(1);
}

function makePrompt({ topic, region }, prompt, template) {
  const topicField = /^(Topic or case:[ \t]*)\[[^\]\r\n]*\](?=[ \t]*\r?$)/m;
  const regionField = /^(Province or territory:[ \t]*)\[[^\]\r\n]*\](?=[ \t]*\r?$)/m;
  if (!topicField.test(prompt) || !regionField.test(prompt)) {
    throw new Error('The GitHub prompt is missing its topic or province placeholder.');
  }
  return prompt.replace(topicField, (_, label) => label + topic)
    .replace(regionField, (_, label) => label + region) + '\n\n' + template;
}

function readChatNote(text) {
  const trimmed = text.trim();
  const wrapper = trimmed.match(/^(`{3,}|~{3,})(?:markdown|md)?[ \t]*\r?\n([\s\S]*?)\r?\n\1[ \t]*$/i);
  const note = wrapper ? wrapper[2].trim() : trimmed;
  const body = note.replace(/^---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*\r?\n/, '');
  if (body.replace(/^#{1,6}[ \t]+(?:ChatGPT|You) said:[ \t]*$/gim, '').trim().length < 80) return '';
  return /^#{1,6}[ \t]+\S/m.test(note) || /^(?!aliases:|tags:)[^\s#][^\r\n]*\r?\n={2,}[ \t]*$/m.test(note) ? note : '';
}

function safeTitle(note, fallback) {
  const heading = /^#\s+(.+)$/m.exec(note)?.[1] ?? /^([^\r\n]+)\r?\n={2,}[ \t]*$/m.exec(note)?.[1] ?? fallback;
  const title = heading.trim().replace(/^(?:\*\*|__)(.+)(?:\*\*|__)$/, '$1')
    .replace(/[<>:"/\\|?*#^\[\]\x00-\x1f]/g, '-').replace(/\s+/g, ' ').trim().replace(/^\.+|[. ]+$/g, '');
  return Array.from(title || 'Medical note').slice(0, 65).join('');
}

function chatFrame(leaf) {
  return leaf?.view?.frame;
}

async function onChatPage(frame, action, parameters) {
  try {
    if (new URL(frame?.getURL()).origin !== chatOrigin) return null;
    const script = '(' + action.toString() + ')(' + JSON.stringify(parameters) + ')';
    return await frame.executeJavaScript(script);
  } catch {
    return null;
  }
}

function sendInChat({ prompt, temporary }) {
  if (location.origin !== 'https://chatgpt.com') return 'unavailable';
  if (document.querySelector('[data-testid="login-button"], [data-testid="signup-button"]')
    || Array.from(document.querySelectorAll('header button')).some(button => /^log in$/i.test(button.textContent.trim()))) {
    return 'sign-in';
  }
  const normalize = text => text.replace(/[\s\u200B\u200E\u200F\uFEFF]/g, '');
  const messages = document.querySelectorAll('[data-message-author-role="user"],article[data-turn="user"]');
  const last = messages[messages.length - 1];
  const inTemporaryChat = Boolean(document.querySelector('[aria-label="Turn off temporary chat" i]'));
  if (temporary !== inTemporaryChat) return 'chat-mode-mismatch';
  if (last || /^\/(?:g\/[^/]+\/)?c\//.test(location.pathname)) {
    const fields = prompt.match(/^Topic or case:.*\r?\nProvince or territory:[^\r\n]*/m);
    return last && fields && normalize(last.textContent).includes(normalize(fields[0])) ? 'sent' : 'existing-chat';
  }
  const composer = document.querySelector('textarea#prompt-textarea, #prompt-textarea[contenteditable]') ?? document.querySelector([
    'textarea[aria-label="Ask ChatGPT"]', '[contenteditable][aria-label="Ask ChatGPT"]',
    'main [contenteditable][role="textbox"]',
    'main [contenteditable="true"][data-lexical-editor="true"]', 'main textarea:not([hidden])',
  ].join(', '));
  if (!composer || !composer.isConnected) return 'unavailable';
  const isTextarea = composer instanceof HTMLTextAreaElement;
  if (!isTextarea && !composer.isContentEditable) return 'unavailable';
  const variants = (isTextarea ? [composer.value] : [composer.innerText, composer.textContent])
    .filter(text => typeof text === 'string').map(normalize);
  if (!variants.some(Boolean)) {
    composer.focus();
    return 'ready';
  }
  if (!variants.includes(normalize(prompt))) return 'occupied';
  const send = document.querySelector([
    'button[data-testid="send-button"]', 'button[aria-label="Send"]',
    'button[aria-label="Send prompt"]', 'button[aria-label="Send message"]', 'button[title="Send"]',
  ].join(', ')) ?? Array.from(composer.closest('form')?.querySelectorAll('button') ?? [])
    .find(button => /^send$/i.test(button.textContent.trim()));
  if (send && !send.disabled && send.getAttribute('aria-disabled') !== 'true') {
    send.click();
    return 'sent';
  }
  composer.focus();
  return 'filled';
}

function openFreshChat() {
  if (location.origin !== 'https://chatgpt.com') return false;
  const trigger = document.querySelector('button[aria-label="New chat"],a[aria-label="New chat"]')
    ?? Array.from(document.querySelectorAll('button,a[href="/"]'))
      .find(element => /^new chat$/i.test((element.getAttribute('title') || element.textContent).trim()));
  if (!trigger) return false;
  trigger.click();
  return true;
}

function chooseThinkingEffort({ effort, levels }) {
  if (location.origin !== 'https://chatgpt.com') return 'waiting';
  if (/^\/(?:g\/[^/]+\/)?c\//.test(location.pathname)) return 'existing-chat';
  if (document.querySelector('[data-testid="login-button"],[data-testid="signup-button"]')) return 'sign-in';
  const picker = document.querySelector('[aria-label="Select ChatGPT model"],[aria-label="Select model"]');
  if (!picker) return 'waiting';
  const power = document.querySelector('[aria-label="Power"],[role="slider"],input[type="range"]');
  if (power) {
    const announcement = Array.from(document.querySelectorAll('[aria-live], [role="status"], .sr-only'))
      .map(element => element.textContent.trim())
      .map(text => text.match(/^(Instant|Medium|High|Extra High|Pro),\s*(\d+) of (\d+)\b/i))
      .find(Boolean);
    const current = announcement?.[1] ?? power.getAttribute('aria-valuetext');
    if (current === effort) return 'close';
    const currentIndex = levels.indexOf(current);
    const desiredIndex = levels.indexOf(effort);
    const count = Number(announcement?.[3]) || levels.length;
    if (currentIndex < 0 || desiredIndex >= count || desiredIndex < 0) return 'unavailable';
    power.focus();
    return desiredIndex > currentIndex ? 'right' : 'left';
  }
  if (picker.textContent.trim() === effort) return 'applied';
  if (picker.getAttribute('aria-expanded') !== 'true') {
    picker.click();
    return 'opening';
  }
  const options = document.querySelectorAll('[role="menuitem"],[role="menuitemradio"],[role="option"]');
  const option = Array.from(options).find(element => {
    const label = element.getAttribute('aria-label') || element.innerText || element.textContent;
    return label.trim() === effort || Array.from(element.querySelectorAll('span,div'))
      .some(child => !child.children.length && child.textContent.trim() === effort);
  });
  if (!option) return options.length ? 'unavailable' : 'opening';
  if (option.getAttribute('aria-disabled') === 'true') return 'unavailable';
  option.click();
  return 'opening';
}

function pressChatKey(frame, keyCode) {
  frame.sendInputEvent({ type: 'keyDown', keyCode });
  frame.sendInputEvent({ type: 'keyUp', keyCode });
}

function readResponse() {
  if (location.origin !== 'https://chatgpt.com') return null;
  const stop = [...document.querySelectorAll('[data-testid="stop-button"],button[aria-label="Stop"],button[title="Stop"],[aria-label="Stop generating"],[aria-label="Stop streaming"]')];
  if (stop.some(button => button.getClientRects().length)) return null;
  const messages = document.querySelectorAll('[data-message-author-role="assistant"],article[data-turn="assistant"]');
  const heading = Array.from(document.querySelectorAll('h4,h5,h6')).reverse()
    .find(element => /^ChatGPT said:/i.test(element.textContent.trim()));
  const message = messages[messages.length - 1] ?? heading?.closest('article') ?? heading?.parentElement;
  if (!message) return null;
  const userMessages = document.querySelectorAll('[data-message-author-role="user"],article[data-turn="user"]');
  const lastUser = userMessages[userMessages.length - 1];
  if (lastUser && !(lastUser.compareDocumentPosition(message) & Node.DOCUMENT_POSITION_FOLLOWING)) return null;
  const markdown = message.querySelector('.markdown') ?? message;
  if (markdown.textContent.trim().length < 80) return null;
  for (const block of markdown.querySelectorAll('pre code')) {
    if (block.matches('.language-markdown, .language-md') && /^#{1,6}\s+\S/m.test(block.textContent)) {
      return { text: block.textContent };
    }
  }
  const copy = markdown.cloneNode(true);
  markdown.querySelectorAll('[data-medical-note-visual]').forEach(element => element.removeAttribute('data-medical-note-visual'));
  const visualSelector = [
    'canvas', 'iframe', 'figure', '[role="figure"]', '[role="img"]:not(img):not(svg)',
    '[data-testid*="chart" i]', '[data-testid*="widget" i]', '[data-testid*="artifact" i]',
    '[data-component*="chart" i]', '[data-testid*="visual" i]', '[aria-roledescription="chart"]',
    '[data-d-component="chart"]', '[data-d-component="figure"]',
  ].join(',');
  const liveCandidates = [...markdown.querySelectorAll(visualSelector)];
  const candidates = [...copy.querySelectorAll(visualSelector)];
  const fields = 'input[type="number"],input[inputmode="numeric"],input[inputmode="decimal"],[role="spinbutton"]';
  const liveFields = [...markdown.querySelectorAll(fields)];
  const copiedFields = [...copy.querySelectorAll(fields)];
  const widgetSelector = '[data-d-component="card"],[data-d-component="grid"],form,[role="form"]';
  const widgets = [...markdown.querySelectorAll(widgetSelector)];
  const widgetCopies = [...copy.querySelectorAll(widgetSelector)];
  const widgetSnapshots = [];
  const controlsSelector = 'input:not([type="hidden"]),select,textarea,[role="spinbutton"],[role="slider"],[role="radio"],[role="checkbox"],[role="switch"]';
  const headingSelector = '[data-d-component="title"],h1,h2,h3,h4,h5,h6,[role="heading"]';
  for (const [index, card] of widgets.entries()) {
    const clonedCard = widgetCopies[index];
    const previous = card.previousElementSibling;
    const external = previous?.matches(headingSelector) ? previous
      : previous?.previousElementSibling?.matches(headingSelector) && card.matches('[data-d-component="grid"]') ? previous.previousElementSibling
        : previous?.matches('p,[data-d-component="text"]') && (previous.innerText || previous.textContent).trim().length <= 150 ? previous : null;
    const titleNode = [...card.children].find(child => child.matches(headingSelector))
      ?? (card.firstElementChild?.matches('[data-d-component="caption"]') ? card.firstElementChild : null) ?? external;
    if (!copy.contains(clonedCard) || !titleNode || card.closest('[aria-hidden="true"]') || card.querySelector('iframe,canvas,table')) continue;
    const title = titleNode.innerText?.trim() || titleNode.textContent.trim();
    const controls = [...card.querySelectorAll(controlsSelector)].filter(control => !control.closest('[aria-hidden="true"]'));
    const layout = card.matches('[data-d-component="grid"]') || card.querySelector('[data-d-component="grid"],[data-d-component="chart"],[data-d-component="bar"],[data-d-component="stat"],[role="progressbar"]')
      || card.querySelectorAll('[data-d-component="row"],[data-d-component="box"]').length >= 2;
    const bodyText = card.innerText || card.textContent;
    if (!title || (!controls.length && (!layout || (bodyText.match(/(?:[<>≤≥]\s*\d|\d[.,\d]*\s*(?:%|kg|g\/day|points?\b))/g) ?? []).length < 2))) continue;

    const choice = control => /^(?:checkbox|radio|switch)$/.test(control.getAttribute('role') || control.type);
    const checked = control => control.checked || control.getAttribute('aria-checked') === 'true';
    const untouched = controls.length > 0 && controls.every(control => choice(control) && !checked(control));
    const blocks = [];
    const children = [...card.children].flatMap(child => child.matches('[data-d-component="grid"]') && !child.querySelector(controlsSelector) ? [...child.children] : [child]);
    for (const child of children) {
      if (child === titleNode || child.hidden || child.matches('svg,img,[aria-hidden="true"]')) continue;
      const text = child.innerText ?? child.textContent;
      const lines = text.split(/\n+/).map(line => line.trim()).filter(Boolean);
      if (lines.length === 1 && /^reset\b/i.test(lines[0]) && (child.matches('button') || child.querySelector('button'))) continue;
      if (untouched && /^(?:total|partial)(?: score| points)?\b/i.test(lines[0] ?? '') && lines.some(line => /^0\s*\/\s*\d+/.test(line))) continue;
      const containedFields = controls.filter(control => child === control || child.contains(control));
      for (const control of containedFields) {
        const label = control.labels?.[0]?.innerText || control.getAttribute('aria-label')
          || control.getAttribute('aria-labelledby')?.split(/\s+/).map(id => document.getElementById(id)?.innerText).filter(Boolean).join(' ')
          || (child.previousElementSibling?.matches('label') ? child.previousElementSibling.innerText : '');
        if (choice(control)) {
          if (label && !text.includes(label)) lines.push(label);
          if (checked(control) && label) lines.push('Selected: ' + label);
        } else {
          const value = control.selectedOptions?.[0]?.textContent ?? control.getAttribute('aria-valuetext') ?? control.value ?? control.getAttribute('aria-valuenow');
          if (value != null && String(value).trim()) {
            const labelIndex = label ? lines.indexOf(label.trim()) : -1;
            const valueText = (label ? label.trim() + ': ' : '') + value;
            if (labelIndex >= 0) lines[labelIndex] = valueText;
            else lines.push(valueText);
          }
          if (control.matches('select')) lines.push('Options: ' + [...control.options].map(option => option.textContent.trim()).join(' · '));
        }
      }
      if (lines.length) blocks.push(lines);
    }
    if (!blocks.length || title.length + blocks.flat().join(' ').length > 12_000) continue;
    const marker = 'OBSIDIANCHATWIDGET' + widgetSnapshots.length + 'PLACEHOLDER';
    widgetSnapshots.push({ marker, title, blocks, interactive: controls.length > 0, untouched });
    const heading = document.createElement(/^H[2-6]$/.test(titleNode.tagName) ? titleNode.tagName : 'strong');
    heading.textContent = title;
    const markerNode = document.createElement('p');
    markerNode.textContent = marker;
    const figures = [...clonedCard.querySelectorAll('img,svg')].filter(element => !element.closest('button,[aria-hidden="true"]'));
    const citations = [...clonedCard.querySelectorAll('a[href]')].filter(link => /^https?:\/\//i.test(link.href) && link.textContent.trim());
    const links = document.createElement('p');
    citations.forEach((link, i) => { if (i) links.append(' · '); links.append(link.cloneNode(true)); });
    clonedCard.replaceWith(...(titleNode === external ? [] : [heading]), markerNode, ...figures, ...(citations.length ? [links] : []));
  }
  const calculators = new Set();
  for (const [index, field] of liveFields.entries()) {
    let card = field.parentElement;
    let copiedCard = copiedFields[index].parentElement;
    while (card && card !== markdown && copiedCard) {
      const title = card.querySelector('h1,h2,h3,h4,h5,h6,[role="heading"]');
      if (title && /calculat/i.test(title.textContent) && card.querySelectorAll(fields).length >= 2) {
        if (!liveCandidates.includes(card)) {
          liveCandidates.push(card);
          candidates.push(copiedCard);
        }
        calculators.add(card);
        break;
      }
      card = card.parentElement;
      copiedCard = copiedCard.parentElement;
    }
  }
  const visuals = [];
  for (const [index, element] of liveCandidates.entries()) {
    const rect = element.getBoundingClientRect();
    const duplicate = element.parentElement?.closest('[data-medical-note-visual]');
    const scoreOptions = element.querySelector('input[type="radio"],[role="radio"]')
      && /\bcalculator\b/i.test(element.querySelector('h1,h2,h3,h4,h5,h6,[role="heading"]')?.textContent ?? '');
    if (duplicate || !copy.contains(candidates[index]) || (!calculators.has(element) && (rect.width < 145 || rect.height < 95))
      || scoreOptions || element.closest('button, [aria-hidden="true"]') || element.querySelector('img,svg[viewBox]')) continue;
    const marker = 'OBSIDIANCHATVISUAL' + visuals.length + 'PLACEHOLDER';
    const label = element.getAttribute('aria-label') || element.getAttribute('title')
      || element.querySelector('h1,h2,h3,h4,h5,strong')?.textContent || 'ChatGPT diagram';
    element.setAttribute('data-medical-note-visual', marker);
    const box = document.createElement('p');
    box.textContent = marker;
    candidates[index].replaceWith(box);
    const values = [...element.querySelectorAll(fields)].map(field => {
      const value = field.value || field.getAttribute('aria-valuenow');
      const label = field.labels?.[0]?.textContent || field.getAttribute('aria-label');
      return value && (label?.trim() ? label.trim() + ': ' + value : value);
    }).filter(Boolean);
    const fallback = (element.innerText || '') + (values.length ? '\n\nDisplayed input values: ' + values.join(', ') + '.' : '');
    visuals.push({ marker, label, fallback });
  }
  for (const svg of copy.querySelectorAll('svg')) {
    if (svg.closest('a, button, [aria-hidden="true"]')) continue;
    const viewBox = (svg.getAttribute('viewBox') || '').split(/[ ,]+/).map(Number);
    if (!(viewBox[2] >= 64 && viewBox[3] >= 64)) continue;
    const pre = document.createElement('pre');
    const code = document.createElement('code');
    code.className = 'language-svg';
    code.textContent = svg.outerHTML;
    pre.append(code);
    svg.replaceWith(pre);
  }
  for (const image of copy.querySelectorAll('button img')) {
    const alt = image.getAttribute('alt')?.trim();
    const src = image.getAttribute('src') ?? '';
    if (alt && /^(https:\/\/|data:image\/)/i.test(src) && !src.includes('/s2/favicons')) {
      image.closest('button')?.replaceWith(image);
    }
  }
  for (const [index, field] of copiedFields.entries()) {
    if (copy.contains(field) && liveFields[index].value) field.replaceWith(document.createTextNode(liveFields[index].value));
  }
  for (const button of copy.querySelectorAll('button[role="radio"]')) {
    const label = button.innerText || button.textContent || button.getAttribute('aria-label');
    if (!label?.trim()) continue;
    const option = document.createElement('div');
    option.textContent = label.trim();
    button.replaceWith(option);
  }
  const equations = [];
  for (const math of copy.querySelectorAll('.katex-display, .katex')) {
    if (!copy.contains(math)) continue;
    const tex = math.querySelector('annotation[encoding="application/x-tex"]')?.textContent.trim();
    if (!tex) continue;
    const display = math.classList.contains('katex-display');
    const replacement = document.createElement(display ? 'p' : 'span');
    const delimiter = display ? '$$' : '$';
    replacement.textContent = 'OBSIDIANCHATEQUATION' + equations.length + 'PLACEHOLDER';
    equations.push(delimiter + tex + delimiter);
    math.replaceWith(replacement);
  }
  copy.querySelectorAll('button,[aria-hidden="true"]').forEach(element => element.remove());
  return { html: copy.innerHTML, title: markdown.querySelector('h1')?.textContent, visuals, equations, widgetSnapshots };
}

async function visualBounds(marker) {
  if (location.origin !== 'https://chatgpt.com') return null;
  const visual = document.querySelector('[data-medical-note-visual="' + marker + '"]');
  if (!visual) return null;
  visual.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
  await new Promise(resolve => {
    setTimeout(resolve, 250);
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  });
  const rect = visual.getBoundingClientRect();
  if (rect.left < -1 || rect.top < -1 || rect.right > innerWidth + 1 || rect.bottom > innerHeight + 1) return null;
  return { x: Math.max(0, Math.floor(rect.left)), y: Math.max(0, Math.floor(rect.top)),
    width: Math.floor(rect.width), height: Math.floor(rect.height) };
}

async function prepareRenderedFigures() {
  if (location.origin !== 'https://chatgpt.com') return;
  const turns = document.querySelectorAll('[data-message-author-role="assistant"],article[data-turn="assistant"]');
  const last = turns[turns.length - 1];
  if (!last) return;
  const targets = [...last.querySelectorAll('img[loading="lazy"],iframe,canvas')]
    .filter(element => !element.closest('[aria-hidden="true"]')).slice(0, 24);
  for (const element of targets) {
    if (element.tagName === 'IMG') element.loading = 'eager';
    element.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    await new Promise(resolve => setTimeout(resolve, 100));
  }
}

function responseMarkdown(response) {
  if (!response?.html) return normalizeRenderedMarkdown(response?.text ?? '');
  const fragment = document.createElement('template');
  fragment.innerHTML = response.html;
  for (const image of fragment.content.querySelectorAll('img[src^="data:image/svg+xml" i]')) {
    const data = image.getAttribute('src').match(/^data:image\/svg\+xml([^,]*),(.*)$/is);
    if (!data || data[2].length > 2_000_000) continue;
    try {
      const svg = /;base64$/i.test(data[1])
        ? new TextDecoder().decode(Uint8Array.from(atob(data[2]), char => char.charCodeAt(0)))
        : decodeURIComponent(data[2]);
      if (!/^\s*(?:<\?xml[^>]*>\s*)?<svg\b[\s\S]*<\/svg>\s*$/i.test(svg)) continue;
      const pre = document.createElement('pre');
      const code = document.createElement('code');
      code.className = 'language-svg';
      code.textContent = svg.trim();
      pre.append(code);
      image.replaceWith(pre);
    } catch { /* Leave malformed image data visible for manual recovery. */ }
  }
  let markdown = normalizeRenderedMarkdown(htmlToMarkdown(fragment.content))
    .replace(/OBSIDIANCHATEQUATION(\d+)PLACEHOLDER/g, (marker, index) => response.equations?.[index] ?? marker);
  for (const widget of response.widgetSnapshots ?? []) {
    markdown = markdown.replace(widget.marker, () => '\n\n```svg\n' + widgetSnapshotSvg(widget) + '\n```\n\n');
  }
  return readChatNote(markdown) || (response.title ? readChatNote('# ' + response.title.trim() + '\n\n' + markdown) : '');
}

function normalizeRenderedMarkdown(markdown) {
  const normalized = markdown.trim()
    .replace(/^#{1,6}[ \t]+ChatGPT said:[ \t]*\r?\n\s*/i, '')
    .replace(/^---[ \t]+aliases:[ \t]*(.*?)[ \t]+tags:[ \t]*(.*?)[ \t]+---[ \t]*\r?\n\s*/i, (_, aliases, tags) => {
      const items = field => field.replace(/^-[ \t]+/, '').split(/[ \t]+-[ \t]+/).map(item => item.trim()).filter(Boolean);
      return '---\n' + stringifyYaml({ aliases: items(aliases), tags: items(tags) }).trimEnd() + '\n---\n\n';
    })
    .replace(/!\[[^\]\r\n]*\]\((<?https:\/\/(?:www\.)?google\.com\/s2\/favicons[^)>\r\n]+>?)\)/gi, '[image]($1)');
  return useFigureCaptions(normalized);
}

function useFigureCaptions(markdown) {
  const lines = markdown.split('\n');
  let fence = '';
  for (let index = 0; index < lines.length; index++) {
    const delimiter = lines[index].trim().match(/^(`{3,}|~{3,})(.*)$/);
    if (delimiter) {
      if (!fence) fence = delimiter[1];
      else if (delimiter[1].startsWith(fence) && !delimiter[2].trim()) fence = '';
      continue;
    }
    if (fence) continue;
    const image = lines[index].match(/^(\s*!\[)([^\]]*)\](\([^\r\n]+\))\s*$/);
    if (!image) continue;
    let captionIndex = index + 1;
    let sourceIndex = -1;
    while (lines[captionIndex]?.trim() === '') captionIndex++;
    if (/^\[[^\]\r\n]+\]\(<?https?:\/\/.+\)$/.test(lines[captionIndex]?.trim() ?? '')) {
      sourceIndex = captionIndex++;
      while (lines[captionIndex]?.trim() === '') captionIndex++;
    }
    const line = lines[captionIndex]?.trim() ?? '';
    if (!/^(?:\*\*|__)?(?:figure|fig\.)\s*\d+\b/i.test(line)) continue;
    const references = line.match(/(?:\s*\[\^[^\]]+\])+\s*$/)?.[0].trim() ?? '';
    const caption = line.slice(0, references ? line.lastIndexOf(references) : line.length)
      .replace(/\*\*|__/g, '').replace(/([\\[\]])/g, '\\$1').trim();
    if (!caption || caption.length > 200) continue;
    const size = image[2].match(/\s*\|\s*\d+(?:x\d+)?\s*$/i)?.[0] ?? '';
    lines[index] = image[1] + caption + size + ']' + image[3];
    if (references && sourceIndex >= 0) lines[sourceIndex] += references;
    lines.splice(captionIndex, 1, ...(references && sourceIndex < 0 ? [references] : []));
  }
  return lines.join('\n');
}

function conversationUrl(value) {
  return /^https:\/\/chatgpt\.com\/c\/[a-z0-9-]+$/i.test(value ?? '') ? value : '';
}

class ChatGPTPanel extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
  }

  getViewType() { return chatViewType; }
  getDisplayText() { return 'ChatGPT'; }
  getIcon() { return 'message-square'; }

  getState() {
    const job = this.plugin.job;
    return { conversation: this.conversation ?? '', lastImport: this.lastImport ?? '',
      pendingTopic: this.conversation && job?.leaf === this.leaf && job.sent ? job.topic : '' };
  }

  async setState(state, result) {
    await super.setState(state, result);
    this.lastImport = conversationUrl(state.lastImport);
    this.restoredConversation = conversationUrl(state.conversation);
    this.restoredTopic = typeof state.pendingTopic === 'string' ? state.pendingTopic : '';
    if (this.guest && this.restoredConversation) this.restoreConversation();
  }

  async onOpen() {
    this.contentEl.empty();
    this.contentEl.addClass('medical-note-chat-panel');
    this.draftStatus = this.contentEl.createDiv({ attr: { role: 'status' } });
    this.error = this.contentEl.createDiv({ attr: { role: 'status' } });
    this.guest = this.contentEl.createDiv({ cls: 'medical-note-chat-guest' });
    this.restoreConversation();
  }

  restoreConversation() {
    const saved = this.restoredConversation;
    this.openNewChat(saved || undefined);
    if (saved && this.restoredTopic && !this.plugin.job) {
      const job = { leaf: this.leaf, topic: this.restoredTopic, status: this.draftStatus, sent: true };
      this.plugin.job = job;
      job.status.setText('Checking the saved ChatGPT conversation…');
      this.plugin.watch(job);
    }
    this.restoredConversation = '';
    this.restoredTopic = '';
  }

  reloadChat() {
    if (this.temporary && this.plugin.job?.leaf === this.leaf) {
      new Notice('Finish or cancel the temporary draft before reloading ChatGPT.');
      return;
    }
    this.error.empty();
    try { this.frame.reload(); } catch { this.openNewChat(this.temporary ? temporaryChatUrl : this.conversation || undefined); }
  }

  openNewChat(url = chatOrigin + '/') {
    this.guest.empty();
    this.error.empty();
    this.temporary = url === temporaryChatUrl;
    this.lastTemporaryImport = '';
    // Adapted from Smart Chat's sc_chatgpt.obsidian.js. See LICENSE.smart-chat.
    const frame = this.guest.createEl('webview', { attr: { 'aria-label': 'ChatGPT' } });
    frame.setAttribute('allowpopups', '');
    frame.setAttribute('partition', this.app.getWebviewPartition());
    frame.setAttribute('webpreferences', 'contextIsolation=yes, sandbox=yes, nodeIntegration=no');
    frame.setAttribute('useragent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.6723.191 Safari/537.36');
    frame.addEventListener('did-fail-load', event => {
      if (event.isMainFrame && event.errorCode !== -3) {
        this.error.setText('ChatGPT could not load. Run Reload ChatGPT panel from the command palette.');
      }
    });
    frame.addEventListener('dom-ready', () => this.error.empty());
    const remember = event => {
      const current = this.temporary ? '' : conversationUrl(event.url);
      if (current && current !== this.conversation) {
        this.conversation = current;
        this.app.workspace.requestSaveLayout();
      }
    };
    frame.addEventListener('did-navigate', remember);
    frame.addEventListener('did-navigate-in-page', remember);
    this.frame = frame;
    this.conversation = this.temporary ? '' : conversationUrl(url);
    frame.setAttribute('src', url);
  }

  async onClose() {
    if (this.plugin.job?.leaf === this.leaf && !this.plugin.job.saving) this.plugin.stopWatching();
    this.contentEl.empty();
    this.frame = null;
  }
}

class GenerateNoteModal extends Modal {
  constructor(plugin) {
    super(plugin.app);
    this.plugin = plugin;
  }

  onOpen() {
    this.setTitle('Generate medical note');
    let topic = '';
    let { region, effort, temporary } = this.plugin.generatorPreferences;
    let template = '';
    let catalog;
    new Setting(this.contentEl).setName('Topic')
      .addText(text => {
        text.setPlaceholder('e.g. ADHD').onChange(value => { topic = value.trim(); });
        text.inputEl.setAttribute('aria-label', 'Topic');
        text.inputEl.focus();
      });
    new Setting(this.contentEl).setName('Province or territory')
      .addText(text => text.setPlaceholder('Canada').setValue(region).onChange(value => { region = value.trim(); }));
    let dropdown;
    new Setting(this.contentEl).setName('Template').addDropdown(control => { dropdown = control; });
    new Setting(this.contentEl).setName('Thinking effort').addDropdown(control => {
      control.addOption('', 'Keep ChatGPT’s current setting');
      for (const option of thinkingEfforts) control.addOption(option, option);
      control.setValue(effort).onChange(value => { effort = value; });
    });
    new Setting(this.contentEl).setName('Temporary Chat')
      .setDesc('Keep the draft out of ChatGPT history.')
      .addToggle(control => control.setValue(temporary).onChange(value => { temporary = value; }));
    const status = this.contentEl.createDiv({ cls: 'setting-item-description', attr: { role: 'status' } });
    let busy = false;
    const submit = async () => {
      if (busy) return;
      if (!catalog) { await load(); return; }
      if (!topic) { status.setText('Enter a topic.'); return; }
      busy = true;
      status.setText('Loading the prompt and template…');
      try {
        const source = raw + '/' + catalog.ref;
        const [prompt, blankNote] = await Promise.all([
          requestUrl(source + '/prompt.md').then(response => response.text),
          requestUrl(source + '/templates/' + template).then(response => response.text),
        ]);
        if (!this.modalEl.isConnected) return;
        await this.plugin.openChat({ topic, region, effort, temporary }, prompt, blankNote);
        void this.plugin.rememberGeneratorPreferences({ region, template, effort, temporary });
        this.close();
      } catch (error) {
        status.setText(error.message || 'Could not open ChatGPT.');
      } finally {
        busy = false;
      }
    };
    const load = async () => {
      busy = true;
      status.setText('Loading templates from GitHub…');
      dropdown.setDisabled(true);
      try {
        catalog = await templateCatalog();
        for (const file of catalog.templates) dropdown.addOption(file, templateLabel(file));
        const previous = this.plugin.generatorPreferences.template;
        template = [previous, defaultTemplate, catalog.templates[0]].find(file => catalog.templates.includes(file));
        dropdown.setValue(template).onChange(value => { template = value; });
        dropdown.setDisabled(false);
        status.setText('Press Enter or ⌘Enter to send your GitHub prompt and template in a new ChatGPT conversation.');
      } catch {
        status.setText('Could not load your GitHub templates. Press Enter to retry.');
      } finally {
        busy = false;
      }
    };
    this.contentEl.onkeydown = event => {
      if (event.key !== 'Enter' || event.shiftKey || event.isComposing || (event.target?.tagName === 'SELECT' && !event.metaKey)) return;
      event.preventDefault();
      void submit();
    };
    void load();
  }

  onClose() {
    this.contentEl.onkeydown = null;
    this.contentEl.empty();
  }
}

const datedTitle = /^(.*?)\s+[-—]\s+(\d{8})(?: \(\d+\))?$/;
const propertyName = /(?<!\S)(aliases?|tags?|title)\s*:/gi;
const listItem = /^\s*[-*+]\s+(.+?)\s*$/;
const escapedYamlDelimiter = /^\\---\\?$/;
const remoteLink = /(?<!\\)(!?)\[((?:\\.|[^\[\]\\\r\n]|\[[^\]\r\n]*\])*)\]\(([ \t]*)(<https?:\/\/[^<>\r\n]+>|https?:\/\/(?:\\.|[^\s()<>\\]|\([^()\s]*\))+)(?=[ \t)]|$)/gi;
const standaloneImage = /^([ \t]*)(!?)\[((?:\\.|[^\[\]\\\r\n]|\[[^\]\r\n]*\])*)\]\(([ \t]*)(<[^<>\r\n]+>|(?:\\.|[^\s()<>\\]|\([^()\s]*\))+)([ \t]+(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'))?\)[ \t]*$/;
const markdownImage = /(?<!\\)!\[(?:\\.|[^\[\]\\\r\n]|\[[^\]\r\n]*\])*\]\([ \t]*(<[^<>\r\n]+>|(?:\\.|[^\s()<>\\]|\([^()\s]*\))+)(?=[ \t)]|$)/g;
const wikiImage = /(?<!\\)!\[\[([^|\]\r\n]+)(?:\|[^\]\r\n]*)?\]\]/g;
const htmlImage = /(<img\b[^<>]*?\ssrc\s*=\s*)(["'])([^<>]*?)\2/gi;
const faviconLink = /^\s*!?\[image\]\(<?([^()\s>]+)>?\)\s*$/i;
const inlineCode = /(?<!`)(`+)(?!`)(.*?)\1(?!`)/g;
const fence = /^([ \t]*(?:>[ \t]*)*)(`{3,}|~{3,})[ \t]*(.*)$/;
const svgStart = /^(?:<\?xml\b[^?]*\?>\s*(?:<svg\b|$)|<svg\b)/i;
const svgEnd = /<\/svg\s*>[ \t]*$/i;
const svgMarker = /\uE000note-svg-(\d+)\uE001/g;
const dataSvgEmbed = /^([ \t]*)!\[((?:\\.|[^\\\]])*)\]\([ \t]*<?data:image\/svg\+xml([^,>]*),([a-z0-9+/=]+|.+?%3c%2fsvg%3e)>?\)(.*)$/i;
const sizeSuffix = /[ \t]*\|[ \t]*\d+(?:x\d+)?[ \t]*$/i;
const attachmentRoot = 'media';
const webpQuality = 0.8;
const imageMime = { avif: 'image/avif', bmp: 'image/bmp', jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const imageFile = /\.(?:avif|bmp|gif|jpe?g|png|svg|webp)$/i;

function plainLabel(value) {
  return value.trim().replace(/^\*\*(.*?)\*\*$/, '$1').replace(/^__(.*?)__$/, '$1')
    .replace(/^(["'])(.*?)\1$/, '$2').trim();
}

function propertyValues(value) {
  if (Array.isArray(value)) return value.flatMap(propertyValues);
  if (value == null || typeof value === 'object') return [];
  if (typeof value !== 'string') return [String(value)];
  const text = plainLabel(value).replace(/^(\[[\s\S]*\])(?:\*\*|__)$/, '$1');
  if (!text) return [];
  if (text.startsWith('[') && text.endsWith(']')) {
    try {
      const parsed = parseYaml(text);
      if (Array.isArray(parsed) && parsed.every(entry => entry == null || typeof entry !== 'object')) {
        return parsed.filter(entry => entry != null).map(entry => plainLabel(String(entry))).filter(Boolean);
      }
    } catch { /* Fall back to comma-separated labels. */ }
    return text.slice(1, -1).split(',').map(plainLabel).filter(Boolean);
  }
  return [text];
}

function readSplitAliasList(lines, start, insideFrontMatter = false) {
  const aliases = [];
  const tags = [];
  let readingTags = false;
  let next = start;
  for (; next < lines.length; next++) {
    const line = lines[next].trim();
    if (!line) continue;
    const item = line.match(listItem)?.[1];
    if (!readingTags) {
      const tagMarker = (item ?? line).match(/^(?:(.+?)\s+)?tags?\s*:\s*$/i);
      if (tagMarker && (item || !tagMarker[1])) {
        if (tagMarker[1]) aliases.push(plainLabel(tagMarker[1]));
        readingTags = true;
      } else if (item) {
        aliases.push(plainLabel(item));
      } else break;
    } else if (item && /^#?[\p{L}\p{N}_/-]+$/u.test(item)) {
      tags.push(item);
    } else break;
  }
  if (!readingTags || !tags.length) return null;
  if (!insideFrontMatter && /^(?:---|\\---\\?)$/.test(lines[next]?.trim() ?? '')) {
    next++;
    while (lines[next]?.trim() === '') next++;
  }
  if (insideFrontMatter ? next !== lines.length : !/^#[ \t]+\S/.test(lines[next] ?? '')) return null;
  return { aliases, tags, next };
}

function readLooseProperties(lines, start, insideFrontMatter = false) {
  const line = plainLabel(lines[start].trim().replace(/^---[ \t]+(?=aliases?\s*:)/i, '')
    .replace(/^#{1,6}\s+/, '').replace(/^[-+]\s+/, '')
    .replace(/(\*\*|__)((?:aliases?|tags?)\s*:\s*\[[^\]]*\])\1/gi, '$2'))
    .replace(/(?:\*\*|__)(aliases?|tags?|title)(?:\*\*|__)?\s*:(?:\*\*|__)?/gi, '$1:');
  const quoteOrList = /\[[^\]]*\]|"(?:\\.|[^"\\])*"|'(?:''|[^'])*'/g;
  const protectedText = line.replace(quoteOrList, match => ' '.repeat(match.length));
  const keys = [...protectedText.matchAll(propertyName)];
  if (!keys.length || keys[0].index !== 0) return null;

  let next = start + 1;
  const split = /^aliases?$/i.test(keys.at(-1)[1]) ? readSplitAliasList(lines, next, insideFrontMatter) : null;
  const entries = keys.map((match, index) => {
    const key = match[1].toLowerCase();
    const valueStart = match.index + match[0].length;
    const text = line.slice(valueStart, keys[index + 1]?.index ?? line.length).trim();
    if (split && index === keys.length - 1) return [key, [...propertyValues(text), ...split.aliases]];
    let value = text;
    if (!text && index === keys.length - 1 && key !== 'title') {
      let itemIndex = next;
      while (lines[itemIndex]?.trim() === '') itemIndex++;
      const items = [];
      for (let item; (item = lines[itemIndex]?.match(listItem)); itemIndex++) items.push(plainLabel(item[1]));
      if (items.length) {
        next = itemIndex;
        value = items;
      }
    }
    return [key, value];
  });
  if (split) return { entries: [...entries, ['tags', split.tags]], next: split.next };
  return { entries, next };
}

function readHeader(input, basename) {
  const markdown = input.replace(/^\uFEFF/, '').trimStart();
  const wrapper = markdown.match(/^(`{3,}|~{3,})(?:markdown|md)?[ \t]*\r?\n([\s\S]*?)\r?\n\1[ \t]*\s*$/i);
  const unwrapped = wrapper?.[2].trimStart();
  const lines = (/^(?:---[ \t]*\r?\n|#\s|(?:aliases?|tags?|title)\s*:)/i.test(unwrapped ?? '')
    ? unwrapped : markdown).split(/\r?\n/);
  const properties = new Map();
  let title;
  let hasFrontMatter = false;
  let index = 0;
  const merge = (rawKey, value) => {
    const special = /^(aliases?|tags?|title)$/i.test(rawKey) ? rawKey.toLowerCase() : rawKey;
    const key = special === 'alias' ? 'aliases' : special === 'tag' ? 'tags' : special;
    if (key === 'aliases' || key === 'tags') {
      properties.set(key, [...propertyValues(properties.get(key)), ...propertyValues(value)]);
    } else {
      properties.set(key, value);
    }
  };

  while (index < lines.length) {
    const line = lines[index].trim();
    if (!line) {
      index++;
      continue;
    }
    const escapedYaml = escapedYamlDelimiter.test(line);
    if ((line === '---' || escapedYaml) && !hasFrontMatter) {
      const end = lines.findIndex((entry, at) => at > index && (escapedYaml
        ? escapedYamlDelimiter.test(entry.trim()) : /^(---|\.\.\.)\s*$/.test(entry)));
      if (end !== -1) {
        let yamlLines = lines.slice(index + 1, end);
        if (escapedYaml) {
          // Rich-text paste can turn YAML indentation and list markers into Markdown escapes.
          yamlLines = yamlLines.map(entry => entry
            .replace(/^(?:[ \t]|&#(?:x20|32);)+/i, indent => indent.replace(/&#(?:x20|32);/gi, ' '))
            .replace(/^([ \t]*)\\-(?=[ \t])/, '$1-')
            .replace(/(?<!\\)\\[ \t]*$/, ''));
        }
        let parsed;
        // YAML can treat an accidentally joined "tags:" marker as a mapping inside aliases.
        if (yamlLines.some(entry => /^\s*[-*+]\s+\S.*\s+tags?\s*:\s*$/i.test(entry))) {
          const first = yamlLines.findIndex(entry => entry.trim());
          const loose = readLooseProperties(yamlLines, first, true);
          if (loose?.next === yamlLines.length) parsed = Object.fromEntries(loose.entries);
        }
        if (!parsed) {
          try { parsed = parseYaml(yamlLines.join('\n')); } catch { /* Try the loose metadata reader below. */ }
        }
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          Object.entries(parsed).forEach(([key, value]) => merge(key, value));
          hasFrontMatter = true;
          index = end + 1;
          continue;
        }
        const repaired = [];
        let cursor = 0;
        while (cursor < yamlLines.length) {
          if (!yamlLines[cursor].trim()) { cursor++; continue; }
          const loose = readLooseProperties(yamlLines, cursor, true);
          if (!loose) break;
          repaired.push(...loose.entries);
          cursor = loose.next;
        }
        if (cursor === yamlLines.length) {
          repaired.forEach(([key, value]) => merge(key, value));
          hasFrontMatter = true;
          index = end + 1;
          continue;
        }
      }
      if (lines[index + 1] && readLooseProperties(lines, index + 1)) {
        throw new Error('The opening properties could not be read. The note was left as it was.');
      }
    }

    if (hasFrontMatter && !title && properties.has('aliases') && listItem.test(line)) {
      const split = readSplitAliasList(lines, index);
      if (split?.aliases.length) {
        merge('aliases', split.aliases);
        merge('tags', split.tags);
        index = split.next;
        continue;
      }
    }
    const loose = readLooseProperties(lines, index);
    if (loose) {
      loose.entries.forEach(([key, value]) => merge(key, value));
      index = loose.next;
      continue;
    }

    if (!title) {
      const heading = line.match(/^#\s+(.+?)(?:\s+#+)?$/)?.[1];
      const setext = lines[index + 1]?.match(/^\s*=+\s*$/);
      const label = plainLabel(line.replace(/^#{1,6}\s+/, ''));
      const comparable = [properties.get('title'), ...propertyValues(properties.get('aliases')), basename.match(datedTitle)?.[1] || basename];
      const matchesLabel = comparable.some(item => typeof item === 'string' && plainLabel(item).toLowerCase() === label.toLowerCase());
      if (heading || (setext && label) || (matchesLabel && /^(#{2,6}\s|\*\*|__)/.test(line))) {
        title = plainLabel(heading ?? label).replace(/^\[\[(.*)\]\]$/, '$1');
        index += setext && !heading ? 2 : 1;
        continue;
      }
    }
    break;
  }

  // Pasted Markdown can leave a hard line break on an alias or tag.
  const labels = key => propertyValues(properties.get(key))
    .map(label => label.replace(/(?<!\\)\\$/, '').trimEnd()).filter(Boolean);
  const tags = labels('tags').map(tag => tag.replace(/^#+/, '').replace(/\s+/g, '-')).filter(Boolean);
  properties.set('aliases', unique(labels('aliases')));
  properties.set('tags', unique(tags));
  const usableBasename = /^(untitled|new note)( \d+)?$/i.test(basename) ? '' : basename;
  const resolved = title || propertyValues(properties.get('title'))[0] || usableBasename || properties.get('aliases')[0];
  if (!resolved) throw new Error('Add a title to the note and run the command again.');

  const body = lines.slice(index).join('\n');
  const frontMatter = stringifyYaml(Object.fromEntries(properties)).trimEnd();
  return { title: resolved, frontMatter: `---\n${frontMatter}\n---\n\n`, body };
}

function unique(values) {
  return [...new Map(values.map(value => [value.toLowerCase(), value])).values()];
}

function dateStamp(date) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(value => String(value).padStart(2, '0')).join('');
}

function newBasename(title, current, date = new Date()) {
  const titleMatch = title.match(datedTitle);
  const stem = (titleMatch?.[1] ?? title).replace(/[<>:"/\\|?*#^[\]\x00-\x1f]/g, '-').replace(/\s+/g, ' ').trim().replace(/^\.+|[. ]+$/g, '');
  let safe = Array.from(stem).slice(0, 160).join('');
  while (Buffer.byteLength(safe, 'utf8') > 200) safe = Array.from(safe).slice(0, -1).join('');
  if (!safe) throw new Error('The note needs a title that can be used as a filename.');
  const existingDate = current.match(datedTitle)?.[2];
  return `${safe.trimEnd()} — ${existingDate ?? titleMatch?.[2] ?? dateStamp(date)}`;
}

function webUrl(value) {
  try {
    const url = new URL(value.replace(/^<|>$/g, '').replace(/&amp;|\\&/gi, '&').replace(/\\([()])/g, '$1'));
    if (/^https?:$/.test(url.protocol) && !url.username && !url.password) return url;
  } catch { /* Keep the original destination. */ }
  return null;
}

function publisherHome(value) {
  const url = webUrl(value);
  if (!url || !['google.com', 'www.google.com'].includes(url.hostname) || url.pathname !== '/s2/favicons') return null;
  const domain = url.searchParams.get('domain') || url.searchParams.get('domain_url');
  if (!domain) return null;
  const publisher = webUrl(/^https?:\/\//i.test(domain) ? domain : 'https://' + domain);
  return publisher ? publisher.origin + '/' : null;
}

function withoutTracking(value) {
  return value.replace(/([?]|\\?&(?:amp;)?)utm_source=chatgpt(?:\.com)?(?=\\?&|#|>|$)(\\?&(?:amp;)?)?/gi,
    (_, separator, following) => following ? separator : '');
}

function isProxyImage(url) {
  return url?.protocol === 'https:' && url.hostname === 'images.openai.com' && url.searchParams.get('purpose') === 'inline';
}

function escapeLabel(value) {
  return value.replace(/([\\[\]])/g, '\\$1');
}

function imageLabel(label) {
  return sizeSuffix.test(label) ? label : `${label.trim()} | 300`;
}

function citationLabel(value) {
  const text = value.trim();
  if (!text || text.length > 240 || /^(?:[#>*`~|]|[-+]\s|\d+[.)]\s)/.test(text)) return null;
  const group = text.match(/^(.*\S)\s*\+\s*(\d{1,3})$/);
  const label = group?.[1] ?? text;
  const match = [...label.matchAll(remoteLink)][0];
  if (match?.index === 0 && !match[1] && label.slice(match[0].length) === ')') {
    const href = webUrl(withoutTracking(match[4]))?.href;
    if (href) return { title: match[2].replace(/\\([\\[\]])/g, '$1'), href, more: Number(group?.[2] || 0) };
  }
  if (/[[\]<>]/.test(label)) return null;
  return { title: label, more: Number(group?.[2] || 0) };
}

function skipBlank(lines, index) {
  while (lines[index]?.trim() === '') index++;
  return index;
}

function detachedCaption(lines, index, allowDiagnosisLabel) {
  const match = lines[index]?.match(standaloneImage);
  if (!match) return null;
  const [, indent, embed, alt, space, destination, linkTitle] = match;
  const proxy = isProxyImage(webUrl(destination));
  if (!proxy && !embed) return null;
  const end = skipBlank(lines, index + 1);
  const line = lines[end];
  if (!line || line.match(/^[ \t]*/)[0] !== indent) return null;

  // A diagnosis can introduce a full paragraph. Copy its label and retain the paragraph.
  if (allowDiagnosisLabel) {
    const diagnosis = line.trim().match(/^(?:(?:\\?\*|⭐️?)\s+)?\*\*([^*:\n]+?)(?::\*\*|\*\*:)\s+(?=\S)/u);
    if (diagnosis) {
      const size = alt.match(sizeSuffix)?.[0] ?? (proxy ? ' | 300' : '');
      const target = proxy ? withoutTracking(destination) : destination;
      return { end: index, text: `${indent}![${escapeLabel(diagnosis[1].trim())}${size}](${space}${target}${linkTitle || ''})` };
    }
  }

  const existing = alt.replace(sizeSuffix, '').trim();
  const caption = plainLabel(line);
  if (!/^[\p{L}\p{N}]/u.test(caption) || /[[\]<>`]|^\d+$|^(?:source|image credit):/i.test(caption)) return null;
  const explicit = /^(?:caption\s*:|(?:figure|fig\.)\s*\d+\b)/i.test(caption);
  const bold = /^(\*\*|__)(.+?)\1$/.test(line.trim());
  const startsWithCaption = existing.toLowerCase().startsWith(caption.toLowerCase());
  const matchingLocalLabel = startsWithCaption && !/^[\p{L}\p{N}]/u.test(existing.slice(caption.length));
  const plainProxyLabel = proxy && !/[.!?;:]$/.test(caption)
    && (!existing || /^(?:image|diagram|figure|photo)$/i.test(existing) || caption.split(/\s+/).length <= 12)
    && !(existing.length > caption.length && startsWithCaption);
  const shortPublisherLabel = matchingLocalLabel && caption.split(/\s+/).length <= 12
    && !/[.!?;:]$/.test(caption) && /(?:\s\|\s|^\s*[-–—:|])/.test(existing.slice(caption.length));
  if (!(explicit || (bold && (proxy || matchingLocalLabel)) || shortPublisherLabel || plainProxyLabel)) return null;

  const size = alt.match(sizeSuffix)?.[0] ?? (proxy ? ' | 300' : '');
  const target = proxy ? withoutTracking(destination) : destination;
  return { end, text: `${indent}![${escapeLabel(caption)}${size}](${space}${target}${linkTitle || ''})` };
}

function cleanMarkupLine(line, stats) {
  const heading = /^ {0,3}#{1,6}[ \t]+/.test(line);
  let cursor = 0;
  const segments = [];
  for (const code of line.matchAll(inlineCode)) {
    segments.push(clean(line.slice(cursor, code.index), false), code[0]);
    cursor = code.index + code[0].length;
  }
  return segments.join('') + clean(line.slice(cursor), true);

  function clean(text, atEnd) {
    // The rich-text converter can put separate bold spans on either side of a mnemonic initial.
    if (heading) {
      text = text.replace(/(?<![\\*])\*\*[^*\\]+(?:\*{4}[^*\\]+)+\*\*(?!\*)/g,
        spans => spans.replace(/\*{4}/g, ''));
    }
    return text.replace(remoteLink, (original, embed, alt, space, destination) => {
      const cleaned = withoutTracking(destination);
      const url = webUrl(cleaned);
      if (!url) return original;
      const image = isProxyImage(url);
      if (image) stats.images++;
      if (destination !== cleaned) stats.tracking++;
      return `${embed || image ? '!' : ''}[${image ? imageLabel(alt) : alt}](${space}${cleaned}`;
    }).replace(/&(?:amp;)?#(?:x0*20|0*32);/gi, (match, offset, whole) =>
      atEnd && /^[ \t]*$/.test(whole.slice(offset + match.length)) ? '' : ' ');
  }
}

function unsafeSvgCss(value) {
  return /\\|@import\b|@font-face\b|\/\*/i.test(value)
    || [...value.matchAll(/url\s*\(\s*(['"]?)(.*?)\1\s*\)/gi)].some(match => !/^#[\w:.-]+$/.test(match[2]));
}

function sanitizeSvg(source) {
  if (source.length > 2_000_000 || /<!DOCTYPE|<!ENTITY/i.test(source)) return null;
  const namespace = 'http://www.w3.org/2000/svg';
  const markup = source.replace(/^<\?xml\b[^?]*\?>\s*/i, '').replace(/^<svg\b[^>]*>/i,
    tag => /\bxmlns\s*=/.test(tag) ? tag : tag.replace(/^<svg\b/i, `<svg xmlns="${namespace}"`));
  const root = new DOMParser().parseFromString(markup, 'image/svg+xml').documentElement;
  if (root.localName !== 'svg' || root.namespaceURI !== namespace || root.querySelector('parsererror')) return null;
  const disallowed = /^(?:script|foreignobject|iframe|object|embed|audio|video|link|animate\w*|set|discard|mpath)$/i;
  for (const node of [root, ...root.querySelectorAll('*')]) {
    if (node.namespaceURI !== namespace || disallowed.test(node.localName)
      || (node.localName === 'style' && unsafeSvgCss(node.textContent))) {
      node.remove();
      continue;
    }
    for (const attribute of [...node.attributes]) {
      const name = attribute.localName.toLowerCase();
      const value = attribute.value.trim();
      const localReference = /^#[\w:.-]+$/.test(value) || (node.localName === 'image'
        && /^data:image\/(?:png|jpe?g|gif|webp);base64,[a-z0-9+/=\s]+$/i.test(value));
      if (name.startsWith('on') || name === 'base' || name === 'src' || (name === 'href' && !localReference)
        || ((name === 'style' || /url\s*\(|\\/i.test(value)) && unsafeSvgCss(value))) node.removeAttributeNode(attribute);
    }
  }
  const label = (root.getAttribute('aria-label') || root.querySelector('title')?.textContent || 'SVG diagram')
    .replace(/[\r\n[\]|]/g, ' ').trim() || 'SVG diagram';
  return { label, markup: new XMLSerializer().serializeToString(root) };
}

function captureSvg(source, assets) {
  const asset = sanitizeSvg(source);
  if (!asset) return null;
  return `\uE000note-svg-${assets.push(asset) - 1}\uE001`;
}

function escapeSvgText(text) {
  return text.replace(/[&<>]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[char]);
}

function widgetSnapshotSvg({ title, blocks, interactive, untouched }) {
  const escape = escapeSvgText;
  const width = 720;
  const measure = document.createElement('canvas').getContext('2d');
  const wrap = (line, font) => {
    if (measure) measure.font = font + ' system-ui';
    const rows = [];
    let text = '';
    for (const word of line.split(/\s+/)) {
      const next = text ? text + ' ' + word : word;
      if (text && (measure ? measure.measureText(next).width > width - 48 : next.length > 72)) {
        rows.push(text);
        text = word;
      } else text = next;
    }
    if (text) rows.push(text);
    return rows;
  };
  let y = 39;
  const render = (line, size, weight, color) => wrap(line, `${weight} ${size}px`).map(part => {
    const markup = `<text x="24" y="${y}" font-size="${size}" font-weight="${weight}" fill="${color}">${escape(part)}</text>`;
    y += size + 6;
    return markup;
  }).join('');
  const shapes = [render(title, 22, 700, '#f4f5f7')];
  if (interactive) shapes.push(render(untouched ? 'Static reference · no options selected' : 'Static snapshot · displayed inputs and results', 14, 500, '#adc8e9'));
  for (const lines of blocks) {
    y += 8;
    const first = lines[0];
    const alternate = lines.length === 2 && /^[+−-]?\d+(?:[.,]\d+)?(?:\s*%)?$/.test(lines[1]);
    if (alternate && first.length + lines[1].length < 70) shapes.push(render(first + '   ·   ' + lines[1], 16, 500, '#f4f5f7'));
    else for (const [i, line] of lines.entries()) shapes.push(render(line, 16, i === 0 && lines.length > 1 ? 650 : 400, '#f4f5f7'));
  }
  return `<svg viewBox="0 0 ${width} ${y}" width="${width}" height="${y}" role="img" aria-labelledby="title desc">
  <title id="title">${escape(title)}</title><desc id="desc">${escape(blocks.map(lines => lines.join(' ')).join('. '))}</desc>
  <rect width="${width}" height="${y}" rx="8" fill="#202226"/>
  <g font-family="system-ui, sans-serif">${shapes.join('')}</g>
</svg>`;
}

function flattenedScoreCard(lines, start) {
  const heading = lines[start].match(/^(#{1,6})[ \t]+(.+)$/);
  if (!heading || !/\b(?:calculator|score)\b/i.test(heading[2])) return null;
  const title = plainLabel(heading[2]);
  const entries = lines.slice(start + 1, start + 200).flatMap((line, offset) =>
    line.trim() ? [{ text: line.trim().replace(/^\\(?=[<>+])/, ''), index: start + offset + 1 }] : []);
  const score = /^[+−-][ \t]*\d{1,4}$/;
  const shortLabel = text => text && text.length <= 60 && !/^(?:[#|]|>\s|[-*+]\s|!\[|\[\^)/.test(text) && !score.test(text);

  // Checkbox-based scores flatten to criterion/point pairs and an initial total.
  const criteria = [];
  let nextCriterion = 0;
  while (nextCriterion < entries.length) {
    const text = entries[nextCriterion].text;
    const combined = text.match(/^(.+?)\s+(\+[ \t]*\d{1,4})$/);
    const label = combined?.[1] ?? text;
    const points = (combined?.[2] ?? entries[nextCriterion + 1]?.text)?.replace(/[ \t]/g, '');
    if (!shortLabel(label) || !/^\+[1-9]\d{0,3}$/.test(points ?? '')) break;
    criteria.push({ label: plainLabel(label), points });
    nextCriterion += combined ? 1 : 2;
  }
  const total = plainLabel(entries[nextCriterion + 1]?.text.replace(/^#{1,6}\s+/, '') ?? '')
    .replace(/[*_\s]/g, '').match(/^0\/(\d{1,5})$/);
  if (criteria.length >= 3 && /^total(?: score)?$/i.test(plainLabel(entries[nextCriterion]?.text ?? ''))
    && Number(total?.[1]) === criteria.reduce((sum, row) => sum + Number(row.points), 0)) {
    let end = nextCriterion + 1;
    if (/^(?:very )?low risk$/i.test(plainLabel(entries[end + 1]?.text ?? ''))
      && /^reassess clinical findings$/i.test(plainLabel(entries[end + 2]?.text ?? ''))) end += 2;
    return { title, groups: [{ label: 'Criteria', options: criteria }], maximum: total[1], end: entries[end].index };
  }

  if (!/\bcalculator\b/i.test(title)) return null;

  function groupAt(start) {
    const label = entries[start]?.text;
    if (!shortLabel(label)) return null;
    const options = [];
    let next = start + 1;
    for (; next < entries.length;) {
      const text = entries[next].text;
      const combined = text.match(/^(.+?)\s+([+−-][ \t]*\d{1,4})$/);
      const value = combined?.[1] ?? text;
      const points = combined?.[2] ?? entries[next + 1]?.text;
      if (!shortLabel(value) || !score.test(points ?? '')) break;
      options.push({ label: plainLabel(value), points: points.replace(/[ \t]/g, '') });
      next += combined ? 1 : 2;
    }
    return options.length >= 2 ? { label: plainLabel(label), options, next } : null;
  }

  let first = 0;
  let group = groupAt(first);
  if (!group && shortLabel(entries[0]?.text)) group = groupAt(++first);
  if (!group) return null;
  const groups = [];
  let next;
  while (group) {
    groups.push(group);
    next = group.next;
    group = groupAt(next);
  }
  if (groups.length < 2) return null;

  let remainder = '';
  const summary = entries[next + 2]?.text.match(/^0\s+of\s+(\d+) parameters entered\. Complete all parameters before interpreting\.\s*(.*)$/);
  if (/^Partial\b/i.test(entries[next]?.text ?? '')
    && /^#+\s+\*\*0\*\*\s+\*\*\/\s*\d+\*\*$/.test(entries[next + 1]?.text ?? '')
    && Number(summary?.[1]) === groups.length) {
    next += 3;
    remainder = summary[2];
  }
  return { title, groups, subtitle: first ? entries[0].text : '', end: entries[next - 1].index, remainder };
}

function scoreCardSvg({ title, groups, maximum }) {
  let top = 34;
  const sections = groups.map(({ label, options }) => {
    const header = `<text x="28" y="${top + 16}" fill="#a8ceff" font-weight="600">${escapeSvgText(label)}</text>`;
    const rows = options.map((option, index) => {
      const y = top + 43 + 25 * index;
      return `<text x="28" y="${y}">${escapeSvgText(option.label)}</text><text x="612" y="${y}" text-anchor="end">${escapeSvgText(option.points)}</text>`;
    }).join('');
    top += 57 + 25 * (options.length - 1);
    return header + rows + `<path d="M28 ${top}H612" stroke="#4b5058"/>`;
  }).join('');
  const description = groups.map(({ label, options }) =>
    label + ': ' + options.map(option => option.label + ' ' + option.points).join(', ')).join('. ')
    + (maximum ? `. Maximum score ${maximum}.` : '');
  const height = top + (maximum ? 48 : 14);
  return `<svg viewBox="0 0 640 ${height}" width="640" height="${height}" role="img" aria-labelledby="title desc">
  <title id="title">${escapeSvgText(title)}</title><desc id="desc">${escapeSvgText(description)}</desc>
  <rect width="640" height="${height}" rx="8" fill="#202226"/>
  <g fill="#f1f2f4" font-family="system-ui, sans-serif" font-size="16">
    <text x="612" y="23" text-anchor="end" fill="#c9cdd3">Points</text>${sections}
    ${maximum ? `<text x="28" y="${top + 30}" font-weight="600">Maximum score</text><text x="612" y="${top + 30}" text-anchor="end">${maximum}</text>` : ''}
  </g>
</svg>`;
}

function flattenedBarChart(lines, start) {
  const title = lines[start].match(/^#{2,6}[ \t]+(.+)$/)?.[1].replace(/^(\*\*|__)(.*)\1$/, '$2').trim();
  if (!title) return null;
  // A flattened grouped chart has a legend, then repeated category and value blocks.
  const entries = lines.slice(start + 1, start + 90).flatMap((line, offset) =>
    line.trim() ? [{ text: line.trim(), index: start + offset + 1 }] : []);
  const singleSeries = singleSeriesBarChart(title, entries);
  if (singleSeries) return singleSeries;
  const legend = entries.slice(0, 3).map(entry => entry.text);
  const firstLabel = legend.findIndex(text => /^\*\*[^*]+\*\*$/.test(text));
  const series = firstLabel >= 0 ? legend.slice(0, firstLabel) : legend;
  if (series.length < 2 || new Set(series).size !== series.length
    || series.some(text => !/^\p{L}[\p{L}\p{N} /-]{0,24}$/u.test(text))) return null;

  const rows = [];
  let end = start;
  let unit;
  for (let offset = series.length; offset < entries.length; offset += series.length + 1) {
    const label = entries[offset].text.match(/^\*\*([^*]{1,56})\*\*$/)?.[1];
    if (!label) break;
    const cells = entries.slice(offset + 1, offset + 1 + series.length);
    const values = cells.map(cell => cell.text.match(/^([+\-−]?(?:\d+\.?\d*|\.\d+))\s*(%|[\p{L}µ°][\p{L}µ°\/ ]{0,13})$/u));
    if (values.length !== series.length || values.some(value => !value)) return null;
    unit ??= values[0][2];
    if (values.some(value => value[2] !== unit) || rows.length >= 8) return null;
    const numbers = values.map(value => Number(value[1].replace('−', '-')));
    if (numbers.some(number => !Number.isFinite(number))) return null;
    rows.push({ label, numbers, values: cells.map(cell => cell.text) });
    end = cells[cells.length - 1].index;
  }
  return rows.length >= 2 ? { title, series, rows, end } : null;
}

function singleSeriesBarChart(title, entries) {
  // ChatGPT can render the cohort details above a stack of label and percentage pairs.
  const subtitle = /\bn\s*=\s*[0-9][0-9,]*\b/i.test(entries[0]?.text ?? '') ? entries[0].text : '';
  const rows = [];
  let end;
  for (let index = subtitle ? 1 : 0; index + 1 < entries.length; index += 2) {
    const label = plainLabel(entries[index].text);
    const value = entries[index + 1].text.match(/^(\d{1,3}(?:\.\d+)?)\s*%$/);
    if (!/^[\p{L}][\p{L}\p{N} &/,()’.'-]{0,49}$/u.test(label) || !value || Number(value[1]) > 100) break;
    rows.push({ label, numbers: [Number(value[1])], values: [value[0]] });
    end = entries[index + 1].index;
  }
  if (rows.length < 3 || rows.length > 12) return null;
  const total = rows.reduce((sum, row) => sum + row.numbers[0], 0);
  if (!subtitle && Math.abs(total - 100) > 1) return null;
  return { title, subtitle, series: [], rows, end };
}

function barChartSvg({ title, series, rows }) {
  const xml = escapeSvgText;
  const colors = ['#ed9a76', '#82b7fa', '#aacd83'];
  const numbers = rows.flatMap(row => row.numbers);
  const minimum = Math.min(0, ...numbers);
  const maximum = series.length ? Math.max(0, ...numbers) : 100;
  const x = value => 24 + 460 * ((value - minimum) / ((maximum - minimum) || 1));
  const baseline = x(0);
  const rowCount = series.length || 1;
  const groupHeight = 34 + rowCount * 30;
  const firstGroup = series.length ? 52 : 16;
  const height = firstGroup + groupHeight * rows.length + 1;
  const legend = series.map((label, index) => {
    const left = 24 + index * 192;
    return `<rect x="${left}" y="21" width="12" height="12" fill="${colors[index]}"/><text x="${left + 20}" y="32">${xml(label)}</text>`;
  }).join('');
  const groups = rows.map((row, index) => {
    const top = firstGroup + index * groupHeight;
    const bars = row.numbers.map((number, column) => {
      const y = top + 25 + column * 30;
      const left = x(number);
      return `<rect x="${Math.min(left, baseline)}" y="${y}" width="${Math.abs(left - baseline)}" height="14" rx="2" fill="${colors[column]}"/><text x="504" y="${y + 12}">${xml(row.values[column])}</text>`;
    }).join('');
    return `<text x="24" y="${top + 12}" font-weight="600">${xml(row.label)}</text><path d="M${baseline} ${top + 21}v${rowCount * 30 - 10}" stroke="#8b929c"/>${bars}`;
  }).join('');
  const description = rows.map(row => row.label + ': ' + row.values.map((value, index) =>
    series[index] ? series[index] + ' ' + value : value).join(', ')).join('. ');
  return `<svg viewBox="0 0 630 ${height}" width="630" height="${height}" role="img" aria-labelledby="title desc">
  <title id="title">${xml(title)}</title><desc id="desc">${xml(description)}</desc>
  <rect width="630" height="${height}" rx="8" fill="#202226"/>
  <g fill="#f1f2f4" font-family="system-ui, sans-serif" font-size="16">${legend}${groups}</g>
</svg>`;
}

function fromRichHtml(html) {
  const template = document.createElement('template');
  template.innerHTML = html;
  const citations = [];
  const assets = [];
  for (const anchor of template.content.querySelectorAll('a[href]')) {
    const icon = [...anchor.querySelectorAll('img[src]')].find(image => publisherHome(image.getAttribute('src')));
    const href = webUrl(withoutTracking(anchor.getAttribute('href')));
    const label = citationLabel(anchor.textContent);
    if (!icon || !href || !label || publisherHome(href.href)) continue;
    const group = label.more ? `+${label.more}` : '';
    const text = `\n\n[image](<${webUrl(icon.getAttribute('src')).href}>)\n\n[${escapeLabel(label.title)}](<${href.href}>)${group}\n\n`;
    anchor.replaceWith(document.createTextNode(`\uE002note-cite-${citations.push(text) - 1}\uE003`));
  }
  for (const figure of template.content.querySelectorAll('figure')) {
    const caption = figure.querySelector('figcaption');
    const images = figure.querySelectorAll('img');
    if (images.length !== 1 || !caption?.textContent.trim() || caption.querySelector('a[href]')) continue;
    const image = images[0];
    const size = (image.getAttribute('alt') || '').match(sizeSuffix)?.[0] || '';
    image.setAttribute('alt', caption.textContent.trim() + size);
    caption.remove();
  }
  for (const svg of template.content.querySelectorAll('svg')) {
    if (svg.closest('button, a, [aria-hidden="true"]')) continue;
    const dimensions = (svg.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
    const width = dimensions[2] || parseFloat(svg.getAttribute('width'));
    const height = dimensions[3] || parseFloat(svg.getAttribute('height'));
    if (!svg.querySelector('title') && svg.getAttribute('role') !== 'img' && !(width >= 64 && height >= 64)) continue;
    const token = captureSvg(svg.outerHTML, assets);
    if (token) svg.replaceWith(document.createTextNode(`\n\n${token}\n\n`));
  }
  const body = htmlToMarkdown(template.content).replace(/\uE002note-cite-(\d+)\uE003/g,
    (token, index) => citations[Number(index)] ?? token);
  return { body, assets };
}

function cleanMarkup(markdown, existing = '', assets = []) {
  const lines = markdown.split(/\r?\n/);
  const output = [];
  const definitions = [];
  const used = new Set([...(existing + '\n' + markdown).matchAll(/\[\^([^\]\s]+)\]/g)]
    .map(match => match[1].toLowerCase()));
  const stats = { direct: 0, images: 0, tracking: 0 };
  const frontMatterEnd = lines[0] === '---' ? lines.findIndex((line, index) => index > 0 && /^(---|\.\.\.)[ \t]*$/.test(line)) : -1;
  let nextId = 1;
  let allowDiagnosisLabel = true; // A pasted excerpt may start within a differential.

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    if (index <= frontMatterEnd) { output.push(line); continue; }
    const opener = line.match(fence);
    if (opener) {
      let end = index + 1;
      for (; end < lines.length; end++) {
        const closer = lines[end].match(fence);
        if (closer && !closer[3].trim() && closer[2].startsWith(opener[2])) break;
      }
      const body = lines.slice(index + 1, end).join('\n').trim();
      const svg = end < lines.length && /^(?:svg|xml|html)?$/i.test(opener[3].trim())
        && svgStart.test(body) && svgEnd.test(body) && captureSvg(body, assets);
      output.push(...(svg ? [opener[1] + svg] : lines.slice(index, end + 1)));
      index = end;
      continue;
    }
    if (svgStart.test(line.trimStart())) {
      const end = lines.findIndex((entry, at) => at >= index && svgEnd.test(entry));
      const svg = end >= 0 && captureSvg(lines.slice(index, end + 1).join('\n').trimStart(), assets);
      if (svg) {
        output.push(line.match(/^[ \t]*/)[0] + svg);
        index = end;
        continue;
      }
    }
    const data = line.match(dataSvgEmbed);
    if (data && data[4].length <= 2_000_000) {
      let markup;
      try {
        markup = /;base64$/i.test(data[3]) ? Buffer.from(data[4], 'base64').toString('utf8')
          : decodeURIComponent(data[4].replace(/\\([()])/g, '$1'));
      } catch { /* Leave malformed image data in the note. */ }
      const svg = markup && captureSvg(markup.trim(), assets);
      if (svg) {
        if (data[2].trim()) assets[assets.length - 1].label = data[2];
        output.push(data[1] + svg);
        if (data[5].trim()) output.push('', data[1] + data[5].trim());
        continue;
      }
    }
    const scoreCard = flattenedScoreCard(lines, index);
    if (scoreCard) {
      const svg = captureSvg(scoreCardSvg(scoreCard), assets);
      if (svg) {
        const previous = output.findLast(entry => entry.trim())?.match(/^(#{1,6})[ \t]+/);
        const heading = line.match(/^#+/)[0];
        const caption = previous && heading.length <= previous[1].length
          ? '#'.repeat(Math.min(6, previous[1].length + 1)) + line.slice(heading.length) : line;
        output.push(caption, '');
        if (scoreCard.subtitle) output.push(cleanMarkupLine(scoreCard.subtitle, stats), '');
        output.push(svg);
        if (scoreCard.remainder) output.push('', cleanMarkupLine(scoreCard.remainder, stats));
        index = scoreCard.end;
        continue;
      }
    }
    const chart = flattenedBarChart(lines, index);
    if (chart) {
      const svg = captureSvg(barChartSvg(chart), assets);
      if (svg) {
        output.push(line, '');
        if (chart.subtitle) output.push(cleanMarkupLine(chart.subtitle, stats), '');
        output.push(svg);
        index = chart.end;
        continue;
      }
    }
    if (/^##\s/.test(line)) allowDiagnosisLabel = /^##\s+[*_]*(?:differential diagnos(?:is|es)|ddx)\b/i.test(line);
    const captioned = detachedCaption(lines, index, allowDiagnosisLabel);
    if (captioned) {
      stats.images++;
      output.push(captioned.text);
      index = captioned.end;
      continue;
    }
    const icon = line.match(faviconLink);
    const home = icon && publisherHome(icon[1]);
    if (home) {
      let next = index + 1;
      while (next < lines.length && !lines[next].trim()) next++;
      const label = next < lines.length && citationLabel(lines[next]);
      const indent = line.match(/^[ \t]*/)[0];
      if (label && lines[next].match(/^[ \t]*/)[0] === indent) {
        let id;
        do { id = 'chatgpt-source-' + nextId++; } while (used.has(id));
        used.add(id);
        const reference = `[^${id}]`;
        let definition = `${reference}: [${escapeLabel(label.title)}](<${label.href || home}>)`;
        if (!label.href) definition += ' Publisher homepage. Article URL unavailable in the paste.';
        if (label.more) definition += ` ${label.more} additional ${label.more === 1 ? 'source was' : 'sources were'} listed without URLs.`;
        definitions.push(definition);
        let previous = output.length - 1;
        while (previous >= 0 && !output[previous].trim()) previous--;
        if (previous > frontMatterEnd && !/^\s*(?:#{1,6}\s|[|>]|[-*+]\s*$|(?:-{3,}|\*{3,}|_{3,})\s*$|`{3,}|~{3,})/.test(output[previous])
          && !/\|\s*$/.test(output[previous])) {
          output[previous] = output[previous].replace(/([ \t]*)$/, reference + '$1');
          output.length = previous + 1;
        } else output.push(indent + reference);
        if (label.href) stats.direct++;
        index = next;
        continue;
      }
    }
    output.push(cleanMarkupLine(line, stats));
  }
  return { body: output.join('\n'), definitions, assets, stats };
}

function withFootnotes(body, definitions) {
  if (!definitions.length) return body;
  const gap = !body || /\r?\n\r?\n$/.test(body) ? '' : /\r?\n$/.test(body) ? '\n' : '\n\n';
  return body + gap + definitions.join('\n') + '\n';
}

async function readClipboard() {
  const desktop = require('electron').clipboard;
  if (desktop?.readHTML && desktop?.readText) {
    const formats = await desktop.availableFormats?.() || [];
    const svg = formats.find(format => /^(image\/svg\+xml|public\.svg-image)$/i.test(format));
    const markdown = formats.find(format => /^(text\/markdown|public\.markdown)$/i.test(format));
    return {
      plain: (markdown && (await desktop.readBuffer(markdown)).toString('utf8')) || await desktop.readText(),
      html: await desktop.readHTML(),
      svg: svg ? (await desktop.readBuffer(svg)).toString('utf8') : '',
    };
  }
  const items = desktop?.read ? await desktop.read() : await navigator.clipboard.read();
  const read = async type => {
    const item = items.find(entry => entry.types.includes(type));
    return item ? (await item.getType(type)).text() : '';
  };
  return { plain: await read('text/markdown') || await read('text/plain'), html: await read('text/html'), svg: await read('image/svg+xml') };
}

function cleanClipboard({ plain, html, svg }, existing) {
  const markdown = svg && !/<svg\b/i.test(plain) ? [plain, svg].filter(Boolean).join('\n\n') : plain;
  const raw = cleanMarkup(markdown, existing);
  if (!html) return raw;
  const rich = fromRichHtml(html);
  const alternative = cleanMarkup(rich.body, existing, rich.assets);
  return !raw.body.trim() || alternative.stats.direct > raw.stats.direct || alternative.assets.length > raw.assets.length
    || (alternative.stats.images > raw.stats.images && raw.assets.length === 0) ? alternative : raw;
}

function collectImages(markdown) {
  const images = [];
  let offset = 0;
  let fence;
  for (const line of markdown.split('\n')) {
    const marker = line.match(/^\s*(?:>\s*)?(`{3,}|~{3,})(.*)$/);
    if (marker) {
      if (!fence) fence = marker[1];
      else if (marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim()) fence = undefined;
    } else if (!fence) {
      const visible = line.replace(inlineCode, token => ' '.repeat(token.length));
      for (const match of visible.matchAll(markdownImage)) {
        const destination = match[1];
        add(destination.replace(/^<|>$/g, ''), offset + match.index + match[0].length - destination.length
          + (destination.startsWith('<') ? 1 : 0));
      }
      for (const match of visible.matchAll(wikiImage)) add(match[1], offset + match.index + 3, true);
      for (const match of visible.matchAll(htmlImage)) add(match[3], offset + match.index + match[1].length + 1);
    }
    offset += line.length + 1;
  }
  return images.sort((a, b) => b.start - a.start);

  function add(target, start, wiki = false) {
    const url = webUrl(target);
    if (url || (imageFile.test(target) && !/^[a-z][a-z0-9+.-]*:/i.test(target))) {
      images.push({ start, end: start + target.length, target, url: url?.href, wiki });
    }
  }
}

function imageExtension(buffer, headers) {
  if (!buffer.length || buffer.length > 25 * 1024 * 1024) return null;
  if (buffer.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') return 'png';
  if (buffer.subarray(0, 3).toString('hex') === 'ffd8ff') return 'jpg';
  if (/^GIF8[79]a$/.test(buffer.toString('ascii', 0, 6))) return 'gif';
  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  if (buffer.toString('ascii', 4, 8) === 'ftyp' && /^(avif|avis)$/.test(buffer.toString('ascii', 8, 12))) return 'avif';
  if (buffer.toString('ascii', 0, 2) === 'BM') return 'bmp';
  const type = Object.entries(headers || {}).find(([key]) => key.toLowerCase() === 'content-type')?.[1];
  if (/^image\/svg\+xml(?:;|$)/i.test(type || '')) return 'svg';
  return null;
}

// Bitmap and canvas conversion adapted from Image Processor, weizwz/obsidian-image (MIT).
async function smallerWebp(bytes, extension) {
  const original = { bytes, extension };
  if (!imageMime[extension] || (extension === 'webp' && bytes.toString('ascii', 12, 16) === 'VP8X' && (bytes[20] & 2))
    || (extension === 'avif' && bytes.toString('ascii', 8, 12) === 'avis')) return original;
  let bitmap;
  try {
    bitmap = await createImageBitmap(new Blob([bytes], { type: imageMime[extension] }));
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext('2d');
    if (!context) return original;
    context.drawImage(bitmap, 0, 0);
    const compressed = Buffer.from(await (await canvas.convertToBlob({ type: 'image/webp', quality: webpQuality })).arrayBuffer());
    if (compressed.length < bytes.length && imageExtension(compressed) === 'webp') return { bytes: compressed, extension: 'webp' };
    return original;
  } catch { return original; }
  finally { bitmap?.close(); }
}

async function requestImage(url) {
  let timeout;
  try {
    return await Promise.race([
      requestUrl({ url, headers: { Accept: 'image/*,*/*;q=0.5' }, throw: false }),
      new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error('Image download timed out.')), 15000); }),
    ]);
  } finally {
    clearTimeout(timeout);
  }
}

module.exports = class MediNote extends Plugin {
  async onload() {
    const saved = await this.loadData().catch(() => null);
    this.generatorPreferences = {
      region: typeof saved?.region === 'string' ? saved.region : '',
      template: typeof saved?.template === 'string' ? saved.template : defaultTemplate,
      effort: thinkingEfforts.includes(saved?.effort) ? saved.effort : '',
      temporary: saved?.temporary !== false,
    };
    this.preparing = new Set();
    this.addCommand({
      id: 'prepare-current-note',
      name: 'Prepare current note',
      checkCallback: checking => {
        const view = this.app.workspace.getActiveViewOfType(MarkdownView);
        if (!view?.file || this.preparing.has(view.file)) return false;
        if (!checking) void this.prepare(view, view.file);
        return true;
      },
    });
    this.addCommand({
      id: 'paste-with-cleanup',
      name: 'Paste with cleanup',
      editorCallback: (editor, info) => {
        if (info.file) void this.pasteWithCleanup(editor, info.file);
      },
    });
    this.registerView(chatViewType, leaf => new ChatGPTPanel(leaf, this));
    this.addCommand({ id: 'generate-note', name: 'Generate medical note', callback: () => this.openGenerator() });
    this.addCommand({ id: 'open-chatgpt-panel', name: 'Open ChatGPT panel', callback: () => {
      void this.openPanel().catch(error => new Notice(error.message || 'Could not open ChatGPT.'));
    } });
    this.addCommand({ id: 'reload-chatgpt-panel', name: 'Reload ChatGPT panel', checkCallback: checking => {
      const leaf = this.app.workspace.getLeavesOfType(chatViewType)[0];
      if (!leaf) return false;
      if (!checking) {
        void this.revealChatPanel(leaf).then(view => view.reloadChat())
          .catch(error => new Notice(error.message || 'Could not reload the ChatGPT panel.'));
      }
      return true;
    } });
    this.addCommand({ id: 'cancel-note-draft', name: 'Cancel medical note draft', checkCallback: checking => {
      if (!this.job || this.job.saving) return false;
      if (!checking) this.stopWatching();
      return true;
    } });
    this.addCommand({ id: 'copy-chatgpt-prompt', name: 'Copy prepared ChatGPT prompt', checkCallback: checking => {
      if (!this.job || this.job.sent) return false;
      if (!checking) void navigator.clipboard.writeText(this.job.prompt)
        .then(() => new Notice('Prompt copied.')).catch(() => new Notice('Could not copy the prompt.'));
      return true;
    } });
    this.addCommand({ id: 'import-chatgpt-response', name: 'Import copied ChatGPT note', checkCallback: checking => {
      if (!this.job || this.job.saving) return false;
      if (!checking) void this.importClipboard(this.job);
      return true;
    } });
    this.addCommand({ id: 'import-finished-chatgpt-response', name: 'Import finished ChatGPT reply', checkCallback: checking => {
      const leaf = this.app.workspace.getLeavesOfType(chatViewType)[0];
      if (!leaf || this.job?.saving) return false;
      if (!checking) void this.importFinishedReply(leaf);
      return true;
    } });
  }

  onunload() {
    this.modal?.close();
    this.stopWatching();
  }

  async rememberGeneratorPreferences(preferences) {
    this.generatorPreferences = preferences;
    try { await this.saveData(preferences); }
    catch { new Notice('Could not save the medical note preferences.'); }
  }

  stopWatching() {
    const previous = this.job;
    clearTimeout(this.job?.timer);
    this.job?.status?.empty();
    this.job = null;
    if (previous?.sent) this.app.workspace.requestSaveLayout();
  }

  openGenerator() {
    if (this.job) {
      new Notice('Finish or cancel the current medical note before starting another.');
    } else if (!this.modal?.modalEl.isConnected) {
      this.modal = new GenerateNoteModal(this);
      this.modal.open();
    }
  }

  async openPanel({ fresh = false, temporary = false } = {}) {
    const workspace = this.app.workspace;
    let leaf = workspace.getLeavesOfType(chatViewType)[0];
    if (!leaf) {
      leaf = workspace.getRightLeaf(false);
      if (!leaf) throw new Error('Could not open the right sidebar.');
      await leaf.setViewState({ type: chatViewType, active: true });
    }
    const view = await this.revealChatPanel(leaf);
    if (fresh && !this.job) view.openNewChat(temporary ? temporaryChatUrl : undefined);
    return leaf;
  }

  async revealChatPanel(leaf) {
    // A saved sidebar tab can be a placeholder until Obsidian reveals it.
    await this.app.workspace.revealLeaf(leaf);
    if (!(leaf.view instanceof ChatGPTPanel)) throw new Error('Could not open the ChatGPT panel.');
    return leaf.view;
  }

  async openChat(input, prompt, template) {
    if (this.job) throw new Error('A medical note is already in progress.');
    const message = makePrompt(input, prompt, template);
    const temporary = input.temporary ?? this.generatorPreferences.temporary;
    const leaf = await this.openPanel({ fresh: true, temporary });
    if (this.job) throw new Error('A medical note is already in progress.');
    const job = { leaf, topic: input.topic, effort: input.effort, temporary, prompt: message, status: leaf.view.draftStatus };
    this.job = job;
    job.status.setText('Opening a new ChatGPT conversation…');
    this.watch(job);
  }

  watch(job) {
    job.timer = setTimeout(async () => {
      if (this.job !== job || !(job.leaf.view instanceof ChatGPTPanel)) {
        if (this.job === job) this.stopWatching();
        return;
      }
      const frame = chatFrame(job.leaf);
      if (frame && !job.sent && !job.saving) await this.sendPrompt(job);
      if (this.job !== job) return;
      if (job.sent && !job.saving) {
        const response = await onChatPage(frame, readResponse, null);
        if (this.job !== job) return;
        let note = '';
        try { note = readChatNote(responseMarkdown(response)); }
        catch { job.status.setText('ChatGPT replied, but the note could not be converted. Try Import copied ChatGPT note.'); }
        if (note && response?.html && !job.figuresPrepared) {
          job.figuresPrepared = true;
          await onChatPage(frame, prepareRenderedFigures, null);
          if (this.job === job) this.watch(job);
          return;
        }
        job.stablePolls = note && note === job.lastResponse ? (job.stablePolls ?? 0) + 1 : 0;
        if (note && job.stablePolls >= 2) {
          await this.saveNote(job, note, response?.visuals ?? []);
          return;
        }
        job.lastResponse = note;
      }
      if (this.job === job) this.watch(job);
    }, job.sent ? 2000 : 1000);
  }

  async sendPrompt(job) {
    const frame = chatFrame(job.leaf);
    if (job.effort && !job.effortApplied) {
      const effort = await onChatPage(frame, chooseThinkingEffort, { effort: job.effort, levels: thinkingEfforts });
      if (this.job !== job) return;
      if (effort === 'existing-chat') {
        await this.recoverFreshChat(job, frame);
        return;
      }
      if (effort === 'right' || effort === 'left' || effort === 'close') {
        frame.focus();
        try {
          const key = { right: 'Right', left: 'Left', close: 'Escape' }[effort];
          pressChatKey(frame, key);
          if (effort === 'close') job.effortApplied = true;
        } catch { job.status.setText('Waiting for the ChatGPT thinking effort control…'); }
        return;
      }
      if (effort !== 'applied') {
        const message = effort === 'unavailable' ? job.effort + ' is unavailable in this ChatGPT account.'
          : effort === 'sign-in' ? 'Sign in to ChatGPT. The prompt will send automatically.'
            : 'Setting ChatGPT thinking effort to ' + job.effort + '…';
        if (job.status.textContent !== message) job.status.setText(message);
        return;
      }
      job.effortApplied = true;
    }
    const send = { prompt: job.prompt, temporary: job.temporary };
    let result = await onChatPage(frame, sendInChat, send);
    if (this.job !== job) return;
    if (result === 'ready') {
      try {
        frame.focus();
        result = await onChatPage(frame, sendInChat, send);
        if (this.job !== job) return;
        if (result === 'ready') {
          await frame.insertText(job.prompt);
          result = 'filled';
        }
      } catch {
        result = 'unavailable';
      }
    }
    if (this.job !== job) return;
    if (result === 'existing-chat') {
      await this.recoverFreshChat(job, frame);
      return;
    }
    if (result === 'filled' && typeof frame.sendInputEvent === 'function' && !job.enterSent) {
      frame.focus();
      result = await onChatPage(frame, sendInChat, send);
      if (this.job !== job) return;
      if (result === 'filled') {
        try {
          pressChatKey(frame, 'Enter');
          job.enterSent = true;
        } catch { /* Keep checking the Send control. */ }
      }
    }
    if (result === 'sent') {
      job.sent = true;
      this.app.workspace.requestSaveLayout();
    }
    const messages = {
      sent: 'Waiting for ChatGPT to finish…',
      'sign-in': 'Sign in to ChatGPT. The prompt will send automatically.',
      unavailable: 'Waiting for the ChatGPT message field…',
      filled: 'Waiting for ChatGPT to accept the prepared prompt…',
      occupied: 'Clear the other text in the ChatGPT composer to send the prepared prompt.',
      'chat-mode-mismatch': job.temporary ? 'Waiting for ChatGPT to confirm Temporary Chat…' : 'Waiting for a regular ChatGPT conversation…',
    };
    if (messages[result] && job.status.textContent !== messages[result]) job.status.setText(messages[result]);
  }

  async recoverFreshChat(job, frame) {
    if (job.reopened) {
      job.status.setText('Waiting for a fresh ChatGPT conversation…');
      return;
    }
    job.reopened = true;
    job.effortApplied = false;
    job.enterSent = false;
    if ((job.temporary || !await onChatPage(frame, openFreshChat, null)) && this.job === job && job.leaf.view instanceof ChatGPTPanel) {
      job.leaf.view.openNewChat(job.temporary ? temporaryChatUrl : undefined);
    }
  }

  async importClipboard(job) {
    try {
      const note = readChatNote(await navigator.clipboard.readText());
      if (!note) throw new Error('Copy the complete Markdown note from ChatGPT, then try again.');
      await this.saveNote(job, note);
    } catch (error) {
      job.status?.setText(error.message || 'Could not import the copied note.');
      new Notice(error.message || 'Could not import the copied note.');
    }
  }

  async importFinishedReply(leaf) {
    try {
      const view = await this.revealChatPanel(leaf);
      if (view.conversation && view.lastImport === view.conversation) {
        new Notice('This ChatGPT conversation was already imported.');
        return;
      }
      const frame = chatFrame(leaf);
      let response = await onChatPage(frame, readResponse, null);
      if (response?.html && readChatNote(responseMarkdown(response))) {
        await onChatPage(frame, prepareRenderedFigures, null);
        response = await onChatPage(frame, readResponse, null);
      }
      const note = readChatNote(responseMarkdown(response));
      if (!note) throw new Error('The panel has no finished Markdown note to import.');
      if (view.temporary && view.lastTemporaryImport === createHash('sha256').update(note).digest('hex')) {
        new Notice('This Temporary Chat reply was already imported.');
        return;
      }
      if (!this.job) this.job = { leaf, topic: response.title || 'Medical Note', status: view.draftStatus };
      await this.saveNote(this.job, note, response.visuals ?? []);
    } catch (error) {
      new Notice(error.message || 'Could not import the finished note.');
    }
  }

  async saveNote(job, note, visuals = []) {
    if (this.job !== job || job.saving) return;
    job.saving = true;
    clearTimeout(job.timer);
    job.status?.setText('Saving the note and its figures…');
    const importKey = createHash('sha256').update(note).digest('hex');
    try {
      const vault = this.app.vault;
      if (!job.file) {
        const base = safeTitle(note, job.topic) + ' \u2014 ' + window.moment().format('YYYYMMDD');
        let filename = base + '.md';
        for (let suffix = 2; vault.getAbstractFileByPath(filename); suffix++) filename = base + ' (' + suffix + ').md';
        const assets = new Map();
        for (const visual of visuals) {
          let replacement = visual.fallback;
          try {
            const frame = chatFrame(job.leaf);
            const bounds = await onChatPage(frame, visualBounds, visual.marker);
            if (bounds) {
              const image = await frame.capturePage(bounds);
              if (!image.isEmpty()) {
                const asset = await this.saveImage({ bytes: image.toPNG(), extension: 'png' }, filename, assets);
                const caption = visual.label.replace(/[\[\]\r\n|]/g, ' ').trim();
                replacement = '![' + caption + (/calculat/i.test(caption) ? ' (static)' : '') + '](<' + asset + '>)';
              }
            }
          } catch { /* Keep available text when the rendered visual cannot be captured. */ }
          note = note.replace(visual.marker, () => replacement);
        }
        job.file = await vault.create(filename, note.trimEnd() + '\n');
      }
      const view = { file: job.file, getMode: () => 'preview' };
      if (!await this.prepare(view, job.file)) {
        job.status?.setText('The note is saved. Run Import finished ChatGPT reply to retry cleanup.');
        return;
      }
      if (job.leaf?.view?.temporary) job.leaf.view.lastTemporaryImport = importKey;
      else if (job.leaf?.view) job.leaf.view.lastImport = job.leaf.view.conversation;
      await this.app.workspace.getLeaf('tab').openFile(job.file);
      this.stopWatching();
    } catch (error) {
      job.status?.setText(error.message || 'Could not save the note.');
      new Notice(error.message || 'Could not save the note.');
    } finally {
      job.saving = false;
    }
  }

  async prepare(view, file) {
    if (this.preparing.has(file)) return false;
    this.preparing.add(file);
    const { vault, fileManager } = this.app;
    try {
      const reading = view.getMode() !== 'source';
      const read = () => reading ? vault.read(file) : view.editor.getValue();
      const original = await read();
      if (!original.trim()) throw new Error('The current note is empty.');
      const note = readHeader(original, file.basename);
      const basename = newBasename(note.title, file.basename);
      const sourcePath = file.path;
      const folder = path.dirname(sourcePath);
      let destination = path.join(folder, `${basename}.md`);
      for (let sequence = 2; destination !== sourcePath && vault.getAbstractFileByPath(destination); sequence++) {
        destination = path.join(folder, `${basename} (${sequence}).md`);
      }
      const cleaned = cleanMarkup(note.body);
      const localized = await this.localize(cleaned, sourcePath, destination);
      const repaired = note.frontMatter + withFootnotes(localized.body, cleaned.definitions);
      const unchanged = async () => view.file === file && await read() === original;
      if (file.path !== sourcePath || !await unchanged()) throw new Error('The note changed while preparing it. Run the command again.');
      if (destination !== file.path) {
        if (!reading) await view.save();
        await fileManager.renameFile(file, destination);
      }
      if (repaired !== original) {
        if (reading) {
          await vault.process(file, current => {
            if (current !== original) throw new Error('The note changed while preparing it. Run the command again.');
            return repaired;
          });
        } else {
          if (!await unchanged()) throw new Error('The note changed while preparing it. Run the command again.');
          view.editor.transaction({ changes: [{ from: { line: 0, ch: 0 }, to: view.editor.offsetToPos(original.length), text: repaired }] });
          await view.save();
        }
      }
      await this.moveLocalDiagrams(file, localized);
      this.showResult(`Prepared ${file.basename}`, localized, cleaned.definitions.length);
      return true;
    } catch (error) {
      new Notice(error instanceof Error ? error.message : 'Could not prepare the note.', 8000);
      return false;
    } finally {
      this.preparing.delete(file);
    }
  }

  async pasteWithCleanup(editor, file) {
    if (this.preparing.has(file)) return;
    if (editor.listSelections().length !== 1) {
      new Notice('Paste with cleanup needs a single cursor or selection.');
      return;
    }
    this.preparing.add(file);
    try {
      const original = editor.getValue();
      const from = editor.getCursor('from');
      const to = editor.getCursor('to');
      const start = editor.posToOffset(from);
      const end = editor.posToOffset(to);
      const notePath = file.path;
      const cleaned = cleanClipboard(await readClipboard(), original);
      if (!cleaned.body.trim()) throw new Error('The clipboard has no note text or SVG to paste.');
      const localized = await this.localize(cleaned, notePath);
      const body = localized.body;
      if (this.app.workspace.getActiveFile() !== file || file.path !== notePath || editor.getValue() !== original
        || editor.posToOffset(editor.getCursor('from')) !== start || editor.posToOffset(editor.getCursor('to')) !== end) {
        throw new Error('The note or cursor changed during cleanup. Run the paste command again.');
      }
      const changes = [{ from, to, text: body }];
      if (cleaned.definitions.length) {
        if (end === original.length) {
          changes[0].text = withFootnotes(original.slice(0, start) + body, cleaned.definitions).slice(start);
        } else {
          const endOfNote = editor.offsetToPos(original.length);
          changes.push({ from: endOfNote, to: endOfNote, text: withFootnotes(original, cleaned.definitions).slice(original.length) });
        }
      }
      const pasted = body.split('\n');
      editor.transaction({ changes, selection: { from: {
        line: from.line + pasted.length - 1, ch: (pasted.length === 1 ? from.ch : 0) + pasted.at(-1).length,
      } } });
      if (localized.moves.size) {
        const view = this.app.workspace.getActiveViewOfType(MarkdownView);
        if (view?.file === file) await view.save();
        await this.moveLocalDiagrams(file, localized);
      }
      this.showResult('Pasted with cleanup', localized, cleaned.definitions.length);
    } catch (error) {
      new Notice(error instanceof Error ? error.message : 'Could not read or clean the clipboard.', 8000);
    } finally {
      this.preparing.delete(file);
    }
  }

  async localize(cleaned, sourcePath, notePath = sourcePath) {
    const images = collectImages(cleaned.body);
    const moves = new Map();
    const external = new Set();
    const sources = new Map();
    for (const image of images) {
      if (image.url) {
        image.key = image.url;
        external.add(image.url);
        sources.set(image.key, { url: image.url });
      } else {
        const file = this.resolveImage(image, sourcePath);
        if (file && !this.isOrganized(file.path, notePath)) {
          if (/\.svg$/i.test(file.path) && this.app.metadataCache?.resolvedLinks
            && !Object.entries(this.app.metadataCache.resolvedLinks).some(([note, links]) => note !== sourcePath && links[file.path])) {
            if (!moves.has(file)) moves.set(file, new Set());
            moves.get(file).add(image.target);
            continue;
          }
          image.key = file.path;
          sources.set(image.key, { file });
        }
      }
    }
    const work = [...sources.entries()];
    const relativePath = attachment => path.relative(path.dirname(notePath), attachment).split('/')
      .map(part => encodeURIComponent(part).replace(/[()]/g, char => char === '(' ? '%28' : '%29')).join('/');
    const saved = new Map();
    let finished = 0;
    let body = cleaned.body;
    const downloads = new Map();
    const progress = work.length ? new Notice(`Preparing images · 0/${work.length}`, 0) : undefined;
    try {
      for (let start = 0; start < work.length; start += 4) {
        await Promise.all(work.slice(start, start + 4).map(async ([key, input]) => {
          try {
            const image = input.url ? await this.readRemote(input.url) : await this.readLocal(input.file);
            downloads.set(key, await this.saveImage(image, notePath, saved));
          } catch { /* Keep the original destination for retry. */ }
          progress?.setMessage(`Preparing images · ${++finished}/${work.length}`);
        }));
      }
    } finally {
      progress?.hide();
    }
    for (const image of images) {
      const attachment = downloads.get(image.key);
      if (!attachment) continue;
      body = body.slice(0, image.start) + (image.wiki ? attachment : relativePath(attachment)) + body.slice(image.end);
    }
    const diagrams = [];
    let stored = 0;
    for (const asset of cleaned.assets) {
      try {
        const attachment = await this.saveAttachment(Buffer.from(asset.markup), 'svg', notePath, saved);
        diagrams.push(`![${escapeLabel(asset.label)}](${relativePath(attachment)})`);
        stored++;
      } catch { diagrams.push(asset.markup); }
    }
    body = body.replace(svgMarker, (marker, index) => diagrams[Number(index)] ?? marker);
    return { body, moves, images: downloads.size, diagrams: stored, imageFailures: [...external].filter(key => !downloads.has(key)).length,
      localFailures: work.filter(([key, item]) => item.file && !downloads.has(key)).length, diagramFailures: diagrams.length - stored };
  }

  showResult(message, { images, diagrams, imageFailures, localFailures, diagramFailures }, citations) {
    const result = [message];
    if (citations) result.push(`${citations} ${citations === 1 ? 'citation' : 'citations'} cleaned`);
    if (images) result.push(`${images} ${images === 1 ? 'image' : 'images'} saved locally`);
    if (diagrams) result.push(`${diagrams} ${diagrams === 1 ? 'diagram' : 'diagrams'} saved locally`);
    if (imageFailures) result.push(`${imageFailures} ${imageFailures === 1 ? 'image URL' : 'image URLs'} kept for retry`);
    if (localFailures) result.push(`${localFailures} ${localFailures === 1 ? 'local image link' : 'local image links'} kept for retry`);
    if (diagramFailures) result.push(`${diagramFailures} ${diagramFailures === 1 ? 'diagram' : 'diagrams'} kept inline`);
    new Notice(result.join(' · '), imageFailures || localFailures || diagramFailures ? 8000 : 4000);
  }

  resolveImage(image, sourcePath) {
    const { vault, metadataCache } = this.app;
    let target;
    try { target = decodeURIComponent(image.target); } catch { target = image.target; }
    const relative = path.normalize(path.join(path.dirname(sourcePath), target));
    const rootRelative = target.replace(/^\/+/, '');
    const file = (image.wiki || target.startsWith('/') ? null : vault.getAbstractFileByPath(relative))
      || vault.getAbstractFileByPath(rootRelative) || metadataCache?.getFirstLinkpathDest(target, sourcePath);
    return file && imageFile.test(file.path) ? file : null;
  }

  isOrganized(filePath, notePath) {
    const name = path.basename(notePath, '.md');
    const stem = path.basename(filePath, path.extname(filePath));
    return path.dirname(filePath) === path.join(attachmentRoot, name) && stem.startsWith(`${name}-`)
      && /^\d{13}(?:-\d+)?$/.test(stem.slice(name.length + 1));
  }

  async readLocal(file) {
    const bytes = Buffer.from(await this.app.vault.readBinary(file));
    const extension = imageExtension(bytes, file.path.toLowerCase().endsWith('.svg') ? { 'content-type': 'image/svg+xml' } : null);
    if (!extension) throw new Error('The attachment was not a supported image.');
    return { bytes, extension };
  }

  async readRemote(url) {
    const response = await requestImage(url);
    if (response.status < 200 || response.status >= 300) throw new Error('The image could not be downloaded.');
    const bytes = Buffer.from(response.arrayBuffer);
    const extension = imageExtension(bytes, response.headers);
    if (!extension) throw new Error('The response was not a supported image.');
    return { bytes, extension };
  }

  async saveImage({ bytes, extension }, notePath, saved) {
    if (extension === 'svg') {
      const safe = sanitizeSvg(bytes.toString('utf8').trimStart());
      if (!safe) throw new Error('The image was not a supported SVG.');
      return this.saveAttachment(Buffer.from(safe.markup), extension, notePath, saved);
    }
    const chosen = await smallerWebp(bytes, extension);
    return this.saveAttachment(chosen.bytes, chosen.extension, notePath, saved);
  }

  async saveAttachment(bytes, extension, notePath, saved) {
    const hash = createHash('sha256').update(bytes).digest('hex') + '.' + extension;
    if (!saved.has(hash)) saved.set(hash, this.writeAttachment(bytes, extension, notePath));
    return saved.get(hash);
  }

  async moveLocalDiagrams(note, result) {
    const { fileManager, vault } = this.app;
    for (const [file, targets] of result.moves) {
      try {
        const oldPath = file.path;
        const markdown = await vault.read(note);
        const matches = collectImages(markdown).filter(image => targets.has(image.target)
          && this.resolveImage(image, note.path)?.path === oldPath);
        if (!matches.length) continue;
        const folder = await this.attachmentFolder(note.path);
        const stem = path.join(folder, note.basename + '-' + Date.now());
        let destination = stem + '.svg';
        for (let suffix = 1; vault.getAbstractFileByPath(destination); suffix++) destination = stem + '-' + suffix + '.svg';
        await fileManager.renameFile(file, destination);
        // Obsidian can leave links unchanged when automatic link updates are disabled.
        await vault.process(note, current => {
          for (const image of collectImages(current)) {
            if (!matches.some(match => match.target === image.target && match.wiki === image.wiki)) continue;
            const target = image.wiki ? destination : path.relative(path.dirname(note.path), destination)
              .split('/').map(part => encodeURIComponent(part).replace(/\(/g, '%28').replace(/\)/g, '%29')).join('/');
            current = current.slice(0, image.start) + target + current.slice(image.end);
          }
          return current;
        });
        result.diagrams++;
      } catch { result.localFailures++; }
    }
  }

  async attachmentFolder(notePath) {
    const { vault } = this.app;
    const noteName = path.basename(notePath, '.md');
    const folder = path.join(attachmentRoot, noteName);
    for (const directory of [attachmentRoot, folder]) {
      if (vault.getAbstractFileByPath(directory)) continue;
      try { await vault.createFolder(directory); } catch (error) {
        if (!vault.getAbstractFileByPath(directory)) throw error;
      }
    }
    return folder;
  }

  async writeAttachment(bytes, extension, notePath) {
    const { vault } = this.app;
    const folder = await this.attachmentFolder(notePath);
    const stem = `${path.basename(notePath, '.md')}-${Date.now()}`;
    const data = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    for (let suffix = 0; ; suffix++) {
      const filename = `${stem}${suffix ? '-' + suffix : ''}.${extension}`;
      const target = path.join(folder, filename);
      if (vault.getAbstractFileByPath(target)) continue;
      try { return (await vault.createBinary(target, data)).path; } catch (error) {
        if (!vault.getAbstractFileByPath(target)) throw error;
      }
    }
  }
};
