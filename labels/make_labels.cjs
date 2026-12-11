// Usage: node make_labels.js names.txt out.pdf   (one name per line)
const fs=require('fs'),path=require('path'),{chromium}=require('playwright');
const [,,inF='names.txt',outF='labels.pdf']=process.argv;
const names=fs.readFileSync(inF,'utf8').split('\n').map(s=>s.trim()).filter(Boolean);
const FONT=process.env.FONT||'Oswald-SemiBold.ttf',WEIGHT=process.env.WEIGHT||'400',STROKE=process.env.STROKE||'0',SPACING=process.env.SPACING||'0.04em';
const font=fs.readFileSync(path.join(__dirname,FONT)).toString('base64');
// one word per line; short words (of, the, &, 22) stay with the next word, or the previous if last
const lines=n=>{const w=n.toUpperCase().split(/\s+/),out=[];let carry='';
  w.forEach((x,i)=>{if(x.length<=3&&i<w.length-1){carry+=x+' ';return}
    if(x.length<=3&&out.length&&!carry){out[out.length-1]+=' '+x;return}out.push(carry+x);carry=''});return out};
const VINE=(()=>{const leaf=(x,y,r,sc=1)=>`<path transform="translate(${x} ${y}) rotate(${r}) scale(${sc})" d="M0,0 C5,-7 15,-8 21,0 C15,8 5,7 0,0Z" fill="url(#g)"/><path transform="translate(${x} ${y}) rotate(${r}) scale(${sc})" d="M1,0 L18,0" stroke="#6b4e12" stroke-width=".7"/>`;
  const flower=(x,y,r)=>[0,72,144,216,288].map(a=>`<ellipse cx="${x+Math.cos(a*Math.PI/180)*r}" cy="${y+Math.sin(a*Math.PI/180)*r}" rx="${r*.75}" ry="${r*.48}" transform="rotate(${a} ${x+Math.cos(a*Math.PI/180)*r} ${y+Math.sin(a*Math.PI/180)*r})" fill="url(#g)" stroke="#6b4e12" stroke-width=".5"/>`).join('')+`<circle cx="${x}" cy="${y}" r="${r*.55}" fill="#6b4e12"/><circle cx="${x}" cy="${y}" r="${r*.3}" fill="#f3dc8a"/>`;
  const half=`<path d="M214,40 C240,18 262,62 292,40 S340,20 362,38 C376,50 392,40 388,28 C385,19 373,21 375,30 C377,36 384,34 383,30" fill="none" stroke="url(#g)" stroke-width="3.2" stroke-linecap="round"/>
  <path d="M262,48 C270,62 286,64 292,56 C296,50 289,46 285,51" fill="none" stroke="url(#g)" stroke-width="1.8" stroke-linecap="round"/>
  <path d="M318,30 C322,16 338,12 344,19 C348,24 342,29 338,25" fill="none" stroke="url(#g)" stroke-width="1.8" stroke-linecap="round"/>
  ${leaf(236,30,-35)}${leaf(250,44,40,.9)}${leaf(300,38,-30,.95)}${leaf(328,32,30,.8)}${leaf(350,36,-50,.75)}${leaf(273,56,70,.7)}
  ${flower(292,56,3.2)}${flower(344,19,3.2)}${flower(383,30,2.6)}
  <circle cx="226" cy="52" r="2" fill="url(#g)"/><circle cx="310" cy="50" r="1.8" fill="url(#g)"/><circle cx="362" cy="52" r="1.6" fill="url(#g)"/>`;
  return `<svg class="vine" viewBox="0 0 400 80" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3dc8a"/><stop offset=".45" stop-color="#c9a13b"/><stop offset=".7" stop-color="#9c7424"/><stop offset="1" stop-color="#d8b552"/></linearGradient></defs>
  <g>${half}</g><g transform="translate(400 0) scale(-1 1)">${half}</g>
  ${flower(200,40,7)}${leaf(200,30,-90,.8)}${leaf(200,50,90,.8)}</svg>`})();
