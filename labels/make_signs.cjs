// Usage: node make_signs.cjs
// Shop signs in the incense-label style (Oswald, rainbow text, gold ornament), one per US Letter portrait page,
// centered with 1/2 in margins. Writes sign_sale.pdf and sign_grand_opening.pdf (+ .png previews).
const fs=require('fs'),path=require('path'),{chromium}=require('playwright');
const font=fs.readFileSync(path.join(__dirname,'Oswald-SemiBold.ttf')).toString('base64');
// reuse the gold ornament exactly as drawn for the TIPS label
const src=fs.readFileSync(path.join(__dirname,'make_tips.cjs'),'utf8');
const ornSrc=src.slice(src.indexOf('const f=n=>'),src.indexOf('const ORN='));
const CAP=0.81;
const ORN=new Function(ornSrc+';return ornament()')();

// each line: text and its share of the text area's height
const SIGNS={
  sale:[['25%',.44],['OFF',.30],['EVERYTHING',.14]],
  grand_opening:[['GRAND',.2],['OPENING',.2],['25% OFF',.3],['EVERYTHING',.12]],
};
const page=lines=>`<div class="page"><svg class="orn top" viewBox="0 0 400 236">${ORN.replace(/^<svg[^>]*>|<\/svg>$/g,'')}</svg>
<div class="txt">${lines.map(([t,h])=>`<div class="ln" data-h="${h}"><span>${t}</span></div>`).join('')}</div>${ORN}</div>`;
const html=lines=>`<!DOCTYPE html><html><head><style>
@font-face{font-family:L;src:url(data:font/ttf;base64,${font});font-weight:100 900}
@page{size:8.5in 11in;margin:0}
*{margin:0;padding:0;box-sizing:border-box}
.page{width:8.5in;height:11in;padding:.5in;display:flex;flex-direction:column;align-items:center;overflow:hidden}
.orn{width:5in;height:auto;display:block;flex:none}
.orn.top{transform:scaleY(-1);width:3.6in}
.txt{flex:1;width:100%;min-height:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.22in}
.ln{width:100%;display:flex;justify-content:center}
.ln span{font-family:L;font-weight:400;letter-spacing:.04em;line-height:1;white-space:nowrap;display:inline-block}
</style></head><body>${page(lines)}</body></html>`;

(async()=>{
  const b=await chromium.launch(),p=await b.newPage({viewport:{width:816,height:1056}});
  for(const [name,lines] of Object.entries(SIGNS)){
    await p.setContent(html(lines));await p.evaluate(()=>document.fonts.ready);
    // size each line to fit the width and its share of the text area's height
    await p.evaluate((CAP)=>{const T=document.querySelector('.txt'),W=T.clientWidth,H=T.clientHeight;
      for(const l of document.querySelectorAll('.ln')){const s=l.querySelector('span'),maxH=H*+l.dataset.h;let fs=400;
        const ok=()=>{s.style.fontSize=fs+'pt';return s.offsetWidth<=W&&fs*4/3*CAP<=maxH};while(fs>10&&!ok())fs--}},CAP);
    // rainbow text as vector paths (as on the labels)
    await p.addScriptTag({path:require.resolve('opentype.js/dist/opentype.min.js')});
    await p.evaluate(async(b64)=>{const buf=Uint8Array.from(atob(b64),c=>c.charCodeAt(0)).buffer,font=opentype.parse(buf);let k=0;const NS='http://www.w3.org/2000/svg';
      const RB=['#d93a37','#d9821a','#b89400','#1f9a6a','#1b8fc0','#5638d6'];
      for(const s of document.querySelectorAll('.ln span')){const cs=getComputedStyle(s),px=parseFloat(cs.fontSize),sp=parseFloat(cs.letterSpacing)||0,sc=px/font.unitsPerEm;
        const t=s.innerText,w=s.offsetWidth,capH=font.tables.os2.sCapHeight*sc,h=Math.ceil(capH);let d='';
        const gl=font.stringToGlyphs(t);let tw=0;gl.forEach((g,j)=>{tw+=g.advanceWidth*sc+(j<gl.length-1?sp+font.getKerningValue(g,gl[j+1])*sc:0)});
        let x=(w-tw)/2;gl.forEach((g,j)=>{d+=g.getPath(x,capH,px).toPathData(2);x+=g.advanceWidth*sc+sp+(j<gl.length-1?font.getKerningValue(g,gl[j+1])*sc:0)});
        const id='rb'+(k++),svg=document.createElementNS(NS,'svg');svg.setAttribute('width',w);svg.setAttribute('height',h+2);svg.setAttribute('viewBox',`0 -1 ${w} ${h+2}`);svg.style.display='block';svg.style.overflow='visible';
        svg.innerHTML=`<defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" x2="${w}" y1="0" y2="0">`+RB.map((c,i)=>`<stop offset="${i/5}" stop-color="${c}"/>`).join('')+`</linearGradient></defs><path d="${d}" fill="url(#${id})"/>`;
        s.replaceWith(svg)}},font);
    const out=path.join(__dirname,`sign_${name}.pdf`);
    await p.pdf({path:out,width:'8.5in',height:'11in',printBackground:true,margin:{top:0,right:0,bottom:0,left:0}});
    await p.screenshot({path:out.replace(/\.pdf$/,'.png')});
    console.log('->',out);
  }
  await b.close();
})();
