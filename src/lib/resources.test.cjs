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
  assert.equal(lib.readerFile(papers, '2025-questions', false)?.path, 'published/ib-v1/2025-questions.pdf');
  assert.equal(lib.readerFile(papers, '2024-questions', false), null);
  for (const key of ['../two', 'one/file', 'https://example.org', 'index.json', '2025-questions/../secret']) {
    assert.equal(lib.readerFile([...papers,{key}], key, false), null);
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
test('the library opens every file in place, without Drive, tabs or index round-trips', () => {
  const ui = fs.readFileSync(path.join(__dirname,'../app/resources/library-browser.tsx'),'utf8');
  assert.equal(/drive\.google|target="_blank"|fetch\("\/api\/resources"/.test(ui), false);
  assert.match(ui, /<ResourceReader/);
});
test('the reader only serves catalogued files and preserves the editable original', () => {
  const doc = {key:'econ-abcdef123456', format:'DOCX'};
  const book = {key:'econ-abcdef123457', format:'XLSX'};
  const items = [doc,book];
  assert.deepEqual(lib.readerFile?.(items,doc.key,false), {bucket:lib.bucket,path:'published/ib-v1/econ-abcdef123456.pdf'});
  assert.equal(lib.readerFile(items,book.key,false).path,'published/ib-v1/econ-abcdef123457.json');
  assert.equal(lib.readerFile(items,doc.key,true).path,'published/ib-v1/econ-abcdef123456.docx');
  for (const key of ['../index','unknown','econ-abcdef123458','econ-abcdef123456.zip']) assert.equal(lib.readerFile(items,key,false),null);
});
test('every published file has a local preview, scoped download and no Drive identifier', () => {
  const library = require('./teaching-library.json');
  const items = [...library.economics, ...library.maths, ...library.aa, ...(library.trig ?? [])];
  const covers = fs.readdirSync(path.join(__dirname,'../../public/reader-covers')).filter(f=>f.endsWith('.webp')).sort();
  assert.equal(items.length, new Set(items.map(i => i.key)).size);
  assert.equal(library.maths.length, 23);
  assert.equal(library.economics.length, 57);
  assert.equal(library.aa?.length, 164);
  assert.deepEqual(covers, items.filter(i=>i.format !== 'XLSX').map(i=>`${i.key}.webp`).sort());
  for (const item of items) {
    assert.ok(!item.id && item.pages > 0 && item.bytes > 0 && item.title && item.label);
    assert.ok(lib.readerFile(items, item.key, false));
    const file = lib.readerFile(items, item.key, true);
    assert.ok(file.path.endsWith(`.${item.format.toLowerCase()}`));
  }
});
test('the reader keeps separate page positions when switching between papers and solutions', () => {
  const reader = fs.readFileSync(path.join(__dirname,'../app/resources/resource-reader.tsx'),'utf8');
  assert.deepEqual(lib.openReaderKeys?.(['questions'], 'solutions'), ['questions','solutions']);
  assert.deepEqual(lib.openReaderKeys(['questions','solutions'], 'questions'), ['solutions','questions']);
  assert.deepEqual(lib.openReaderKeys(['a','b'], 'c'), ['b','c']);
  assert.match(reader, /hidden=\{!active\}/);
});
test('public footers link to the same resource library', () => {
  for (const file of ['app/(public)/page.tsx', 'components/legal/legal-page.tsx']) {
    const footer = fs.readFileSync(path.join(__dirname, '..', file),'utf8').split('<footer').pop();
    assert.equal(footer.match(/href="\/resources"/g)?.length, 1);
  }
});
test('continuous page tracking follows scroll and only renders visible sheets plus neighbors', () => {
  // Mixed portrait and landscape page offsets, with a narrow inter-page gap.
  const offsets = [0, 1012, 1524, 2536, 3048, 4060];
  const windowAt = (top,height) => lib.readerWindow?.(offsets, top, height);
  assert.deepEqual(windowAt(0,600), {page:1,first:1,last:2});
  assert.deepEqual(windowAt(950,600), {page:2,first:1,last:4});
  assert.deepEqual(windowAt(1524,600), {page:3,first:2,last:4});
  assert.deepEqual(windowAt(4060,600), {page:6,first:5,last:6});
  assert.deepEqual(lib.readerWindow([0],0,600), {page:1,first:1,last:1});
  const deck = Array.from({length:306},(_,i)=>i*200);
  assert.deepEqual(lib.readerWindow(deck, 10000, 800), {page:51,first:50,last:55});
  assert.deepEqual(lib.readerWindow(deck, 0, 800), {page:1,first:1,last:5});
});
test('the PDF scroll surface reserves every page and locks the background, including the root scroller', () => {
  const source = fs.readFileSync(path.join(__dirname,'../app/resources/resource-reader.tsx'),'utf8');
  assert.match(source, /readerWindow\(/);
  assert.match(source, /document\.documentElement/);
  assert.doesNotMatch(source, /viewport\.current\?\.scrollTo\(0, 0\)/);
  const ratios = require('./page-ratios.json');
  const catalog = require('./teaching-library.json');
  const docs = [...catalog.economics, ...catalog.maths, ...catalog.aa, ...(catalog.trig ?? [])].filter(row=>row.format !== 'XLSX');
  assert.deepEqual(Object.keys(ratios).sort(),docs.map(row=>row.key).sort());
  for (const doc of docs) {
    assert.equal(ratios[doc.key].reduce((total,[count])=>total+count,0),doc.pages);
    assert.ok(ratios[doc.key].every(([count,ratio])=>Number.isInteger(count) && count>0 && ratio>0));
  }
});
test('Year 13 Maths: source unit order, paired revision papers and scoped search', () => {
  const {aa} = require('./teaching-library.json');
  assert.equal(aa?.length,164);
  assert.deepEqual(lib.mathOrder, ['all','14','15','16','17','18','19','20','21','22','23','24','25','revision','guide']);
  const bySection = lib.mathOrder.slice(1).map(section=>lib.selectLessons(aa, section, '',lib.mathSections));
  assert.deepEqual(bySection.map(rows=>rows.length), [11,5,15,16,15,11,9,14,8,6,9,11,33,1]);
  assert.deepEqual(new Set(bySection.flat().map(i=>i.key)),new Set(aa.map(i=>i.key)));
  assert.equal(lib.selectLessons(aa,'all','kinematics',lib.mathSections).length,11);
  for (const set of ['02','03','04','05','06','08','09','10']) {
    for (const paper of [1,2]) {
      const rows=aa.filter(r=>r.title.startsWith(`Set ${set} · Paper ${paper} ·`));
      assert.deepEqual(rows.map(r=>r.label),['Questions','Mark scheme']);
    }
  }
  for (const q of aa.filter(r=>r.label==='Questions')) {
    assert.ok(aa.some(r=>r.title===q.title && r.section===q.section && /answer|mark scheme/i.test(r.label)),q.title);
  }
  assert.equal(lib.readerFile(aa,'aa-aaaaaaaaaaaa',false),null);
});
test('Maths AA SL classroom links keep their unit separate from the older paper and Economics URLs', () => {
  assert.deepEqual(lib.libraryScope?.(new URLSearchParams('subject=aa&unit=25')), {subject:'aa',section:'25'});
  assert.deepEqual(lib.libraryScope(new URLSearchParams('subject=maths&unit=25')), {subject:'maths',section:'all'});
  assert.deepEqual(lib.libraryScope(new URLSearchParams('unit=revision')), {subject:'economics',section:'revision'});
  assert.deepEqual(lib.libraryScope(new URLSearchParams('subject=aa&unit=revision')), {subject:'aa',section:'revision'});
  assert.deepEqual(lib.libraryScope(new URLSearchParams('subject=aa&unit=1')), {subject:'aa',section:'all'});
});
test('Trig has 16 independent PDFs covering the entire collection after its general title page', () => {
  const {trig} = require('./teaching-library.json');
  assert.equal(trig?.length, 16);
  const questions = require('./trig-jumps.json');
  let next = 2;
  for (const [i,entry] of trig.entries()) {
    assert.equal(entry.number,i+1);
    assert.equal(entry.firstPage,next);
    next+=entry.pages;
    const refs=questions[entry.key];
    assert.equal(refs.length,entry.questions);
    assert.equal(refs.filter(q=>q.level.includes('SL')).length,entry.sl);
    assert.equal(refs.filter(q=>q.level.includes('HL')).length,entry.hl);
    for (const [j,q] of refs.entries()) {
      assert.equal(q.id,`${i+1}.${j+1}`);
      assert.ok(q.index>=1 && q.index<q.page && q.page<q.solution && q.solution<(refs[j+1]?.page ?? entry.pages+1));
      assert.ok(q.top>0 && q.height>0 && q.top+q.height<=100);
    }
  }
  assert.equal(next,1024);
  assert.equal(Object.values(questions).flat().length,480);
  assert.equal(lib.readerFile(trig,'trig-abcdef123456',false),null);
});
test('Trig opens independently of AA SL; search supports topic keywords and level counts',()=>{
  assert.deepEqual(lib.libraryScope(new URLSearchParams('subject=trig&unit=25')), {subject:'trig',section:'all'});
  const {trig} = require('./teaching-library.json');
  assert.deepEqual(lib.findTrig(trig,'','sl').map(i=>i.number),[1,2,3,4,5,6,7,8,9,11,13,16]);
  assert.equal(lib.findTrig(trig,'','hl').length,16);
  assert.deepEqual(lib.findTrig(trig,'de moivre','all').map(i=>i.number),[12]);
  assert.deepEqual(lib.findTrig(trig,'hopital','all').map(i=>i.number),[14]);
  assert.equal(lib.findTrig(trig,'nonsense','all').length,0);
});
test('Trig is reachable under Maths and links to an individual question and its solution',()=>{
  const browser = fs.readFileSync(path.join(__dirname,'../app/resources/library-browser.tsx'),'utf8');
  const reader = fs.readFileSync(path.join(__dirname,'../app/resources/resource-reader.tsx'),'utf8');
  assert.ok(browser.includes('switchTo("trig")'));
  assert.match(reader,/aria-label="Jump to question"/);
  assert.match(reader,/go\(question\.page\)/);
  assert.match(reader,/current\.solution/);
});
test('long chapter names cannot expand the mobile reader header', () => {
  const css = fs.readFileSync(path.join(__dirname,'../app/resources/reader.module.css'),'utf8');
  assert.match(css,/\.title \{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
});
test('compact reader keeps zoom controls together on narrow phones', () => {
  const css = fs.readFileSync(path.join(__dirname,'../app/resources/reader.module.css'),'utf8');
  assert.ok(css.includes('.reader .tools button { padding:0;'));
});
