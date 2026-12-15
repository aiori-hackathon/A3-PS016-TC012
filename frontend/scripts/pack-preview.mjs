import fs from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import process from 'node:process';
process.chdir(fileURLToPath(new URL('../dist/',import.meta.url)));
const read=p=>fs.readFileSync(p,'utf8');
let html=read('index.html');
let js=read(html.match(/src="\/(assets\/index-.*?js)"/)[1]);
const css=read(html.match(/href="\/(assets\/index-.*?css)"/)[1]);
const files=Object.fromEntries(fs.readdirSync('.').filter(k=>k.endsWith('.json')).map(k=>[k,JSON.parse(read(k))]));
assert.equal(files['benchmark.json'].runs.length,20);
const chunks=[...js.matchAll(/import\(`\.\/(.+?\.js)`\)/g)];
assert.equal(chunks.length,48);
const assets={};
for(const [,file] of chunks){
 const csv=(await import(pathToFileURL('assets/'+file))).default;
 assert(csv.startsWith('time_s,'));
 assets[file]=csv;
}
js=js.replace(/import\(`\.\/(.+?\.js)`\)/g,(_,file)=>'Promise.resolve({default:'+JSON.stringify(assets[file])+'})');
assert(!js.includes('import('));
const data = JSON.stringify(files).replaceAll('<','\\u003c');
html=html.replace('</head>',()=>'<script id="mobi-recordings" type="application/json">'+data+'</script></head>');
html=html.replace(/<script type="module".*?<\/script>/,()=>'<script type="module">'+js.replace(/<\/script/gi,'<\\/script')+'</script>').replace(/<link rel="stylesheet".*?>/,()=>'<style>'+css+'</style>').replace('/favicon.svg','data:image/svg+xml;base64,'+fs.readFileSync('favicon.svg').toString('base64'));
fs.mkdirSync('../preview',{recursive:true});
fs.writeFileSync('../preview/Mobi-HO.html',html);
console.log(html.length, chunks.length, Object.keys(files));

