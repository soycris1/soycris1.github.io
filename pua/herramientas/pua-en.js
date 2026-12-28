// arma la versión en inglés a partir de la de español. node en.js list | build
const fs=require('fs'),ac=require('/tmp/node_modules/acorn'),D='/home/claude/pua/',mode=process.argv[2];
const FILES=['play.js','pages.js','songs.js','lab.js','carpeta.js','intro.js','lab-worker.js','engine.js','amp.js','ear-worker.js','analysis.js'];
let DICT={};try{for(const l of fs.readFileSync('/home/claude/pua-en.tsv','utf8').split('\n')){const i=l.indexOf('\t');if(i>0)DICT[l.slice(0,i)]=l.slice(i+1)}}catch{}
const seen=new Map(),cmp=new Set(),used=new Set();
const looks=t=>{const v=t.replace(/⟦\d+⟧/g,' ').trim();if(!/[a-záéíóúñ]{2}/i.test(v))return false;if(/^[a-z0-9_\-.#:\/=\[\]()*,%>+~"' ]*$/.test(v)&&!/ (de|el|la|en|a|que|con|por|una?|y|se|no|si|más|tu) /.test(' '+v+' ')&&!(/ /.test(v)&&/^[a-z ,]+$/.test(v)))return /^[a-z]{4,}$/.test(v)?'?':false;if(/^[MLHVCSQAZmlhvcsqaz0-9 .,\-⟦⟧]+$/.test(v))return false;if(/["=]/.test(v)&&!/[áéíóúñ¿«]/.test(v))return false;return true};
const run=(t,f)=>{const m=/^(\s*)([\s\S]*?)(\s*)$/.exec(t),k=m[2].replace(/\s*\n\s*/g,' ');if(!k)return t;if(t===' y ')return ' and ';const z=DICT[f+'|'+k];if(z!==undefined){used.add(f+'|'+k);return z==='='?t:m[1]+z+m[3]}if(DICT[k]!==undefined){used.add(k);return m[1]+DICT[k]+m[3]}const L=looks(k);if(L){if(!seen.has(k))seen.set(k,[f,L])}return t};
// texto entre etiquetas y atributos que se leen
const html=(s,f)=>{const P=s.split(/(<[^>]*>|^[^<>]*"[^<>]*>|<[^>]*$)/);return P.map((p,i)=>{if(i%2)return p.replace(/((?:aria-label|title|placeholder)=")([^"]+)(")/g,(_,a,b,c)=>a+run(b,f)+c);return run(p,f)}).join('')};
const js=(src,f)=>{const T=ac.parse(src,{ecmaVersion:'latest',sourceType:/worker/.test(f)?'module':'script',allowReturnOutsideFunction:true}),R=[];
 const gen=n=>{ // código de un nodo con sus textos ya cambiados
  const E=[];const walk=(x,par)=>{if(!x||typeof x.type!=='string')return;if(x.type==='Literal'&&typeof x.value==='string'){if(par?.type==='BinaryExpression'&&/=/.test(par.operator)||par?.type==='SwitchCase')return;if(par?.type==='Property'&&par.key===x&&!par.computed)return;const v=x.value,q=src[x.start],r=html(v,f);if(r!==v){if(par?.type==='BinaryExpression'||par?.type==='SwitchCase')cmp.add(f+': '+src.slice(par.start,par.end).slice(0,90));E.push([x.start,x.end,JSON.stringify(r)==='x'?'':q+r.replace(/\\/g,'\\\\').replace(new RegExp(q,'g'),'\\'+q).replace(/\n/g,'\\n')+q])}return}
   if(x.type==='TemplateLiteral'){if(par?.type==='TaggedTemplateExpression')return;let s='';x.quasis.forEach((q,i)=>{s+=src.slice(q.start,q.end)+(i<x.expressions.length?`⟦${i}⟧`:'')});const r=html(s,f).replace(/⟦(\d+)⟧/g,(_,i)=>'${'+gen(x.expressions[+i])+'}');E.push([x.start,x.end,'`'+r+'`']);return}
   for(const k in x){if(k==='type'||k==='start'||k==='end')continue;const c=x[k];if(Array.isArray(c))c.forEach(y=>walk(y,x));else if(c&&typeof c==='object'&&!(c instanceof RegExp))walk(c,x)}};walk(n,null);
  E.sort((a,b)=>a[0]-b[0]);let o='',p=n.start;for(const [a,b,t] of E){o+=src.slice(p,a)+t;p=b}return o+src.slice(p,n.end)};
 return src.slice(0,T.start)+gen(T)+src.slice(T.end)};
// cambios de código, no de texto
const rep=(s,L,f)=>{for(const [a,b] of L){if(!s.includes(a))throw new Error(f+': falta '+a);s=s.split(a).join(b)}return s};
const P={'play.js':[[": a' : 'A'}certaste",": y' : 'Y'}certaste"],["'DLMMJVS'","'SMTWTFS'"],["'es-MX'","'en-US'"]],'carpeta.js':[["HOME_ = 'Canciones'","HOME_ = 'Songs'"],["PRE = 'Pista - '","PRE = 'Track - '"]],'intro.js':[['hreflang="en" lang="en"','hreflang="es" lang="es"']],'index.html':[["store.get('abc', 0)","store.get('abc', 1)"],['<html lang="es">','<html lang="en">'],["const LANG_URL = (window.top !== window ? 'https://soycris1.github.io/pua/' : '') + 'en/';","const LANG_URL = './';"],['id="lang" lang="en"','id="lang" lang="es"'],['<head>\n','<head>\n<base href="../">\n']]};
const rd=f=>rep(fs.readFileSync(D+f,'utf8'),P[f]||[],f);
const O={};for(const f of FILES)O[f]=js(rd(f),f);
{let h=rd('index.html').replace(/<meta name="claude:search"[^>]*>/,'<meta name="description" content="Learn guitar by playing songs. Púa listens to your guitar and tells you, note by note, how you are doing.">');O['index.html']=h.split(/(<script>[\s\S]*?<\/script>|<script [^>]*><\/script>)/).map((p,i)=>i%2?(p.startsWith('<script>')?'<script>'+js(p.slice(8,-9),'index.html')+'</script>':p):html(p,'index.html')).join('')}
if(mode==='build'){const E=D+'en/';fs.rmSync(E,{recursive:true,force:true});fs.mkdirSync(E);const ch=FILES.filter(f=>O[f]!==fs.readFileSync(D+f,'utf8'));
 O['lab-worker.js']=rep(O['lab-worker.js'],[["'./analysis.js","'../analysis.js"],["'./ort/","'../ort/"],["'./models/","'../models/"]],'lab-worker.js');O['lab.js']=rep(O['lab.js'],[["new Worker('lab-worker.js","new Worker('en/lab-worker.js"]],'lab.js');
 for(const f of ch){fs.writeFileSync(E+f,O[f]);O['index.html']=O['index.html'].split('src="'+f).join('src="en/'+f)}fs.writeFileSync(E+'index.html',O['index.html']);console.log('en/',ch.join(' '))}
if(mode==='list'){let n=0;for(const [k,[f,L]] of seen)console.log((L==='?'?'?':'')+k)}
if(cmp.size)console.error('COMPARACIONES\n'+[...cmp].join('\n'));
module.exports={O,seen,used,DICT};