const esc=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;');
let pages='';
for(let i=0;i<names.length;i+=8){
  const cells=Array.from({length:8},(_,j)=>names[i+j]);
  pages+='<div class="page">'+cells.map(n=>`<div class="cell">${n?'<div class="inner"><span>'+lines(n).map(esc).join('<br>')+'</span>'+VINE+'</div>':''}</div>`).join('')+'</div>';
}
const html=`<!DOCTYPE html><html><head><style>
@font-face{font-family:L;src:url(data:font/ttf;base64,${font});font-weight:100 900}
@page{size:11in 8.5in;margin:0}
*{margin:0;padding:0;box-sizing:border-box}
.page{width:11in;height:8.5in;display:grid;grid-template-columns:repeat(4,2.75in);grid-template-rows:repeat(2,4.25in);page-break-after:always;overflow:hidden}
.cell{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:.25in;border:0.5px dashed #bbb}
.cell span{font-family:L;font-size:var(--fs,40pt);white-space:normal;line-height:1.15;-webkit-text-stroke:${STROKE} #000;font-weight:${WEIGHT};letter-spacing:${SPACING};color:#000;overflow-wrap:normal}
.probe{position:absolute;white-space:nowrap;-webkit-text-stroke:${STROKE} #000;letter-spacing:${SPACING}}.inner{display:flex;flex-direction:column;align-items:center;width:100%}
.cell span{display:inline-block;line-height:1.1}
.vine{width:100%;height:auto;margin-top:.12in}
</style></head><body>${pages}</body></html>`;
(async()=>{
  const b=await chromium.launch(),p=await b.newPage();
  await p.setContent(html);await p.evaluate(()=>document.fonts.ready);
  // each name as big as it can be inside its label (vine included), capped so short names stay tasteful
  await p.evaluate(()=>{for(const c of document.querySelectorAll('.cell')){const s=c.querySelector('span');if(!s)continue;const inn=c.querySelector('.inner');
    const pad=parseFloat(getComputedStyle(c).paddingLeft),W=c.clientWidth-pad*2,H=c.clientHeight-pad*2;let f=72;
    const ok=()=>{s.style.fontSize=f+'pt';return s.scrollWidth<=W&&[...s.childNodes].every(()=>true)&&inn.offsetHeight<=H&&s.offsetWidth<=W};
    s.style.whiteSpace='nowrap';while(f>10&&!ok())f-=1;}});
  // redraw each name as vector outlines filled with the rainbow (Chrome mis-renders gradient *text* in PDFs)
  await p.addScriptTag({path:require.resolve('opentype.js/dist/opentype.min.js')});
  await p.evaluate(async(b64)=>{const buf=Uint8Array.from(atob(b64),c=>c.charCodeAt(0)).buffer,font=opentype.parse(buf);let k=0;const NS='http://www.w3.org/2000/svg';
    const RB=['#d93a37','#d9821a','#b89400','#1f9a6a','#1b8fc0','#5638d6'];
    for(const s of document.querySelectorAll('.cell span')){const cs=getComputedStyle(s),px=parseFloat(cs.fontSize),sp=parseFloat(cs.letterSpacing)||0,sc=px/font.unitsPerEm;
      const lines=s.innerText.split('\n'),w=s.offsetWidth,h=s.offsetHeight,lh=h/lines.length,capH=font.tables.os2.sCapHeight*sc;let d='';
      lines.forEach((t,i)=>{const gl=font.stringToGlyphs(t);let tw=0;gl.forEach((g,j)=>{tw+=g.advanceWidth*sc+(j<gl.length-1?sp+(font.getKerningValue(g,gl[j+1])*sc):0)});
        let x=(w-tw)/2;const y=lh*(i+.5)+capH/2;gl.forEach((g,j)=>{d+=g.getPath(x,y,px).toPathData(2);x+=g.advanceWidth*sc+sp+(j<gl.length-1?font.getKerningValue(g,gl[j+1])*sc:0)})});
      const id='rb'+(k++),svg=document.createElementNS(NS,'svg');svg.setAttribute('width',w);svg.setAttribute('height',h);svg.setAttribute('viewBox',`0 0 ${w} ${h}`);svg.style.display='block';
      svg.innerHTML=`<defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" x2="${w}" y1="0" y2="0">`+RB.map((c,i)=>`<stop offset="${i/5}" stop-color="${c}"/>`).join('')+`</linearGradient></defs><path d="${d}" fill="url(#${id})"/>`;
      s.replaceWith(svg)}},font);
  await p.pdf({path:outF,width:'11in',height:'8.5in',printBackground:true,margin:{top:0,right:0,bottom:0,left:0}});
  await p.screenshot({path:outF.replace(/\.pdf$/,'.png'),clip:{x:0,y:0,width:1056,height:816}});
  await b.close();console.log(names.length,'labels,',Math.ceil(names.length/8),'page(s) ->',outF);
})();
