import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

const {chromium}=createRequire(import.meta.url)('playwright');
const base=process.argv[2] || 'http://localhost:4173/dist/';
const dir=process.argv[3] || join(tmpdir(),'chemqb-check');
await mkdir(dir,{recursive:true});
const browser=await chromium.launch();
const errors=[];
const form='[data-form="quiz"]';
async function run(width) {
  const mobile=width<760;
  const page=await browser.newPage({viewport:{width,height:mobile?812:900},reducedMotion:mobile?'reduce':'no-preference'});
  page.setDefaultTimeout(12000);
  page.on('pageerror',err=>{errors.push(err.message);console.error('Page error',err.message);});
  page.on('console',msg=>{if(msg.type()==='error')console.error(msg.text());});
  const el=selector=>page.locator(selector).first();
  const click=async selector=>el(selector).click();
  const action=name=>click(`[data-action="${name}"]`);
  const capture=async name=>{
    await page.evaluate(()=>document.fonts.ready);
    await page.screenshot({path:join(dir,`${name}-${width}.png`),animations:'disabled'});
    const scroll=await page.evaluate(()=>Math.max(document.documentElement.scrollWidth,document.body.scrollWidth));
    assert.ok(scroll<=width+1,`${name} at ${width} is ${scroll}px wide`);
    console.log(width,name);
  };
  const goto=async (hash,selector)=>{await page.goto(base+'#'+hash);await el(selector).waitFor();};
  const requests=[];
  await page.route('https://api.deepseek.com/**', route=>{
    requests.push(route.request().postDataJSON());
    return route.fulfill({json:{choices:[{message:{content:'Mock tutoring reply'}}]}});
  });
  try {
    await goto('home','.home-search');
    await capture('home');
    if(width===320 || width===768) {
      await goto('library','.question-card');
      if(await el('.filter-toggle').isVisible())await click('.filter-toggle');
      await el('#topic-filter').selectOption({label:'Chapter 48 · Bonding, behaviour in water and acid-base properties of the oxides of elements from Na to Cl'});
      await click('[data-type="SQ"]');
      assert.ok(await el('.type-badge.sq').isVisible());
      await capture('long-topic');
      await click('[data-mode="files"]');await capture('filtered-files');
      await goto('quiz','.quiz-intro');await action('quiz-config');
      await page.fill('#topic-query','Chapter 48 ·');await click('#quiz-all-topics');await click('.quiz-advanced summary');
      await capture('advanced');
      await page.fill('#quiz-count','1');await el('[name=type]').selectOption('SQ');await click(form+' [type=submit]');
      await el('#quiz-source img').waitFor();await capture('long-question');
      return;
    }
    if(mobile){await action('toggle-nav');await el('.nav-open').waitFor();await page.keyboard.press('Escape');}
    await page.keyboard.press('/');
    assert.ok(await el('.home-search input').evaluate(input=>input===document.activeElement));
    await page.keyboard.type('ChemMCQ01001');await page.keyboard.press('Enter');
    await el('.question-card').waitFor();assert.equal(await page.locator('.question-card').count(),1);
    await click('.question-card .bookmark');
    await click('[data-select]');
    await capture('library');
    await click('.question-preview');
    await el('#question-view img').waitFor();
    await capture('question');
    await click('.answer-reveal summary');await el('#answer-view img').waitFor();
    await page.keyboard.press('Escape');
    if(!mobile){
      await action('add-collection');await page.fill('#name-field input','Metals <notes>');await click('#collection-form button');
      await el('#collection-nav button').waitFor();
      await click('#include-answers');
      for (const format of ['pdf','word']){
        const pending=page.waitForEvent('download',{timeout:20000});await action('export-'+format);
        const download=await pending;
        const path=join(dir,format==='pdf'?'practice.pdf':'practice.docx');
        const bytes=await readFile(await download.path());
        await writeFile(path,bytes);assert.ok(bytes.length>5000);
      }
      await click('#collection-nav button');await el('.library-heading h1[data-content]').waitFor();
      assert.equal(await el('.library-heading h1').textContent(),'Metals <notes>');
    }
    await goto('saved','.question-card');
    await goto('sources?kind=paper','.file-item');await capture('files');
    await action('view-source');await el('.document-page-image').waitFor();
    await action('document-next');await el('.document-page-image').waitFor();
    await capture('document');await page.keyboard.press('Escape');
    await goto('quiz','.quiz-intro');await action('quiz-config');
    assert.ok(await el(form+' [type=submit]').isDisabled());
    await page.fill('#topic-query','Chapter 1 ·');await click('#quiz-all-topics');
    await capture('setup');
    await click('.quiz-advanced summary');
    await page.fill('#quiz-count','9999');assert.ok(await el(form+' [type=submit]').isDisabled());
    await page.fill('#quiz-count','2');await el('[name=mode]').selectOption('exam');
    await click(form+' [type=submit]');
    await el('#quiz-source img').waitFor();await capture('exam');
    await click('[name=quiz-answer][value=B]');await click('[name=quiz-answer][value=C]');
    const progress=()=>el('.quiz-track').getAttribute('aria-valuenow');
    assert.equal(await progress(),'1');
    assert.equal(await el('.quiz-fill').evaluate(fill=>fill.style.width),'50%');
    if(mobile)assert.equal(await el('.quiz-fill').evaluate(fill=>fill.getAnimations().length),0);
    assert.equal(await el('#quiz-feedback').evaluate(node=>getComputedStyle(node).display),'none');
    assert.equal(await page.locator('#quiz-feedback img').count(),0);
    await click('.ai-tutor summary');await page.fill('.ai-key-input input','local-test-key');await click('.ai-key-form [type=submit]');
    await click('.tutor-prompt');await el('.ai-message-content').waitFor();
    await capture('tutor');
    assert.equal(requests.length,1);assert.ok(!JSON.stringify(requests).includes('Source key:'));
    await action('quiz-next');await action('save-exit');await el('.home-search').waitFor();
    await page.reload();await click('.home-heading .button');await el('.quiz-track').waitFor();
    assert.equal(await progress(),'1');assert.equal(await el('.quiz-numbers .current').textContent(),'2');
    await click('[name=quiz-answer]');await action('quiz-next');await el('.quiz-score').waitFor();await capture('results');
    await action('quiz-close');await action('quiz-config');await click('#quiz-all-topics');
    await click(form+' [type=submit]');await el('.quiz-track').waitFor();
    assert.equal(await el('.quiz-track').getAttribute('aria-valuemax'),'5026');
    if(await el('#written-answer').count())await page.fill('#written-answer','Test');else await click('[name=quiz-answer]');
    assert.equal(await el('.quiz-progress-stats b').textContent(),'<1%');
    await el('.quiz-fill').evaluate(async el=>Promise.all(el.getAnimations().map(a=>a.finished)));
    assert.ok((await el('.quiz-fill').boundingBox()).width>=4);
    await el('#quiz-range').selectOption('48');await click('[data-action="quiz-jump"][data-index="50"]');
    await page.reload();await el('#quiz-range').waitFor();assert.equal(await el('#quiz-range').inputValue(),'48');
    assert.equal(await el('.quiz-numbers .current').textContent(),'51');
    assert.equal(await progress(),'1');
    const image=el('#quiz-source img');
    await image.waitFor();
    assert.ok(await image.evaluate(async img=>{
      await img.decode();
      const canvas=document.createElement('canvas');
      canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;
      const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);
      return ctx.getImageData(0,0,canvas.width,canvas.height).data.some((v,i)=>i%4===0&&v<100);
    }));
    await capture('continued');
    await action('discard-quiz');await click('#confirm');
    await action('quiz-config');await click('.quiz-advanced summary');await el('[name=type]').selectOption('SQ');
    await click('#quiz-all-topics');await page.fill('#quiz-count','1');await click(form+' [type=submit]');
    await el('#quiz-source img').waitFor();await page.fill('#written-answer','oxygen');assert.equal(await progress(),'1');
    await el('#quiz-feedback img').waitFor();await page.fill('#written-answer','  ');assert.equal(await progress(),'0');
    assert.ok(await el('#quiz-feedback').isHidden());
    await goto('settings','#settings-theme');await capture('settings');
    const backup=page.waitForEvent('download');await action('backup');const data=await readFile(await (await backup).path(),'utf8');
    assert.ok(!data.includes('local-test-key'));
    await el('#import-backup').setInputFiles({name:'backup.json',mimeType:'application/json',buffer:Buffer.from(data)});
    await click('#confirm');
    await el('#settings-theme').selectOption('dark');await el('#settings-language').selectOption('zh');
    await goto('home','.home-search');assert.equal(await el('h1').textContent(),'化學');await capture('dark');
    assert.equal(await el('html').getAttribute('data-theme'),'dark');
  } catch(error) {
    await page.screenshot({path:join(dir,`failed-${width}.png`),animations:'disabled'});
    throw error;
  } finally {await page.close();}
}
try {
  const checks=await Promise.allSettled([1440,375,320,768].map(run));
  const failures=checks.filter(result=>result.status==='rejected');
  if(failures.length)throw new AggregateError(failures.map(test=>test.reason));
  assert.deepEqual(errors,[]);
} finally {await browser.close();}
