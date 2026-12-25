function e(e,t=`p.`){return e.pageStart===null?null:`${t} ${e.pageEnd!==null&&e.pageEnd!==e.pageStart?`${e.pageStart}–${e.pageEnd}`:String(e.pageStart)}`}function t(t){return t.map(t=>{let n=[`"${t.documentName}"`,e(t),t.heading].filter(Boolean).join(`, `);return`[${t.n}] ${n}
<excerpt>
${t.content}
</excerpt>`}).join(`

`)}var n=/\[(\d{1,2}(?:\s*,\s*\d{1,2})*)\](?!\()/g;function r(e,t){let r=new Set([...e.matchAll(n)].flatMap(e=>e[1].split(`,`).map(Number)));return t.filter(e=>r.has(e.n)).map(({n:e,documentId:t,documentName:n,pageStart:r,pageEnd:i,heading:a})=>({n:e,documentId:t,documentName:n,pageStart:r,pageEnd:i,heading:a}))}function i(e,t){let r=new Set(t.map(e=>e.n));return e.replace(RegExp(`( ?)${n.source}`,`g`),(e,t,n)=>{let i=n.split(`,`).map(Number).filter(e=>r.has(e)).map(e=>`[${e}](#source-${e})`);return i.length>0?t+i.join(` `):``})}export{r as i,i as n,e as r,t};