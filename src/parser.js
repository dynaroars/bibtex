// BibTeX parser and grouping utilities

// Publication types in display order. Tools (including benchmarks) and news are @misc entries
// tagged with a matching keyword; any other entry of an unknown type is dropped.
export const TYPES = [
  { id: 'conference', label: 'Conference', plural: 'Conference Papers' },
  { id: 'journal', label: 'Journal', plural: 'Journal Articles' },
  { id: 'book', label: 'Book', plural: 'Books' },
  { id: 'chapter', label: 'Book Chapter', plural: 'Book Chapters' },
  { id: 'techreport', label: 'Tech Report', plural: 'Technical Reports' },
  { id: 'thesis', label: 'Thesis', plural: 'Theses' },
  { id: 'preprint', label: 'Preprint', plural: 'Preprints' },
  { id: 'tool', label: 'Tool', plural: 'Tools, Projects & Benchmarks' },
  { id: 'news', label: 'News', plural: 'News' }
];

const BIBTEX_TYPES = {
  inproceedings: 'conference',
  conference: 'conference',
  article: 'journal',
  book: 'book',
  booklet: 'book',
  incollection: 'chapter',
  inbook: 'chapter',
  techreport: 'techreport',
  phdthesis: 'thesis',
  mastersthesis: 'thesis',
  preprint: 'preprint',
  unpublished: 'preprint'
};

export function parseBibTeX(bibtexContent) {
  if (!bibtexContent || typeof bibtexContent !== 'string') return [];

  const stringDefs = extractStringDefinitions(bibtexContent);
  const rawEntries = extractEntries(bibtexContent);
  const entriesMap = new Map(rawEntries.map(e => [e.key, e]));
  const usedCrossrefs = new Set();

  const resolvedEntries = rawEntries.map(entry => {
    const parent = entriesMap.get(entry.fields.crossref);
    if (!parent) return entry;
    usedCrossrefs.add(parent.key);
    return {
      ...entry,
      fields: { ...parent.fields, ...entry.fields },
      raw: `${entry.raw}\n\n${parent.raw}`
    };
  });

  return resolvedEntries
    .filter(entry => !usedCrossrefs.has(entry.key))
    .map(entry => normalizeEntry(entry, stringDefs))
    .filter(Boolean);
}

export function extractStringDefinitions(content) {
  const defs = Object.create(null);
  const stringPattern = /@string\s*\{/gi;

  let match;
  while ((match = stringPattern.exec(content))) {
    const { fieldsContent, rawContent } = extractEntryContent(content, match.index);
    if (fieldsContent === null) continue;
    Object.assign(defs, parseFields(fieldsContent));
    stringPattern.lastIndex = match.index + rawContent.length;
  }

  return defs;
}

function extractEntries(content) {
  const entries = [];
  const entryPattern = /@(\w+)\s*\{\s*([^,\s]+)\s*,/g;

  let match;
  while ((match = entryPattern.exec(content))) {
    const type = match[1].toLowerCase();
    if (['preamble', 'string', 'comment'].includes(type)) continue;

    const { fieldsContent, rawContent } = extractEntryContent(content, match.index);
    if (fieldsContent !== null) {
      entryPattern.lastIndex = match.index + rawContent.length;
      entries.push({
        type,
        key: match[2],
        fields: parseFields(fieldsContent.slice(fieldsContent.indexOf(',') + 1)),
        raw: rawContent,
        index: entries.length
      });
    }
  }

  return entries;
}

// Returns the text between the entry's outermost braces, and the whole entry.
function extractEntryContent(content, startPos) {
  let depth = 0;
  let fieldsStart = -1;

  for (let pos = startPos; pos < content.length; pos++) {
    if (content[pos] === '\\') {
      pos++;
      continue;
    }
    if (content[pos] === '{') {
      if (depth === 0) fieldsStart = pos + 1;
      depth++;
    } else if (content[pos] === '}') {
      depth--;
      if (fieldsStart !== -1 && depth === 0) {
        return {
          fieldsContent: content.slice(fieldsStart, pos),
          rawContent: content.slice(startPos, pos + 1)
        };
      }
    }
  }

  return { fieldsContent: null, rawContent: null };
}

function parseFields(content) {
  const fields = Object.create(null);
  const fieldPattern = /([\w-]+)\s*=\s*/g;
  let match;
  while ((match = fieldPattern.exec(content))) {
    let pos = fieldPattern.lastIndex;
    const opener = content[pos];
    if (opener === '{' || opener === '"') {
      const start = ++pos;
      let depth = opener === '{' ? 1 : 0;
      for (; pos < content.length; pos++) {
        const char = content[pos];
        if (char === '\\') { pos++; continue; }
        if (char === '{') depth++;
        if (char === '}') {
          depth--;
          if (opener === '{' && depth === 0) break;
        }
        if (opener === '"' && char === '"' && depth === 0) break;
      }
      if (pos === content.length) break;
      fields[match[1].toLowerCase()] = content.slice(start, pos).trim();
      fieldPattern.lastIndex = pos + 1;
    } else {
      const value = /^[\w-]+/.exec(content.slice(pos));
      if (value) {
        fields[match[1].toLowerCase()] = value[0];
        fieldPattern.lastIndex = pos + value[0].length;
      }
    }
  }

  return fields;
}

const LATEX_RULES = [
  [/\$\^\{?([^$}]+)\}?\$/g, '<sup>$1</sup>'],
  [/\^\{([^}]+)\}/g, '<sup>$1</sup>'],
  [/\^([0-9a-zA-Z]+)/g, '<sup>$1</sup>'],
  [/\$_\{?([^$}]+)\}?\$/g, '<sub>$1</sub>'],
  [/_\{([^}]+)\}/g, '<sub>$1</sub>'],
  [/_([0-9a-zA-Z]+)/g, '<sub>$1</sub>'],
  [/\\href\{([^}]*)\}\{([^}]*)\}/g, '$2'],
  [/\\url\{([^}]*)\}/g, '$1'],
  [/\\&/g, '&'],
  [/\\\\/g, ''],
  [/\\'/g, "'"],
  [/\\"/g, '"'],
  [/\\`/g, '`'],
  [/\\~/g, '~'],
  [/\\textit\{([^}]*)\}/g, '<em>$1</em>'],
  [/\\textbf\{([^}]*)\}/g, '<strong>$1</strong>'],
  [/\\emph\{([^}]*)\}/g, '<em>$1</em>'],
  [/[{}]/g, ''],
  [/\$/g, ''],
  [/\\coe/g, '*'],
  [/\s+/g, ' ']
];

