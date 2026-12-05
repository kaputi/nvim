import { assertEquals, assertThrows } from 'jsr:@std/assert@1';
import { buildEntries, extractDocs, htmlToMarkdown } from './strudel-docs.ts';

// Bundles are written the way they sit on disk: the docs array is a
// template literal, so JSON's `\"` appears as `\\"` and backticks as `\``.

Deno.test('extractDocs undoes the template-literal escaping', () => {
  const bundle = 'x=JSON.parse(`[{"longname":"s",' +
    '"examples":["s(\\\\"bd\\\\")"],"description":"a \\` b"}]`);y=1';
  assertEquals(extractDocs(bundle), [
    { longname: 's', examples: ['s("bd")'], description: 'a ` b' },
  ]);
});

Deno.test('extractDocs skips JSON.parse calls that are not the docs', () => {
  const bundle = 'a=JSON.parse(`{"x":1}`);' +
    'b=JSON.parse(`[{"longname":"lpf"}]`)';
  assertEquals(extractDocs(bundle), [{ longname: 'lpf' }]);
});

Deno.test('extractDocs fails loudly when the bundle has no docs', () => {
  assertThrows(() => extractDocs('const a = 1'), Error, 'docs');
});

Deno.test('htmlToMarkdown converts what Strudel descriptions use', () => {
  const cases: [string, string][] = [
    ['<p>One.</p>\n<p>Two.</p>', 'One.\n\nTwo.'],
    [
      '<p>The <strong>l</strong>ow <em>pass</em> <code>lpf</code></p>',
      'The **l**ow *pass* `lpf`',
    ],
    [
      '<p>See <a href="https://kabel.salat.dev/">Kabelsalat</a></p>',
      'See [Kabelsalat](https://kabel.salat.dev/)',
    ],
    ['<p>a &lt;3 &amp; &quot;q&quot; &gt; &amp;lt;</p>', 'a <3 & "q" > &lt;'],
    [
      '<p>Consists of</p>\n<ul>\n<li>a letter</li>\n<li>an octave</li>\n</ul>',
      'Consists of\n\n- a letter\n- an octave',
    ],
    [
      '<pre class="prettyprint source"><code>$: sound(&quot;bd&quot;)\n' +
      'all(fast(&quot;&lt;2 3>&quot;))\n</code></pre>',
      '```javascript\n$: sound("bd")\nall(fast("<2 3>"))\n```',
    ],
    [
      '<blockquote>\n<p>Note: one</p>\n<p>two</p>\n</blockquote>',
      '> Note: one\n>\n> two',
    ],
  ];
  for (const [html, want] of cases) {
    assertEquals(htmlToMarkdown(html), want, html);
  }
});

const labels = (docs: Parameters<typeof buildEntries>[0]) =>
  buildEntries(docs).map((e) => e.labels);

Deno.test('buildEntries drops what strudel.cc hides from autocomplete', () => {
  assertEquals(
    labels([
      { name: '_private' },
      { name: 'pkg', kind: 'package' },
      { name: 'sd', tags: [{ originalTitle: 'superdirtOnly' }] },
      { name: 'hid', tags: [{ originalTitle: 'noAutocomplete' }] },
      { description: '<p>no name</p>' },
      { name: 'keep' },
    ]),
    [['keep']],
  );
});

Deno.test('buildEntries names an entry by longname when name is missing', () => {
  assertEquals(labels([{ longname: 'stack' }]), [['stack']]);
});

Deno.test('buildEntries keeps the documented copy of a duplicate name', () => {
  const entries = buildEntries([
    { name: 'note', longname: 'DoughVoice#note' },
    { name: 'note', description: '<p>Plays a note.</p>' },
  ]);
  assertEquals(entries.length, 1);
  assertEquals(entries[0].doc, 'Plays a note.');
});

Deno.test('buildEntries leaves a synonym to its own entry when it has one', () => {
  assertEquals(
    labels([
      { name: 'lpf', synonyms: ['cutoff', 'lp'] },
      { name: 'cutoff' },
    ]),
    [['cutoff'], ['lpf', 'lp']],
  );
});

Deno.test('buildEntries sorts by name so regenerated files diff cleanly', () => {
  assertEquals(labels([{ name: 'stack' }, { name: 'note' }]), [
    ['note'],
    ['stack'],
  ]);
});

Deno.test('buildEntries writes call signatures from top-level params', () => {
  const sigs = buildEntries([
    { name: 'sine' },
    {
      name: 'lpf',
      params: [{ name: 'frequency', type: { names: ['number', 'Pattern'] } }],
    },
    {
      name: 'lfo',
      params: [
        { name: 'config', type: { names: ['object'] } },
        { name: 'config.rate', optional: true, type: { names: ['number'] } },
        { name: 'fade', optional: true, type: { names: ['number'] } },
        { name: 'items', variable: true, type: { names: ['any'] } },
        { name: 'raw' },
      ],
    },
  ]).map((e) => e.signature);
  assertEquals(sigs, [
    'lfo(config: object, fade?: number, ...items: any, raw)',
    'lpf(frequency: number | Pattern)',
    'sine',
  ]);
});

Deno.test('buildEntries writes the docs popup as markdown', () => {
  const [entry] = buildEntries([{
    name: 'lpf',
    synonyms: ['ctf', 'lp'],
    description: '<p>Applies the <strong>cutoff</strong>.</p>',
    params: [
      {
        name: 'frequency',
        type: { names: ['number', 'Pattern'] },
        description: '<p>audible between\n0 and 20000</p>',
      },
      {
        name: 'ctx',
        optional: true,
        defaultvalue: false,
        type: { names: ['Boolean'] },
      },
    ],
    examples: ['s("bd").lpf(500)', 'note("c").lpf(2000)'],
  }]);
  assertEquals(
    entry.doc,
    [
      'Synonyms: `ctf`, `lp`',
      '',
      'Applies the **cutoff**.',
      '',
      '**Parameters**',
      '- `frequency` (number | Pattern): audible between 0 and 20000',
      '- `ctx` (Boolean, optional, default `false`)',
      '',
      '**Examples**',
      '```javascript',
      's("bd").lpf(500)',
      '```',
      '```javascript',
      'note("c").lpf(2000)',
      '```',
    ].join('\n'),
  );
});

Deno.test('buildEntries leaves the doc empty when there is nothing to say', () => {
  assertEquals(buildEntries([{ name: 'sine' }])[0].doc, '');
});
