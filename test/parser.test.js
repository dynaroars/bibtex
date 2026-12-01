import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseBibTeX,
  cleanLatex,
  formatAuthors,
  groupByYear,
  groupByType,
  groupByDefault,
  extractStringDefinitions
} from '../src/parser.js';

test('cleanLatex strips and converts LaTeX markup', () => {
  assert.equal(cleanLatex('\\textbf{Hello} \\textit{World}'), '<strong>Hello</strong> <em>World</em>');
  assert.equal(cleanLatex('A \\& B'), 'A & B');
  assert.equal(cleanLatex('Author$^1$ and Author$^2$'), 'Author<sup>1</sup> and Author<sup>2</sup>');
  assert.equal(cleanLatex('x_1 and y_{sub}'), 'x<sub>1</sub> and y<sub>sub</sub>');
  assert.equal(cleanLatex('\\href{https://example.com}{Link text}'), 'Link text');
  assert.equal(cleanLatex('{Enclosed in braces}'), 'Enclosed in braces');
});

test('formatAuthors normalizes author strings', () => {
  assert.equal(formatAuthors('Nguyen, ThanhVu and Dwyer, Matthew'), 'ThanhVu Nguyen, Matthew Dwyer');
  assert.equal(formatAuthors('John Doe and Jane Smith'), 'John Doe, Jane Smith');
  assert.equal(formatAuthors('Doe$^1$, John and Smith$^2$, Jane'), 'John Doe<sup>1</sup>, Jane Smith<sup>2</sup>');
  assert.equal(formatAuthors(''), '');
});

test('extractStringDefinitions parses macros correctly', () => {
  const bib = `
    @string{icse = {International Conference on Software Engineering (ICSE)}}
    @string{pldi = {Programming Language Design and Implementation (PLDI)}}
  `;
  const defs = extractStringDefinitions(bib);
  assert.equal(defs.icse, 'International Conference on Software Engineering (ICSE)');
  assert.equal(defs.pldi, 'Programming Language Design and Implementation (PLDI)');
});

test('parseBibTeX parses basic entries and expands strings', () => {
  const bib = `
    @string{icse = {International Conference on Software Engineering (ICSE)}}

    @inproceedings{smith2024test,
      title = {Automated Testing with AI},
      author = {Smith, Jane and Doe, John},
      booktitle = icse,
      year = {2024},
      pages = {100--112},
      doi = {10.1145/1234567.890}
    }
  `;

  const pubs = parseBibTeX(bib);
  assert.equal(pubs.length, 1);

  const p = pubs[0];
  assert.equal(p.key, 'smith2024test');
  assert.equal(p.type, 'conference');
  assert.equal(p.title, 'Automated Testing with AI');
  assert.equal(p.authors, 'Jane Smith, John Doe');
  assert.equal(p.year, 2024);
  assert.equal(p.venue, 'International Conference on Software Engineering (ICSE)');
  assert.equal(p.doi, '10.1145/1234567.890');
});

test('parseBibTeX resolves cross-references', () => {
  const bib = `
    @inproceedings{entryChild,
      author = {Ishimwe, Didier and Nguyen, ThanhVu},
      crossref = {entryParent},
      note = {\\href{https://roars.dev/pubs/test.pdf}{PDF}}
    }

    @inproceedings{entryParent,
      title = {LLM-Guided Fuzzing},
      author = {Ishimwe, Didier and Nguyen, ThanhVu},
      booktitle = {SBST},
      year = {2025}
    }
  `;

  const pubs = parseBibTeX(bib);
  assert.equal(pubs.length, 1);
  assert.equal(pubs[0].key, 'entryChild');
  assert.equal(pubs[0].title, 'LLM-Guided Fuzzing');
  assert.equal(pubs[0].year, 2025);
  assert.equal(pubs[0].venue, 'SBST');
  assert.equal(pubs[0].url, 'https://roars.dev/pubs/test.pdf');
});

test('parseBibTeX handles preprints and arXiv identifiers', () => {
  const bib = `
    @misc{paper2023arxiv,
      title = {A Novel Method},
      author = {Doe, John},
      year = {2023},
      eprint = {2306.15584},
      archivePrefix = {arXiv}
    }
  `;

  const pubs = parseBibTeX(bib);
  assert.equal(pubs.length, 1);
  assert.equal(pubs[0].type, 'preprint');
  assert.equal(pubs[0].eprint, '2306.15584');
});

test('parseBibTeX keeps an explicit type over an arXiv eprint', () => {
  const pubs = parseBibTeX(`
    @techreport{report2026,
      title = {Competition Summary},
      author = {Doe, John},
      year = {2026},
      eprint = {2611.24114},
      archivePrefix = {arXiv}
    }
  `);
  assert.equal(pubs[0].type, 'techreport');
  assert.equal(pubs[0].eprint, '2611.24114');
});

test('parseBibTeX handles full realistic multi-entry corpus', () => {
  const bib = `
    @string{tse = {IEEE Transactions on Software Engineering}}
    @string{icse = {International Conference on Software Engineering}}

    @article{journalPaper,
      title = {Invariant Generation with Symbolic Execution},
      author = {Nguyen, ThanhVu and Kapur, Deepak},
      journal = tse,
      year = {2022},
      volume = {48},
      number = {5},
      pages = {1234--1248},
      keywords = {invariants, formal-methods}
    }

    @book{textbook,
      title = {Principles of Program Analysis},
      author = {Nielson, Flemming and Nielson, Hanne R.},
      year = {2019},
      publisher = {Springer}
    }

    @phdthesis{phdDoc,
      title = {Automatic Program Invariant Discovery},
      author = {Nguyen, ThanhVu},
      year = {2014},
      school = {University of New Mexico}
    }
  `;

  const pubs = parseBibTeX(bib);
  assert.equal(pubs.length, 3);
  assert.equal(pubs[0].type, 'journal');
  assert.equal(pubs[1].type, 'book');
  assert.equal(pubs[2].type, 'thesis');
  assert.deepEqual(pubs[0].keywords, ['invariants', 'formal-methods']);
});

