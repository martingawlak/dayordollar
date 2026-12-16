// Usage: node make_cans.cjs [TITLE] [SUBTITLE]
// Wrap-around labels for a standard 15 oz can (3 in across, ~9.4 in around) in the incense-label style.
// Each label is 9.75 x 3.875 in (3/8 in overlap for glue at the right end), two per US Letter landscape page,
// centered inside the 1/4 in printer margin, with dashed cut lines. The design repeats on the front and back.
const fs=require('fs'),path=require('path'),{chromium}=require('playwright');
const [,,TITLE='LUX',SUB='INFINITY FOOD']=process.argv;
const font=fs.readFileSync(path.join(__dirname,'Oswald-SemiBold.ttf')).toString('base64');
const src=fs.readFileSync(path.join(__dirname,'make_tips.cjs'),'utf8');
const {ORN,GOLD,D,LT}=new Function(src.slice(src.indexOf('const f=n=>'),src.indexOf('const ORN='))+';return {ORN:ornament(),GOLD,D,LT}')();
const CAP=0.81,W=9.75,H=3.875,GLUE=.375;

// gold pearl band for the top and bottom edges
const band=flip=>{let o=`<svg class="band" viewBox="0 0 900 20" preserveAspectRatio="none" ${flip?'style="transform:scaleY(-1)"':''}><defs>${GOLD}</defs>
<rect x="0" y="0" width="900" height="5" fill="url(#g)" stroke="${D}" stroke-width=".7"/><rect x="0" y="15.5" width="900" height="3" fill="url(#g)" stroke="${D}" stroke-width=".6"/>`;
  for(let x=4;x<=900;x+=8)o+=`<circle cx="${x}" cy="10.3" r="3" fill="url(#gr)" stroke="${D}" stroke-width=".5"/>`;return o+'</svg>'};
const panel=`<div class="panel"><div class="txt"><div class="ln" data-h=".55"><span class="rb">${TITLE}</span></div><div class="ln" data-h=".17"><span class="rb">${SUB}</span></div></div>${ORN}</div>`;
const label=`<div class="label">${band(0)}<div class="faces">${panel}${panel}<div class="glue"></div></div>${band(1)}</div>`;
const html=`<!DOCTYPE html><html><head><style>
@font-face{font-family:L;src:url(data:font/ttf;base64,${font});font-weight:100 900}
@page{size:11in 8.5in;margin:0}
*{margin:0;padding:0;box-sizing:border-box}
.page{width:11in;height:8.5in;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.25in;overflow:hidden}
.label{width:${W}in;height:${H}in;outline:.5px dashed #aaa;display:flex;flex-direction:column}
.band{width:100%;height:.2in;display:block;flex:none}
.faces{flex:1;display:flex;min-height:0}
.panel{flex:1;display:flex;flex-direction:column;align-items:center;padding:.1in .2in .12in}
.glue{width:${GLUE}in;flex:none}
.orn{width:1.55in;height:auto;display:block;flex:none}
.txt{flex:1;width:100%;min-height:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.1in}
.ln{width:100%;display:flex;justify-content:center}
.rb{font-family:L;font-weight:400;letter-spacing:.06em;line-height:1;white-space:nowrap;display:inline-block}
</style></head><body><div class="page">${label}${label}</div></body></html>`;

(async()=>{
  const b=await chromium.launch(),p=await b.newPage({viewport:{width:1056,height:816}});
  await p.setContent(html);await p.evaluate(()=>document.fonts.ready);
  await p.evaluate(CAP=>{for(const T of document.querySelectorAll('.txt')){const W=T.clientWidth*.92,H=T.clientHeight;
    for(const l of T.querySelectorAll('.ln')){const s=l.firstChild,maxH=H*+l.dataset.h;let fs=300;
      const ok=()=>{l.style.fontSize=fs+'pt';return s.offsetWidth<=W&&fs*4/3*CAP<=maxH};while(fs>6&&!ok())fs--}}},CAP);
  await p.addScriptTag({path:require.resolve('opentype.js/dist/opentype.min.js')});
  await p.evaluate(async(b64)=>{const buf=Uint8Array.from(atob(b64),c=>c.charCodeAt(0)).buffer,font=opentype.parse(buf);let k=0;const NS='http://www.w3.org/2000/svg';
    const RB=['#d93a37','#d9821a','#b89400','#1f9a6a','#1b8fc0','#5638d6'];
    for(const s of document.querySelectorAll('.rb')){const cs=getComputedStyle(s),px=parseFloat(cs.fontSize),sp=parseFloat(cs.letterSpacing)||0,sc=px/font.unitsPerEm;
      const t=s.innerText,w=s.offsetWidth,capH=font.tables.os2.sCapHeight*sc,h=Math.ceil(capH);let d='';
      const gl=font.stringToGlyphs(t);let tw=0;gl.forEach((g,j)=>{tw+=g.advanceWidth*sc+(j<gl.length-1?sp+font.getKerningValue(g,gl[j+1])*sc:0)});
      let x=(w-tw)/2;gl.forEach((g,j)=>{d+=g.getPath(x,capH,px).toPathData(2);x+=g.advanceWidth*sc+sp+(j<gl.length-1?font.getKerningValue(g,gl[j+1])*sc:0)});
      const id='rb'+(k++),svg=document.createElementNS(NS,'svg');svg.setAttribute('width',w);svg.setAttribute('height',h+2);svg.setAttribute('viewBox',`0 -1 ${w} ${h+2}`);svg.style.display='block';svg.style.overflow='visible';
      svg.innerHTML=`<defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" x2="${w}" y1="0" y2="0">`+RB.map((c,i)=>`<stop offset="${i/5}" stop-color="${c}"/>`).join('')+`</linearGradient></defs><path d="${d}" fill="url(#${id})"/>`;
      s.replaceWith(svg)}},font);
  const out=path.join(__dirname,'can_labels.pdf');
  await p.pdf({path:out,width:'11in',height:'8.5in',printBackground:true,margin:{top:0,right:0,bottom:0,left:0}});
  await p.screenshot({path:out.replace(/\.pdf$/,'.png')});
  await b.close();console.log('->',out);
})();