export function cleanLatex(text) {
  if (!text) return '';
  return LATEX_RULES.reduce((s, [pattern, replacement]) => s.replace(pattern, replacement), text).trim();
}

export function formatAuthors(authorString) {
  if (!authorString) return '';

  return authorString
    .split(/\s+and\s+/i)
    .map(author => {
      const name = cleanLatex(author);
      const [last, first] = name.split(',').map(p => p.trim());
      return first ? `${first} ${last}` : name;
    })
    .join(', ');
}

const KEYWORD_TYPES = { tool: 'tool', benchmark: 'tool', news: 'news' };

// An arXiv venue marks a preprint; otherwise an explicit BibTeX type (e.g. @techreport) wins
// over an eprint field, which only marks untyped (@misc) entries as preprints.
function classify(rawType, venue, fields) {
  if (/arxiv|preprint/i.test(venue)) return 'preprint';
  if (Object.hasOwn(BIBTEX_TYPES, rawType)) return BIBTEX_TYPES[rawType];
  if (/arxiv/i.test(fields.archiveprefix || '') || fields.eprint) return 'preprint';

  const keywords = (fields.keywords || '').toLowerCase().split(',').map(k => k.trim());
  const match = keywords.find(k => Object.hasOwn(KEYWORD_TYPES, k));
  return match ? KEYWORD_TYPES[match] : null;
}

// Returns null for entries whose type is not in TYPES.
export function normalizeEntry(entry, stringDefs = {}) {
  const fields = entry.fields || {};

  let venue = fields.booktitle || fields.journal || '';
  if (Object.hasOwn(stringDefs, venue.toLowerCase())) venue = stringDefs[venue.toLowerCase()];
  venue = venue.replace(/#\s*"-?/g, ' ').replace(/-?"/g, '').trim();

  const type = classify((entry.type || '').toLowerCase(), venue, fields);
  if (!type) return null;

  // A URL in the note takes precedence over the url field.
  const noteUrl = fields.note?.match(/https?:\/\/[^\s}]+/i)?.[0];
  const typeIndex = TYPES.findIndex(t => t.id === type);

  return {
    key: entry.key,
    type,
    typePriority: typeIndex,
    title: cleanLatex(fields.title) || 'Untitled',
    authors: formatAuthors(fields.author),
    year: parseInt(fields.year, 10) || 0,
    venue: cleanLatex(venue),
    pages: fields.pages || '',
    doi: fields.doi || null,
    eprint: fields.eprint || null,
    url: noteUrl || fields.url || null,
    slidesUrl: fields.url_slides || null,
    awards: splitList(fields.note_award, ';'),
    keywords: splitList(fields.keywords, ','),
    publisher: cleanLatex(fields.publisher) || null,
    volume: fields.volume || null,
    number: fields.number || null,
    originalIndex: entry.index ?? 0,
    raw: entry.raw || ''
  };
}

function splitList(value, separator) {
  return value ? value.split(separator).map(s => cleanLatex(s.trim())).filter(Boolean) : [];
}

// Tools carry placeholder years, and news is not a publication. Keep both
// in separate sections so they don't inflate yearly publication counts.
const SEPARATE_TYPES = new Set(['tool', 'news']);

export function groupByYear(publications) {
  const undated = publications.filter(pub => SEPARATE_TYPES.has(pub.type));
  const dated = publications.filter(pub => !SEPARATE_TYPES.has(pub.type));
  const grouped = Map.groupBy(dated, pub => pub.year || 'Unknown');

  const yearGroups = [...grouped]
    .sort(([a], [b]) => (parseInt(b, 10) || 0) - (parseInt(a, 10) || 0))
    .map(([year, pubs]) => ({
      label: String(year),
      publications: pubs.slice().sort((a, b) => a.typePriority - b.typePriority)
    }));

  return [...yearGroups, ...groupByType(undated)];
}

export function groupByType(publications) {
  const grouped = Map.groupBy(publications, pub => pub.type);

  return TYPES
    .filter(({ id }) => grouped.has(id))
    .map(({ id, plural }) => ({
      label: plural,
      publications: grouped.get(id).slice().sort((a, b) => b.year - a.year)
    }));
}

export function groupByDefault(publications) {
  const news = publications.filter(pub => pub.type === 'news');
  return [{
    label: 'All Publications',
    publications: publications.filter(pub => pub.type !== 'news').sort((a, b) => a.originalIndex - b.originalIndex)
  }, ...groupByType(news)];
}