test('groupByYear, groupByType, and groupByDefault group correctly', () => {
  const pubs = [
    { key: 'p1', title: 'Paper 1', year: 2024, type: 'conference', typePriority: 1, originalIndex: 0 },
    { key: 'p2', title: 'Paper 2', year: 2024, type: 'journal', typePriority: 2, originalIndex: 1 },
    { key: 'p3', title: 'Paper 3', year: 2023, type: 'conference', typePriority: 1, originalIndex: 2 }
  ];

  const yearGroups = groupByYear(pubs);
  assert.equal(yearGroups.length, 2);
  assert.equal(yearGroups[0].label, '2024');
  assert.equal(yearGroups[0].publications.length, 2);

  const withTool = groupByYear([...pubs, { key: 't1', title: 'Tool', year: 2024, type: 'tool', typePriority: 7, originalIndex: 3 }]);
  assert.deepEqual(withTool.map(g => g.label), ['2024', '2023', 'Tools, Projects & Benchmarks']);
  assert.equal(withTool[0].publications.length, 2);

  const typeGroups = groupByType(pubs);
  assert.equal(typeGroups.length, 2);
  assert.equal(typeGroups[0].label, 'Conference Papers');
  assert.equal(typeGroups[0].publications.length, 2);

  const defaultGroups = groupByDefault(pubs);
  assert.equal(defaultGroups.length, 1);
  assert.equal(defaultGroups[0].publications.length, 3);
});

test('handles empty and invalid input gracefully', () => {
  assert.deepEqual(parseBibTeX(''), []);
  assert.deepEqual(parseBibTeX(null), []);
  assert.deepEqual(parseBibTeX(undefined), []);
  assert.deepEqual(parseBibTeX('not a bibtex string'), []);
});

test('entries of unknown type (e.g. @misc) are dropped', () => {
  const pubs = parseBibTeX('@misc{m, title={X}, year={2024}} @article{a, title={Y}, year={2024}}');
  assert.deepEqual(pubs.map(p => p.key), ['a']);
});

test('@misc entries are shown as tool or news by keyword (benchmarks are tools)', () => {
  const pubs = parseBibTeX(`
    @misc{t, title={T}, keywords={tool, webapp}}
    @miscs{b, title={B}, keywords = {benchmark}}
    @misc{n, title={N}, year={2024}, keywords={News}}
  `);
  assert.deepEqual(pubs.map(p => p.type), ['tool', 'tool', 'news']);
});

test('incollection and inbook entries are book chapters', () => {
  const pubs = parseBibTeX(`
    @incollection{a, title={A}, year={2024}}
    @inbook{b, title={B}, year={2024}}
  `);
  assert.deepEqual(pubs.map(p => p.type), ['chapter', 'chapter']);
});

test('groupByType orders conference, journal, then book', () => {
  const mk = (type) => ({ type, year: 2024, typePriority: 0, originalIndex: 0 });
  const labels = groupByType([mk('book'), mk('journal'), mk('conference')]).map(g => g.label);
  assert.deepEqual(labels, ['Conference Papers', 'Journal Articles', 'Books']);
});

test('news stays in its own section outside yearly and default publication counts', () => {
  const paper = { type: 'conference', year: 2025, typePriority: 0, originalIndex: 0 };
  const news = { type: 'news', year: 2025, typePriority: 8, originalIndex: 1 };
  for (const group of [groupByYear, groupByDefault]) {
    const groups = group([paper, news]);
    assert.deepEqual(groups[0].publications, [paper]);
    assert.equal(groups[1].label, 'News');
    assert.deepEqual(groups[1].publications, [news]);
  }
  assert.deepEqual(groupByYear([news]).map(g => g.label), ['News']);
});

test('preserves identifiers and URLs while cleaning display text once', () => {
  const [pub] = parseBibTeX(String.raw`@article{a,
    title={A {Nested {Deep {Title}}}},
    author={Doe, Jane},
    url={https://example.org/my_paper.pdf},
    doi={10.1000/my_paper},
    url_slides={https://example.org/my_slides.pdf},
    keywords={my_tag}
  }`);
  assert.equal(pub.title, 'A Nested Deep Title');
  assert.equal(pub.url, 'https://example.org/my_paper.pdf');
  assert.equal(pub.doi, '10.1000/my_paper');
  assert.equal(pub.slidesUrl, 'https://example.org/my_slides.pdf');
});

test('field values can contain assignments, nested entries, and escaped braces', () => {
  const pubs = parseBibTeX(String.raw`@article{a,
    title={Example @article{fake, title={inner}} and year={1999}},
    note={An escaped \{ brace},
    year={2024}
  }`);
  assert.equal(pubs.length, 1);
  assert.equal(pubs[0].year, 2024);
  assert.match(pubs[0].title, /Example @article/);
});

test('string definitions support quoted and deeply nested values', () => {
  const pubs = parseBibTeX(`@string{venue = "Example Conference"}
    @string{journal = {A {Nested {Journal}}}}
    @article{a, journal=venue}
    @article{b, journal=journal}`);
  assert.deepEqual(pubs.map(p => p.venue), ['Example Conference', 'A Nested Journal']);
});

test('inherited property names are not publication types or macros', () => {
  assert.deepEqual(parseBibTeX('@constructor{a,title={X}} @misc{b,keywords={constructor}}'), []);
  const [pub] = parseBibTeX('@article{a,journal={constructor}}');
  assert.equal(pub.venue, 'constructor');
});
