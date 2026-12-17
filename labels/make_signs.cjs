// Usage: node make_signs.cjs
// Shop signs in the incense-label style (Oswald, rainbow text, gold ornament), US Letter landscape.
// For each sign: sign_<name>.pdf (one per page, 1/2 in margins) and sign_<name>_4up.pdf
// (four 5.25 x 4 in cards, 2 x 2, inside a 1/4 in printer margin, dashed cut lines).
const fs=require('fs'),path=require('path'),{chromium}=require('playwright');
const font=fs.readFileSync(path.join(__dirname,'Oswald-SemiBold.ttf')).toString('base64');
// reuse the gold ornament exactly as drawn for the TIPS label
const src=fs.readFileSync(path.join(__dirname,'make_tips.cjs'),'utf8');
const ORN=new Function(src.slice(src.indexOf('const f=n=>'),src.indexOf('const ORN='))+';return ornament()')();
const ORN_TOP=`<svg class="orn top" viewBox="0 0 400 236">${ORN.replace(/^<svg[^>]*>|<\/svg>$/g,'')}</svg>`;
const CAP=0.81; // Oswald cap height / em

// a line: [text, share of the text area's height]; a price row: {size, price, h}
const SIGNS={
  sale:[['25% OFF',.5],['EVERYTHING',.2]],
  grand_opening:[['GRAND OPENING',.2],['25% OFF',.42],['EVERYTHING',.16]],
  pipes:[['HAND-HELD',.13],['HAND-BLOWN',.13],['TOBACCO PIPES',.13],{size:'3" & UNDER',was:'$12.50',price:'$9.35',h:.12},{size:'4"',was:'$14.50',price:'$10.75',h:.12},{size:'5"',was:'$16.50',price:'$12.35',h:.12}],
  munchies:[['MARTY’S VERIFIED MUNCHIES',.9,'badge']],
};
const CORNERS={pipes:['25%','OFF']}; // small seal badges in the top corners
const ONE_UP_ONLY=['munchies']; // printed as a strip across the top third of the page, one cut
// blue "verified" badge: scalloped seal with a white check
const BADGE=(()=>{let d='';for(let i=0;i<=240;i++){const a=i/240*Math.PI*2,r=10.6*(1+.075*Math.cos(8*a));d+=(i?'L':'M')+(Math.cos(a)*r).toFixed(2)+','+(Math.sin(a)*r).toFixed(2)}
  return `<svg class="badge" viewBox="-12 -12 24 24"><path d="${d}Z" fill="#1d9bf0"/><path d="M-4.9,.3 L-1.5,3.7 L5.2,-3.6" fill="none" stroke="#fff" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"/></svg>`})();
const SEAL=([a,b],cls)=>{let d='';for(let i=0;i<=240;i++){const t=i/240*Math.PI*2,r=10.6*(1+.075*Math.cos(8*t));d+=(i?'L':'M')+(Math.cos(t)*r).toFixed(2)+','+(Math.sin(t)*r).toFixed(2)}
  return `<svg class="seal ${cls}" viewBox="-12 -12 24 24"><defs><linearGradient id="sg${cls}" x1="0" y1="0" x2="1" y2="1">`+['#d93a37','#d9821a','#b89400','#1f9a6a','#1b8fc0','#5638d6'].map((c,i)=>`<stop offset="${i/5}" stop-color="${c}"/>`).join('')+
  `</linearGradient></defs><path d="${d}Z" fill="url(#sg${cls})" stroke="#b58a2e" stroke-width=".6"/><circle r="8.2" fill="none" stroke="#fff" stroke-width=".35" stroke-dasharray=".8 .6"/>`+
  `<text y="-.2" text-anchor="middle" font-family="L" font-size="6.3" fill="#fff" stroke="#4a3510" stroke-width=".5" paint-order="stroke" letter-spacing=".1">${a}</text><text y="5.9" text-anchor="middle" font-family="L" font-size="4.4" fill="#fff" stroke="#4a3510" stroke-width=".45" paint-order="stroke" letter-spacing=".4">${b}</text></svg>`};
