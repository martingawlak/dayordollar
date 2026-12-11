// Usage: node make_labels.js names.txt out.pdf   (one name per line)
const fs=require('fs'),path=require('path'),{chromium}=require('playwright');
const [,,inF='names.txt',outF='labels.pdf']=process.argv;
const names=fs.readFileSync(inF,'utf8').split('\n').map(s=>s.trim()).filter(Boolean);
const FONT=process.env.FONT||'Oswald.ttf',WEIGHT=process.env.WEIGHT||'500',STROKE=process.env.STROKE||'0',SPACING=process.env.SPACING||'0.04em';
const font=fs.readFileSync(path.join(__dirname,FONT)).toString('base64');
// one word per line; short words (of, the, &, 22) stay with the next word, or the previous if last
const lines=n=>{const w=n.toUpperCase().split(/\s+/),out=[];let carry='';
  w.forEach((x,i)=>{if(x.length<=3&&i<w.length-1){carry+=x+' ';return}
    if(x.length<=3&&out.length&&!carry){out[out.length-1]+=' '+x;return}out.push(carry+x);carry=''});return out};
const esc=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;');
let pages='';
for(let i=0;i<names.length;i+=8){
  const cells=Array.from({length:8},(_,j)=>names[i+j]);
  pages+='<div class="page">'+cells.map(n=>`<div class="cell"><span>${n?lines(n).map(esc).join("<br>"):''}</span></div>`).join('')+'</div>';
}
const html=`<!DOCTYPE html><html><head><style>
@font-face{font-family:L;src:url(data:font/ttf;base64,${font});font-weight:100 900}
@page{size:11in 8.5in;margin:0}
*{margin:0;padding:0;box-sizing:border-box}
.page{width:11in;height:8.5in;display:grid;grid-template-columns:repeat(4,2.75in);grid-template-rows:repeat(2,4.25in);page-break-after:always;overflow:hidden}
.cell{display:flex;align-items:center;justify-content:center;text-align:center;padding:.25in;border:0.5px dashed #bbb}
.cell span{font-family:L;font-size:var(--fs,40pt);white-space:normal;line-height:1.15;-webkit-text-stroke:${STROKE} #000;font-weight:${WEIGHT};letter-spacing:${SPACING};color:#000;overflow-wrap:normal}
.probe{position:absolute;white-space:nowrap;-webkit-text-stroke:${STROKE} #000;letter-spacing:${SPACING}}</style></head><body>${pages}</body></html>`;
(async()=>{
  const b=await chromium.launch(),p=await b.newPage();
  await p.setContent(html);await p.evaluate(()=>document.fonts.ready);
  // one uniform size: the largest at which every word of every name fits its label
  await p.evaluate(()=>{
    const cells=[...document.querySelectorAll('.cell')].filter(c=>c.textContent.trim());
    const fits=f=>{document.documentElement.style.setProperty('--fs',f+'pt');
      return cells.every(c=>{const s=c.firstChild,w=c.clientWidth-parseFloat(getComputedStyle(c).paddingLeft)*2-6;
        const t=document.createElement('span');t.className='probe';t.style.font=getComputedStyle(s).font;document.body.appendChild(t);
        const ok=s.innerText.split('\n').every(x=>{t.textContent=x;return t.offsetWidth<=w});t.remove();
        return ok&&s.offsetHeight<=c.clientHeight*0.8})};
    let f=40;while(f>10&&!fits(f))f-=0.5;console.log(f);return f});
  await p.pdf({path:outF,width:'11in',height:'8.5in',printBackground:true,margin:{top:0,right:0,bottom:0,left:0}});
  await p.screenshot({path:outF.replace(/\.pdf$/,'.png'),clip:{x:0,y:0,width:1056,height:816}});
  await b.close();console.log(names.length,'labels,',Math.ceil(names.length/8),'page(s) ->',outF);
})();
