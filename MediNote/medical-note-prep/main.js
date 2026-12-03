'use strict';

const { createHash } = require('crypto');
const { posix: path } = require('path');
const { MarkdownView, Notice, Plugin, htmlToMarkdown, parseYaml, requestUrl, stringifyYaml } = require('obsidian');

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
  const text = plainLabel(value);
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

function readLooseProperties(lines, start) {
  const line = plainLabel(lines[start].trim().replace(/^#{1,6}\s+/, '').replace(/^[-+]\s+/, ''))
    .replace(/(?:\*\*|__)(aliases?|tags?|title)(?:\*\*|__)?\s*:(?:\*\*|__)?/gi, '$1:');
  const quoteOrList = /\[[^\]]*\]|"(?:\\.|[^"\\])*"|'(?:''|[^'])*'/g;
  const protectedText = line.replace(quoteOrList, match => ' '.repeat(match.length));
  const keys = [...protectedText.matchAll(propertyName)];
  if (!keys.length || keys[0].index !== 0) return null;

  let next = start + 1;
  const entries = keys.map((match, index) => {
    const key = match[1].toLowerCase();
    const valueStart = match.index + match[0].length;
    const text = line.slice(valueStart, keys[index + 1]?.index ?? line.length).trim();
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
        try { parsed = parseYaml(yamlLines.join('\n')); } catch { /* Try the loose metadata reader below. */ }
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
          const loose = readLooseProperties(yamlLines, cursor);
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
  let cursor = 0;
  const segments = [];
  for (const code of line.matchAll(inlineCode)) {
    segments.push(clean(line.slice(cursor, code.index), false), code[0]);
    cursor = code.index + code[0].length;
  }
  return segments.join('') + clean(line.slice(cursor), true);

  function clean(text, atEnd) {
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

function flattenedBarChart(lines, start) {
  const title = lines[start].match(/^#{2,6}[ \t]+(.+)$/)?.[1].replace(/^(\*\*|__)(.*)\1$/, '$2').trim();
  if (!title) return null;
  // A flattened grouped chart has a legend, then repeated category and value blocks.
  const entries = lines.slice(start + 1, start + 90).flatMap((line, offset) =>
    line.trim() ? [{ text: line.trim(), index: start + offset + 1 }] : []);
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

function barChartSvg({ title, series, rows }) {
  const xml = text => text.replace(/[&<>]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[char]);
  const colors = ['#ed9a76', '#82b7fa', '#aacd83'];
  const numbers = rows.flatMap(row => row.numbers);
  const minimum = Math.min(0, ...numbers);
  const maximum = Math.max(0, ...numbers);
  const x = value => 24 + 460 * ((value - minimum) / ((maximum - minimum) || 1));
  const baseline = x(0);
  const groupHeight = 34 + series.length * 30;
  const height = 53 + groupHeight * rows.length;
  const legend = series.map((label, index) => {
    const left = 24 + index * 192;
    return `<rect x="${left}" y="21" width="12" height="12" fill="${colors[index]}"/><text x="${left + 20}" y="32">${xml(label)}</text>`;
  }).join('');
  const groups = rows.map((row, index) => {
    const top = 52 + index * groupHeight;
    const bars = row.numbers.map((number, column) => {
      const y = top + 25 + column * 30;
      const left = x(number);
      return `<rect x="${Math.min(left, baseline)}" y="${y}" width="${Math.abs(left - baseline)}" height="14" rx="2" fill="${colors[column]}"/><text x="504" y="${y + 12}">${xml(row.values[column])}</text>`;
    }).join('');
    return `<text x="24" y="${top + 12}" font-weight="600">${xml(row.label)}</text><path d="M${baseline} ${top + 21}v${series.length * 30 - 10}" stroke="#8b929c"/>${bars}`;
  }).join('');
  const description = rows.map(row => row.label + ': ' + row.values.map((value, index) => series[index] + ' ' + value).join(', ')).join('. ');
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
    const chart = flattenedBarChart(lines, index);
    if (chart) {
      const svg = captureSvg(barChartSvg(chart), assets);
      if (svg) {
        output.push(line, '', svg);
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

module.exports = class MedicalNotePrep extends Plugin {
  onload() {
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