const body=items=>{let hdr=false;return items.map(it=>{
  if(Array.isArray(it))return `<div class="ln" data-h="${it[1]}"><span class="rb">${it[0]}</span>${it[2]==='badge'?BADGE:''}</div>`;
  // WAS / NOW column headings go once, above the first price row that has a "was" price
  const h=it.was&&!hdr?(hdr=true,`<div class="row hdr"><i class="sp"></i><b class="hc w">WAS</b><b class="hc n">NOW</b></div>`):'';
  return h+`<div class="row" data-h="${it.h}"><span class="rb">${it.size}</span><i class="lead"></i>${it.was?`<span class="rb was">${it.was}</span>`:''}<span class="rb pr">${it.price}</span></div>`}).join('')};
const card=(items,top,strip,corner)=>strip?`<div class="cell"><div class="txt">${body(items)}</div></div>`:`<div class="cell">${corner?SEAL(corner,'l')+SEAL(corner,'r'):''}${top?ORN_TOP:''}<div class="txt">${body(items)}</div>${ORN}</div>`;
const html=(items,up4,wide,corner)=>`<!DOCTYPE html><html><head><style>
@font-face{font-family:L;src:url(data:font/ttf;base64,${font});font-weight:100 900}
@page{size:11in 8.5in;margin:0}
*{margin:0;padding:0;box-sizing:border-box}
.page{width:11in;height:8.5in;overflow:hidden}
.one .cell{width:11in;height:8.5in;padding:.5in}
.four{padding:.25in;display:grid;grid-template-columns:repeat(2,5.25in);grid-template-rows:repeat(2,4in)}
.four .cell{padding:.25in;border:.5px dashed #aaa}
.cell{display:flex;flex-direction:column;align-items:center;position:relative}
.seal{position:absolute;top:.45in;width:1.35in;height:1.35in}
.seal.l{left:.6in;transform:rotate(-12deg)}.seal.r{right:.6in;transform:rotate(12deg)}
.four .seal{top:.2in;width:.8in;height:.8in}.four .seal.l{left:.25in}.four .seal.r{right:.25in}
.was{font-size:.62em;align-self:flex-end}
.hdr{align-items:flex-end;margin-bottom:-.08in}.hdr .sp{flex:1}
.hc{font-family:L;font-weight:400;font-size:.42em;letter-spacing:.14em;color:#6b4e12;text-align:center;display:block;flex:none}
.orn{height:auto;display:block;flex:none;width:3.4in}
.orn.top{transform:scaleY(-1);width:2.4in}
.four .orn{width:2.7in}
.txt{flex:1;width:100%;min-height:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.16in}
.four .txt{gap:.07in}
.ln{width:100%;display:flex;justify-content:center;align-items:center;gap:.18em}
.badge{width:1.05em;height:1.05em;flex:none;display:block}
.wide .cell{height:${(8.5/3).toFixed(4)}in;padding:.25in;border-bottom:.5px dashed #aaa}
.row{width:94%;display:flex;align-items:flex-end}
.lead{flex:1;margin:0 .25em .05em;border-bottom:.09em dotted #b58a2e;align-self:flex-end}
.rb{font-family:L;font-weight:400;letter-spacing:.04em;line-height:1;white-space:nowrap;display:inline-block}
</style></head><body><div class="page ${up4?'four':'one'}${wide?' wide':''}">${up4?card(items,0,0,corner).repeat(4):card(items,1,wide,corner)}</div></body></html>`;

