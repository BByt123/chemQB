import {mkdir, readdir, readFile, writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';

const root=resolve(import.meta.dirname,'..');
const output=join(root,'dist');
const files=['index.html','app.js','styles.css','question-bank.json','quiz-questions.json','page-index.json',
  'lib.mjs','library.mjs','practice.mjs','questions.mjs','ui.mjs','viewer.mjs','quiz.mjs','deepseek.mjs',
  'preferences.mjs','rendering.mjs','workspace.mjs','exports.mjs'];
async function copyTree(folder) {
  await mkdir(join(output,folder),{recursive:true});
  for (const entry of await readdir(join(root,folder),{withFileTypes:true})) {
    if(entry.name.startsWith('.'))continue;
    const path=join(folder,entry.name);
    if(entry.isDirectory())await copyTree(path);
    else if(entry.isFile())files.push(path);
  }
}
await mkdir(output,{recursive:true});
await copyTree('vendor');
await copyTree('assets');
const sources=JSON.parse(await readFile(join(root,'question-bank.json')));
await mkdir(join(output,'Chem question bank for revision'),{recursive:true});
for (const path of [...files,...sources.map(file=>file.path)]) await writeFile(join(output,path),await readFile(join(root,path)));
await writeFile(join(output,'.nojekyll'),'');
console.log('Assembled Chemistry workspace in dist/');
