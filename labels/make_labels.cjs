// Usage: node make_labels.js names.txt out.pdf   (one name per line)
const fs=require('fs'),path=require('path'),{chromium}=require('playwright');
const [,,inF='names.txt',outF='labels.pdf']=process.argv;
const names=fs.readFileSync(inF,'utf8').split('\n').map(s=>s.trim()).filter(Boolean);
const font=fs.readFileSync(path.join(__dirname,'GloriaHallelujah.ttf')).toString('base64');
const esc=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;');
let pages='';
for(let i=0;i<names.length;i+=8){
  const cells=Array.from({length:8},(_,j)=>names[i+j]);
  pages+='<div class="page">'+cells.map(n=>`<div class="cell"><span>${n?esc(n.toUpperCase()):''}</span></div>`).join('')+'</div>';
}
const html=`<!DOCTYPE html><html><head><style>
@font-face{font-family:L;src:url(data:font/ttf;base64,${font})}
@page{size:11in 8.5in;margin:0}
*{margin:0;padding:0;box-sizing:border-box}
.page{width:11in;height:8.5in;display:grid;grid-template-columns:repeat(4,2.75in);grid-template-rows:repeat(2,4.25in);page-break-after:always;overflow:hidden}
.cell{display:flex;align-items:center;justify-content:center;text-align:center;padding:.35in;border:0.5px dashed #bbb}
.cell span{font-family:L;font-size:var(--fs,40pt);line-height:1.15;-webkit-text-stroke:1.2px #000;color:#000;overflow-wrap:normal}
</style></head><body>${pages}</body></html>`;
(async()=>{
  const b=await chromium.launch(),p=await b.newPage();
  await p.setContent(html);await p.evaluate(()=>document.fonts.ready);
  // shrink text until each name fits its label without breaking words
  await p.evaluate(()=>{for(const c of document.querySelectorAll('.cell')){const s=c.firstChild;let f=40;s.style.setProperty('--fs',f+'pt');
    while(f>12&&(s.scrollWidth>c.clientWidth-50||s.offsetHeight>c.clientHeight-50||[...s.textContent.split(' ')].some(w=>{const t=document.createElement('span');t.style.cssText=getComputedStyle(s).cssText;t.style.font=getComputedStyle(s).font;t.style.position='absolute';t.textContent=w;document.body.appendChild(t);const r=t.offsetWidth>c.clientWidth-50;t.remove();return r}))){f-=1;s.style.setProperty('--fs',f+'pt')}}});
  await p.pdf({path:outF,width:'11in',height:'8.5in',printBackground:true,margin:{top:0,right:0,bottom:0,left:0}});
  await p.screenshot({path:outF.replace(/\.pdf$/,'.png'),clip:{x:0,y:0,width:1056,height:816}});
  await b.close();console.log(names.length,'labels,',Math.ceil(names.length/8),'page(s) ->',outF);
})();