(async()=>{
  const b=await chromium.launch(),p=await b.newPage({viewport:{width:1056,height:816}});
  for(const [name,items] of Object.entries(SIGNS))for(const up4 of ONE_UP_ONLY.includes(name)?[0]:[0,1]){
    await p.setContent(html(items,up4,ONE_UP_ONLY.includes(name),CORNERS[name]));await p.evaluate(()=>document.fonts.ready);
    // fit each line to the width and its share of the text area's height (cap height); price rows share one size
    await p.evaluate(CAP=>{for(const T of document.querySelectorAll('.txt')){const W=T.clientWidth,H=T.clientHeight;
      const fit=(el,w)=>{const maxH=H*+el.dataset.h;let fs=400;const ok=()=>{el.style.fontSize=fs+'pt';return w()<=W&&fs*4/3*CAP<=maxH};while(fs>6&&!ok())fs--;return fs};
      for(const l of T.querySelectorAll('.ln'))fit(l,()=>[...l.children].reduce((a,c)=>a+c.getBoundingClientRect().width,0)+(l.children.length-1)*parseFloat(getComputedStyle(l).columnGap||0));
      const rows=[...T.querySelectorAll('.row:not(.hdr)')];
      const m=Math.min(...rows.map(r=>fit(r,()=>[...r.querySelectorAll('.rb')].reduce((a,s)=>a+s.offsetWidth,0)/.62)));
      rows.forEach(r=>r.style.fontSize=m+'pt');T.querySelectorAll('.hdr').forEach(r=>r.style.fontSize=m+'pt')}},CAP);
    // rainbow text as vector paths (as on the labels)
    await p.addScriptTag({path:require.resolve('opentype.js/dist/opentype.min.js')});
    await p.evaluate(async(b64)=>{const buf=Uint8Array.from(atob(b64),c=>c.charCodeAt(0)).buffer,font=opentype.parse(buf);let k=0;const NS='http://www.w3.org/2000/svg';
      const RB=['#d93a37','#d9821a','#b89400','#1f9a6a','#1b8fc0','#5638d6'];
      for(const s of document.querySelectorAll('.rb')){const cs=getComputedStyle(s),px=parseFloat(cs.fontSize),sp=parseFloat(cs.letterSpacing)||0,sc=px/font.unitsPerEm;
        const t=s.innerText,w=s.offsetWidth,capH=font.tables.os2.sCapHeight*sc,h=Math.ceil(capH);let d='';
        const gl=font.stringToGlyphs(t);let tw=0;gl.forEach((g,j)=>{tw+=g.advanceWidth*sc+(j<gl.length-1?sp+font.getKerningValue(g,gl[j+1])*sc:0)});
        let x=(w-tw)/2;gl.forEach((g,j)=>{d+=g.getPath(x,capH,px).toPathData(2);x+=g.advanceWidth*sc+sp+(j<gl.length-1?font.getKerningValue(g,gl[j+1])*sc:0)});
        const id='rb'+(k++),svg=document.createElementNS(NS,'svg');svg.setAttribute('width',w);svg.setAttribute('height',h+2);svg.setAttribute('viewBox',`0 -1 ${w} ${h+2}`);svg.style.display='block';svg.style.overflow='visible';svg.style.flex='none';svg.classList.add(...s.classList);
        svg.innerHTML=`<defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" x2="${w}" y1="0" y2="0">`+RB.map((c,i)=>`<stop offset="${i/5}" stop-color="${c}"/>`).join('')+`</linearGradient></defs><path d="${d}" fill="${s.classList.contains('was')?'#8a8a8a':`url(#${id})`}"/>`+(s.classList.contains('was')?`<line x1="-2" x2="${w+2}" y1="${h*.55}" y2="${h*.45}" stroke="#d93a37" stroke-width="${Math.max(1.5,h*.09)}" stroke-linecap="round"/>`:'');
        s.replaceWith(svg)}
      for(const T of document.querySelectorAll('.txt')){const rows=[...T.querySelectorAll('.row:not(.hdr)')],hd=T.querySelector('.hdr');if(!hd)continue;
        const col=(sel)=>{const els=rows.map(r=>r.querySelector(sel)).filter(Boolean),mw=Math.max(...els.map(e=>e.getBoundingClientRect().width));
          els.forEach(e=>{const b=document.createElement('div');b.style.cssText=`width:${mw}px;display:flex;justify-content:flex-end;flex:none;margin-left:${parseFloat(getComputedStyle(e.parentNode).fontSize)*.45}px`;e.replaceWith(b);b.appendChild(e)});return mw};
        const ww=col('.was'),pw=col('.pr'),gap=parseFloat(getComputedStyle(rows[0]).fontSize)*.45;
        const w=hd.querySelector('.w'),n=hd.querySelector('.n');w.style.width=ww+'px';n.style.width=pw+'px';w.style.marginLeft=n.style.marginLeft=gap+'px'}},font);
    const out=path.join(__dirname,`sign_${name}${up4?'_4up':''}.pdf`);
    await p.pdf({path:out,width:'11in',height:'8.5in',printBackground:true,margin:{top:0,right:0,bottom:0,left:0}});
    await p.screenshot({path:out.replace(/\.pdf$/,'.png')});
    console.log('->',out);
  }
  await b.close();
})();
