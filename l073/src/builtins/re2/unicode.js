/*
 * Unicode data notice for categories.js, scripts.js, and folds.js (Unicode-3.0).
 * Copyright © 1991-2025 Unicode, Inc.
 *
 * NOTICE TO USER: Carefully read the following legal agreement. BY DOWNLOADING,
 * INSTALLING, COPYING OR OTHERWISE USING DATA FILES, AND/OR SOFTWARE, YOU
 * UNEQUIVOCALLY ACCEPT, AND AGREE TO BE BOUND BY, ALL OF THE TERMS AND
 * CONDITIONS OF THIS AGREEMENT. IF YOU DO NOT AGREE, DO NOT DOWNLOAD, INSTALL,
 * COPY, DISTRIBUTE OR USE THE DATA FILES OR SOFTWARE.
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of data files and any associated documentation (the "Data Files") or software
 * and any associated documentation (the "Software") to deal in the Data Files
 * or Software without restriction, including without limitation the rights to
 * use, copy, modify, merge, publish, distribute, and/or sell copies of the Data
 * Files or Software, and to permit persons to whom the Data Files or Software
 * are furnished to do so, provided that either (a) this copyright and permission
 * notice appear with all copies of the Data Files or Software, or (b) this
 * copyright and permission notice appear in associated Documentation.
 *
 * THE DATA FILES AND SOFTWARE ARE PROVIDED "AS IS", WITHOUT WARRANTY OF ANY
 * KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
 * MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT OF
 * THIRD PARTY RIGHTS. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR HOLDERS INCLUDED
 * IN THIS NOTICE BE LIABLE FOR ANY CLAIM, OR ANY SPECIAL INDIRECT OR CONSEQUENTIAL
 * DAMAGES, OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS,
 * WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING
 * OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THE DATA FILES OR SOFTWARE.
 *
 * Except as contained in this notice, the name of a copyright holder shall not
 * be used in advertising or otherwise to promote the sale, use or other dealings
 * in these Data Files or Software without prior written authorization of the
 * copyright holder.
 */
import { categories } from './categories.js';
import { folds } from './folds.js';
import { scripts } from './scripts.js';

function ranges(encoded) {
  return encoded.split(' ').map(entry => {
    const [bounds, stride = '1'] = entry.split('/');
    const [first, last = first] = bounds.split('-');
    return [first, last, stride].map(n => Number.parseInt(n, 16));
  });
}

function membership(encoded) {
  const table = ranges(encoded);
  return rune => {
    let lo = 0;
    let hi = table.length;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      const [first, last, stride] = table[mid];
      if (rune < first) hi = mid;
      else if (rune > last) lo = mid + 1;
      else return (rune - first) % stride === 0;
    }
    return false;
  };
}

// A simple fold class contains the canonical rune and every rune mapping to it.
const orbits = new Map();
for (const [delta, encoded] of Object.entries(folds)) {
  for (const [first, last, step] of ranges(encoded)) {
    for (let rune = first; rune <= last; rune += step) {
      const target = rune + Number(delta);
      const orbit = orbits.get(target) ?? [target];
      orbit.push(rune);
      orbits.set(target, orbit);
      orbits.set(rune, orbit);
    }
  }
}

export function folded(test, insensitive) {
  if (!insensitive) return test;
  return rune => test(rune) || (orbits.get(rune)?.some(test) ?? false);
}

const canonical = name => name.toLowerCase().replace(/[-_ ]/g, '');
const classes = new Map(Object.entries({ ...categories, ...scripts }).map(
  ([name, encoded]) => [canonical(name), membership(encoded)],
));
const aliases = [
  'C Other', 'Cc Control cntrl', 'Cf Format', 'Cn Unassigned', 'Co Private_Use', 'Cs Surrogate',
  'L Letter', 'LC Cased_Letter', 'Ll Lowercase_Letter', 'Lm Modifier_Letter', 'Lo Other_Letter',
  'Lt Titlecase_Letter', 'Lu Uppercase_Letter', 'M Mark Combining_Mark', 'Mc Spacing_Mark',
  'Me Enclosing_Mark', 'Mn Nonspacing_Mark', 'N Number', 'Nd Decimal_Number digit', 'Nl Letter_Number',
  'No Other_Number', 'P Punctuation punct', 'Pc Connector_Punctuation', 'Pd Dash_Punctuation',
  'Pe Close_Punctuation', 'Pf Final_Punctuation', 'Pi Initial_Punctuation', 'Po Other_Punctuation',
  'Ps Open_Punctuation', 'S Symbol', 'Sc Currency_Symbol', 'Sk Modifier_Symbol', 'Sm Math_Symbol',
  'So Other_Symbol', 'Z Separator', 'Zl Line_Separator', 'Zp Paragraph_Separator', 'Zs Space_Separator',
];

function categoryUnion(names) {
  const tests = names.map(name => classes.get(canonical(name)));
  return rune => tests.some(test => test(rune));
}

for (const major of 'CLMNPSZ') {
  classes.set(canonical(major), categoryUnion(Object.keys(categories).filter(name => name.startsWith(major))));
}
classes.set('lc', categoryUnion(['Ll', 'Lt', 'Lu']));
classes.set('any', () => true);
classes.set('ascii', rune => rune < 128);
classes.set('assigned', rune => !classes.get('cn')(rune));
for (const entry of aliases) {
  const [name, ...names] = entry.split(' ');
  for (const alias of names) classes.set(canonical(alias), classes.get(canonical(name)));
}

export const unicodeClass = name => /^[A-Za-z _-]+$/.test(name) ? classes.get(canonical(name)) : undefined;
