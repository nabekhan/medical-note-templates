'use strict';

const { ItemView, Modal, Notice, Plugin, Setting, htmlToMarkdown, requestUrl, stringifyYaml } = require('obsidian');

const repository = 'nabekhan/medical-note-templates';
const api = 'https://api.github.com/repos/' + repository;
const raw = 'https://raw.githubusercontent.com/' + repository;
const defaultTemplate = 'disease-or-condition-study-note.md';
const chatOrigin = 'https://chatgpt.com';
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

function sendInChat(prompt) {
  if (location.origin !== 'https://chatgpt.com') return 'unavailable';
  if (document.querySelector('[data-testid="login-button"], [data-testid="signup-button"]')
    || Array.from(document.querySelectorAll('header button')).some(button => /^log in$/i.test(button.textContent.trim()))) {
    return 'sign-in';
  }
  const normalize = text => text.replace(/[\s\u200B\u200E\u200F\uFEFF]/g, '');
  if (/^\/(?:g\/[^/]+\/)?c\//.test(location.pathname)) {
    const messages = document.querySelectorAll('[data-message-author-role="user"]');
    const last = messages[messages.length - 1];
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
    if (duplicate || !copy.contains(candidates[index]) || (!calculators.has(element) && (rect.width < 145 || rect.height < 95))
      || element.closest('button, [aria-hidden="true"]') || element.querySelector('img,svg[viewBox]')) continue;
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
  return { html: copy.innerHTML, title: markdown.querySelector('h1')?.textContent, visuals, equations };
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
  const markdown = normalizeRenderedMarkdown(htmlToMarkdown(fragment.content))
    .replace(/OBSIDIANCHATEQUATION(\d+)PLACEHOLDER/g, (marker, index) => response.equations?.[index] ?? marker);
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
      pendingTopic: job?.leaf === this.leaf && job.sent ? job.topic : '' };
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
    this.error.empty();
    try { this.frame.reload(); } catch { this.openNewChat(); }
  }

  openNewChat(url = chatOrigin + '/') {
    this.guest.empty();
    this.error.empty();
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
      const current = conversationUrl(event.url);
      if (current && current !== this.conversation) {
        this.conversation = current;
        this.app.workspace.requestSaveLayout();
      }
    };
    frame.addEventListener('did-navigate', remember);
    frame.addEventListener('did-navigate-in-page', remember);
    this.frame = frame;
    this.conversation = conversationUrl(url);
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
    let region = '';
    let template = '';
    let effort = '';
    let catalog;
    new Setting(this.contentEl).setName('Topic')
      .addText(text => {
        text.setPlaceholder('e.g. ADHD').onChange(value => { topic = value.trim(); });
        text.inputEl.setAttribute('aria-label', 'Topic');
        text.inputEl.focus();
      });
    new Setting(this.contentEl).setName('Province or territory')
      .addText(text => text.setPlaceholder('Canada').onChange(value => { region = value.trim(); }));
    let dropdown;
    new Setting(this.contentEl).setName('Template').addDropdown(control => { dropdown = control; });
    new Setting(this.contentEl).setName('Thinking effort').addDropdown(control => {
      control.addOption('', 'Keep ChatGPT’s current setting');
      for (const option of thinkingEfforts) control.addOption(option, option);
      control.onChange(value => { effort = value; });
    });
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
        await this.plugin.openChat({ topic, region, effort }, prompt, blankNote);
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
        template = catalog.templates.includes(defaultTemplate) ? defaultTemplate : catalog.templates[0];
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

module.exports = class MedicalNoteGenerator extends Plugin {
  onload() {
    this.registerView(chatViewType, leaf => new ChatGPTPanel(leaf, this));
    this.addCommand({ id: 'generate-note', name: 'Generate medical note', callback: () => this.openGenerator() });
    this.addCommand({ id: 'open-chatgpt-panel', name: 'Open ChatGPT panel', callback: () => {
      void this.openPanel().catch(error => new Notice(error.message || 'Could not open ChatGPT.'));
    } });
    this.addCommand({ id: 'reload-chatgpt-panel', name: 'Reload ChatGPT panel', checkCallback: checking => {
      const leaf = this.app.workspace.getLeavesOfType(chatViewType)[0];
      if (!leaf) return false;
      if (!checking) leaf.view.reloadChat();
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

  async openPanel({ fresh = false } = {}) {
    const workspace = this.app.workspace;
    let leaf = workspace.getLeavesOfType(chatViewType)[0];
    if (!leaf) {
      leaf = workspace.getRightLeaf(false);
      if (!leaf) throw new Error('Could not open the right sidebar.');
      await leaf.setViewState({ type: chatViewType, active: true });
    } else if (fresh) {
      leaf.view.openNewChat();
    }
    await workspace.revealLeaf(leaf);
    if (leaf.view.getViewType() !== chatViewType) throw new Error('Could not open the ChatGPT panel.');
    return leaf;
  }

  async openChat(input, prompt, template) {
    if (!this.app.plugins.getPlugin('medical-note-prep')?.prepare) {
      throw new Error('Enable Medical Note Prep in Community plugins first.');
    }
    if (this.job) throw new Error('A medical note is already in progress.');
    const message = makePrompt(input, prompt, template);
    const leaf = await this.openPanel({ fresh: true });
    if (this.job) throw new Error('A medical note is already in progress.');
    const job = { leaf, topic: input.topic, effort: input.effort, prompt: message, status: leaf.view.draftStatus };
    this.job = job;
    job.status.setText('Opening a new ChatGPT conversation…');
    this.watch(job);
  }

  watch(job) {
    job.timer = setTimeout(async () => {
      if (this.job !== job || job.leaf.view?.getViewType() !== chatViewType) {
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
    let result = await onChatPage(frame, sendInChat, job.prompt);
    if (this.job !== job) return;
    if (result === 'ready') {
      try {
        frame.focus();
        result = await onChatPage(frame, sendInChat, job.prompt);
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
      result = await onChatPage(frame, sendInChat, job.prompt);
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
    if (!await onChatPage(frame, openFreshChat, null) && this.job === job) job.leaf.view.openNewChat();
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
      if (leaf.view.conversation && leaf.view.lastImport === leaf.view.conversation) {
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
      if (!this.job) this.job = { leaf, topic: response.title || 'Medical Note', status: leaf.view.draftStatus };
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
    try {
      const prep = this.app.plugins.getPlugin('medical-note-prep');
      if (!prep?.prepare) throw new Error('Enable Medical Note Prep, then import the copied note again.');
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
                const asset = await prep.saveImage({ bytes: image.toPNG(), extension: 'png' }, filename, assets);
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
      if (!await prep.prepare(view, job.file)) {
        job.status?.setText('The note is saved. Run Import finished ChatGPT reply to retry cleanup.');
        return;
      }
      if (job.leaf?.view) job.leaf.view.lastImport = job.leaf.view.conversation;
      await this.app.workspace.getLeaf('tab').openFile(job.file);
      this.stopWatching();
    } catch (error) {
      job.status?.setText(error.message || 'Could not save the note.');
      new Notice(error.message || 'Could not save the note.');
    } finally {
      job.saving = false;
    }
  }
};
