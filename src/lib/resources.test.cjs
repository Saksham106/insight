/* eslint-disable @typescript-eslint/no-require-imports */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const file = path.join(__dirname, 'resources.ts');
const lib = {};
if (fs.existsSync(file)) {
  const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  new Function('exports', js)(lib);
}
const teacher = {id: 'one', is_active: true, role: 'teacher'};
test('only active staff can resolve their own library, never another profile’s path', () => {
  assert.equal(lib.libraryPath?.(teacher), 'one/index.json');
  assert.equal(lib.libraryPath({...teacher, role:'admin', id:'two'}), 'two/index.json');
  for (const profile of [null, {...teacher, is_active:false}, {...teacher, role:'student'}, {...teacher, role:'parent'}, {...teacher, id:'../one'}]) {
    assert.equal(lib.libraryPath(profile), null);
  }
});
test('anonymous requests resolve only listed papers in the fixed public edition', () => {
  const papers = [{key:'2025-questions'}];
  assert.equal(lib.paperPath(papers, '2025-questions'), 'published/ib-v1/2025-questions.pdf');
  assert.equal(lib.paperPath(papers, '2024-questions'), null);
  for (const key of ['../two', 'one/file', 'https://example.org', 'index.json', '2025-questions/../secret']) {
    assert.equal(lib.paperPath([...papers,{key}], key), null);
  }
});
test('the resource page, browser and API work without a session or account lookup', () => {
  for (const file of ['resources/page.tsx','resources/library-browser.tsx','api/resources/route.ts']) {
    const source = fs.readFileSync(path.join(__dirname,'../app',file),'utf8');
    assert.doesNotMatch(source, /getUserProfile|libraryPath|\/login|profile\.role|assigned to this account/);
  }
});
test('filter across the subject, retain pairs and cross-listed unit tests without duplicates', () => {
  const lessons = [
    {section:'2',title:'Monopoly',label:'Teacher'}, {section:'2',title:'Monopoly',label:'Answers'},
    {section:'exams',title:'Unit 2 assessment',label:'Test',also:'2'}, {section:'3',title:'GDP',label:'Teacher'}
  ];
  assert.equal(lib.selectLessons?.(lessons, '2', '').length, 3);
  assert.equal(lib.selectLessons(lessons, 'all', '  MONOPOLY ').length, 2);
  assert.equal(lib.selectLessons(lessons, 'all', '').length, 4);
  assert.equal(lib.selectLessons(lessons, 'exams', 'test').length, 1);
  assert.equal(lib.selectLessons(lessons, '3', 'monopoly').length, 0);
});
test('login return is a fixed local destination and never an external URL', () => {
  assert.equal(lib.afterLogin?.('/teacher', '?next=/resources'), '/resources');
  for (const query of ['', '?next=//outside.org', '?next=/resources/../admin', '?next=https://outside.org']) {
    assert.equal(lib.afterLogin('/admin', query), '/admin');
  }
});
test('library bypasses offline cache, both overviews offer the guarded link', () => {
  const source = name => fs.readFileSync(path.join(__dirname, '../..', name), 'utf8');
  assert.ok(source('public/sw.js').split('if (request.mode === "navigate")')[0].includes('"/resources"'));
  for (const role of ['admin','teacher']) assert.match(source(`src/app/(dashboard)/${role}/page.tsx`), /<ResourceLink/);
  assert.match(source('src/app/(public)/login/page.tsx'), /router.replace\(afterLogin/);
});
