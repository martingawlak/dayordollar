// Usage: node make_tips.cjs [out.pdf] [TEXT]
// A sheet of 8 "TIPS" labels in the incense-label style (2.75 x 4.25 in, Oswald, rainbow outline text),
// with a much larger, detailed gold ornament as the bottom border.
const fs=require('fs'),path=require('path'),{chromium}=require('playwright');
const [,,outF='tips_labels.pdf',TEXT='TIPS']=process.argv;
// LAYOUT=half: two half-page portrait labels (5.5 x 8.5 in) per landscape letter sheet
const HALF=process.env.LAYOUT==='half',COLS=HALF?2:4,ROWS=HALF?1:2,CW=11/COLS,CH=8.5/ROWS,PAD=HALF?.4:.25;
const font=fs.readFileSync(path.join(__dirname,'Oswald-SemiBold.ttf')).toString('base64');
const f=n=>n.toFixed(1),D='#6b4e12',LT='#fbefc0';

// ---------- the ornament: drawn for the right half, then mirrored ----------
const GOLD=`<linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3dc8a"/><stop offset=".45" stop-color="#c9a13b"/><stop offset=".7" stop-color="#9c7424"/><stop offset="1" stop-color="#d8b552"/></linearGradient>
<linearGradient id="gh" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#d8b552"/><stop offset=".3" stop-color="#f6e39a"/><stop offset=".55" stop-color="#b58a2e"/><stop offset=".8" stop-color="#e9cd78"/><stop offset="1" stop-color="#9c7424"/></linearGradient>
<radialGradient id="gr" cx=".4" cy=".35" r=".7"><stop offset="0" stop-color="#fff4c8"/><stop offset=".35" stop-color="#e2bf5a"/><stop offset=".8" stop-color="#9c7424"/><stop offset="1" stop-color="#6b4e12"/></radialGradient>`;
const bez=(p,t)=>{const u=1-t;return[0,1].map(k=>u*u*u*p[0][k]+3*u*u*t*p[1][k]+3*u*t*t*p[2][k]+t*t*t*p[3][k])};
const bezAng=(p,t)=>{const a=bez(p,Math.max(0,t-.01)),b=bez(p,Math.min(1,t+.01));return Math.atan2(b[1]-a[1],b[0]-a[0])*180/Math.PI};
const bezD=p=>`M${p[0].map(f)} C${p[1].map(f)} ${p[2].map(f)} ${p[3].map(f)}`;
// volute: spiral that starts at (x,y) heading in direction ang (deg), turning dir (+1 cw / -1 ccw)
const volute=(x,y,ang,r0,turns,dir)=>{const a0=(ang-dir*90)*Math.PI/180,cx=x-Math.cos(a0)*r0,cy=y-Math.sin(a0)*r0;let d=`M${f(x)},${f(y)}`;
  const N=Math.ceil(40*turns);for(let i=1;i<=N;i++){const t=i/N,a=a0+dir*t*turns*Math.PI*2,r=r0*Math.pow(.22,t);d+=` L${f(cx+Math.cos(a)*r)},${f(cy+Math.sin(a)*r)}`}
  const t=1,a=a0+dir*turns*Math.PI*2,r=r0*.22;return{d,end:[cx+Math.cos(a)*r,cy+Math.sin(a)*r],c:[cx,cy]}};
// a scroll stroke: thick gold, dark engraved groove, light highlight
const scroll=(d,w)=>`<path d="${d}" fill="none" stroke="${D}" stroke-width="${f(w+1.6)}" stroke-linecap="round" stroke-linejoin="round"/>
<path d="${d}" fill="none" stroke="url(#gh)" stroke-width="${f(w)}" stroke-linecap="round" stroke-linejoin="round"/>
<path d="${d}" fill="none" stroke="${D}" stroke-width="${f(w*.16)}" stroke-linecap="round" opacity=".75"/>
<path d="${d}" fill="none" stroke="${LT}" stroke-width="${f(w*.12)}" stroke-linecap="round" transform="translate(-.5 -.7)" opacity=".8"/>`;
// acanthus leaf: lobed outline with midrib and side veins, pointing along +x
const LEAF=`<path d="M0,0 C4,-6 9,-9 13,-8 C12,-11 16,-12 19,-10 C19,-13 24,-13 26,-10 C28,-11 32,-9 34,-6 C37,-6 40,-3 42,0 C40,3 37,6 34,6 C32,9 28,11 26,10 C24,13 19,13 19,10 C16,12 12,11 13,8 C9,9 4,6 0,0Z" fill="url(#g)" stroke="${D}" stroke-width=".8"/>
<path d="M1,0 C14,-.8 28,-.6 40,0" stroke="${D}" stroke-width=".9" fill="none"/>
<path d="M10,-.3 L15,-6 M19,-.5 L23,-8 M27,-.4 L31,-6 M10,.3 L15,6 M19,.5 L23,8 M27,.4 L31,6" stroke="${D}" stroke-width=".55" fill="none"/>
<path d="M4,-2 C10,-6 16,-7 20,-7" stroke="${LT}" stroke-width=".6" fill="none" opacity=".8"/>`;
const leaf=(x,y,ang,sc)=>`<g transform="translate(${f(x)} ${f(y)}) rotate(${f(ang)}) scale(${sc.toFixed(2)})">${LEAF}</g>`;
const flower=(x,y,rad,n,rot)=>{let o='';for(let i=0;i<n;i++){const a=rot+i*360/n,px=x+Math.cos(a*Math.PI/180)*rad,py=y+Math.sin(a*Math.PI/180)*rad;
    o+=`<ellipse cx="${f(px)}" cy="${f(py)}" rx="${f(rad*.8)}" ry="${f(rad*.48)}" transform="rotate(${f(a)} ${f(px)} ${f(py)})" fill="url(#g)" stroke="${D}" stroke-width=".6"/>`+
       `<path d="M${f(x+Math.cos(a*Math.PI/180)*rad*.55)},${f(y+Math.sin(a*Math.PI/180)*rad*.55)} L${f(x+Math.cos(a*Math.PI/180)*rad*1.45)},${f(y+Math.sin(a*Math.PI/180)*rad*1.45)}" stroke="${D}" stroke-width=".4"/>`}
  return o+`<circle cx="${f(x)}" cy="${f(y)}" r="${f(rad*.55)}" fill="${D}"/><circle cx="${f(x)}" cy="${f(y)}" r="${f(rad*.36)}" fill="url(#gr)"/>`};
const berries=(x,y,r,ang)=>{let o='';[[0,0],[1.7,-.9],[1.7,.9],[3.2,0]].forEach(([u,v])=>{const a=ang*Math.PI/180,px=x+(u*Math.cos(a)-v*Math.sin(a))*r,py=y+(u*Math.sin(a)+v*Math.cos(a))*r;
  o+=`<circle cx="${f(px)}" cy="${f(py)}" r="${f(r)}" fill="url(#gr)" stroke="${D}" stroke-width=".5"/>`});return o};
const tendril=(x,y,ang,len,dir)=>{const v=volute(x,y,ang,len,1.3,dir);return `<path d="${v.d}" fill="none" stroke="${D}" stroke-width="2"/><path d="${v.d}" fill="none" stroke="url(#gh)" stroke-width="1.2" stroke-linecap="round"/>`};

function ornament(){
  let half='';
  // main lower scroll: from the medallion out along the base, ending in a big inward volute
  const B=[[236,168],[270,196],[338,200],[366,160]];
  const vb=volute(...B[3],bezAng(B,1),20,1.35,-1);
  // upper scroll: from the medallion up and out, ending in a volute curling down
  const A=[[230,112],[252,70],[312,52],[340,84]];
  const va=volute(...A[3],bezAng(A,1),15,1.3,1);
  // small inner scroll branching off the lower one toward the upper one
  const C=[[300,186],[292,160],[306,128],[326,124]];
  const vc=volute(...C[3],bezAng(C,1),9,1.25,1);
  // tip scroll curling up from the far end of the base
  const E=[[372,206],[392,200],[396,178],[384,168]];
  const ve=volute(...E[3],bezAng(E,1),7,1.2,-1);
  // leaves behind the scrolls
  [[A,.18,-1,.62],[A,.42,1,.7],[A,.62,-1,.66],[A,.8,1,.55],[B,.22,1,.66],[B,.45,-1,.72],[B,.68,1,.66],[B,.86,-1,.5],[C,.35,1,.48],[C,.7,-1,.45]]
    .forEach(([p,t,s,sc])=>{const [x,y]=bez(p,t);half+=leaf(x,y,bezAng(p,t)+s*52,sc)});
  // big leaves fanning from the medallion
  half+=leaf(238,140,-8,.95)+leaf(234,152,22,.85)+leaf(232,124,-34,.8);
  half+=scroll(bezD(B)+' '+vb.d.replace(/^M[^ ]+/,''),5.2);
  half+=scroll(bezD(A)+' '+va.d.replace(/^M[^ ]+/,''),4.4);
  half+=scroll(bezD(C)+' '+vc.d.replace(/^M[^ ]+/,''),2.8);
  half+=scroll(bezD(E)+' '+ve.d.replace(/^M[^ ]+/,''),2.6);
  // tendrils
  half+=tendril(...bez(A,.5),bezAng(A,.5)-70,7,1)+tendril(...bez(B,.6),bezAng(B,.6)+80,6,-1)+tendril(...bez(A,.88),bezAng(A,.88)-60,5,1);
  half+=tendril(...bez(C,.15),bezAng(C,.15)+70,5,-1);
  // flowers in the volutes and along the scrolls
  half+=flower(...vb.c,5.2,6,15)+flower(...va.c,4.2,5,0)+flower(...vc.c,2.8,5,20)+flower(...ve.c,2.2,5,0);
  half+=flower(288,44,5.2,6,0)+flower(352,118,3.6,5,36)+flower(266,96,3.2,5,10);
  // berry clusters and pearl drops
  half+=berries(...bez(B,.33).map((v,i)=>v+(i?-12:0)),1.7,-60)+berries(318,66,1.5,30)+berries(380,140,1.6,-110)+berries(262,188,1.4,10);
  [[300,30,1.6],[310,24,1.2],[318,19,.9],[358,98,1.3],[364,92,1],[248,82,1.2]].forEach(([x,y,r])=>half+=`<circle cx="${x}" cy="${y}" r="${r}" fill="url(#gr)" stroke="${D}" stroke-width=".4"/>`);

  // ---- base band: double rule, pearl row, dentil row, end caps (full width, drawn once) ----
  let band=`<rect x="6" y="209" width="388" height="5" rx="2" fill="url(#g)" stroke="${D}" stroke-width=".7"/>
  <line x1="10" y1="211.5" x2="390" y2="211.5" stroke="${LT}" stroke-width=".6" opacity=".8"/>
  <rect x="6" y="228" width="388" height="3.5" rx="1.5" fill="url(#g)" stroke="${D}" stroke-width=".6"/>`;
  for(let x=12;x<=388;x+=7.6)band+=`<circle cx="${f(x)}" cy="221" r="2.7" fill="url(#gr)" stroke="${D}" stroke-width=".5"/>`;
  for(let x=10;x<=390;x+=7.6)band+=`<path d="M${f(x)},205 l3.8,-3.4 l3.8,3.4z" fill="url(#g)" stroke="${D}" stroke-width=".45"/>`;
  band+=`<line x1="8" y1="206.2" x2="392" y2="206.2" stroke="${D}" stroke-width=".8"/>`;
  [11,389].forEach(x=>band+=`<circle cx="${x}" cy="220" r="6" fill="url(#gr)" stroke="${D}" stroke-width=".8"/><circle cx="${x}" cy="220" r="3.6" fill="none" stroke="${D}" stroke-width=".6"/><circle cx="${x}" cy="220" r="1.6" fill="${D}"/>`);

  // ---- center medallion ----
  const cx=200,cy=150;let med='';
  for(let i=0;i<16;i++){const a=i*22.5-90;med+=`<g transform="translate(${cx} ${cy}) rotate(${a})"><path d="M20,0 C26,-7 40,-6 48,0 C40,6 26,7 20,0Z" fill="url(#g)" stroke="${D}" stroke-width=".7"/><path d="M22,0 L45,0" stroke="${D}" stroke-width=".45"/></g>`}
  for(let i=0;i<16;i++){const a=i*22.5-90+11.25;med+=`<g transform="translate(${cx} ${cy}) rotate(${a})"><path d="M22,0 C27,-4 34,-4 38,0 C34,4 27,4 22,0Z" fill="url(#g)" stroke="${D}" stroke-width=".6"/></g>`}
  med+=`<circle cx="${cx}" cy="${cy}" r="27" fill="url(#gr)" stroke="${D}" stroke-width="1"/><circle cx="${cx}" cy="${cy}" r="23.5" fill="none" stroke="${D}" stroke-width=".6"/>`;
  for(let i=0;i<28;i++){const a=i*Math.PI*2/28;med+=`<circle cx="${f(cx+Math.cos(a)*25.2)}" cy="${f(cy+Math.sin(a)*25.2)}" r="1.15" fill="${LT}" stroke="${D}" stroke-width=".3"/>`}
  med+=flower(cx,cy,11,8,22.5)+flower(cx,cy,6,8,0);
  med+=`<circle cx="${cx}" cy="${cy}" r="4.6" fill="url(#gr)" stroke="${D}" stroke-width=".7"/><circle cx="${cx-1.4}" cy="${cy-1.6}" r="1.3" fill="#fff" opacity=".85"/>`;
  // crest above the medallion: rising leaves, a bud and a pearl
  let crest=leaf(200,104,-90,.78)+leaf(198,108,-128,.62)+leaf(202,108,-52,.62)+leaf(196,100,-150,.45)+leaf(204,100,-30,.45);
  crest+=`<path d="M200,104 C192,88 194,78 200,70 C206,78 208,88 200,104Z" fill="url(#g)" stroke="${D}" stroke-width=".7"/><path d="M200,100 L200,76" stroke="${D}" stroke-width=".5"/>`;
  crest+=flower(200,62,4.6,6,0)+`<circle cx="200" cy="50" r="2.4" fill="url(#gr)" stroke="${D}" stroke-width=".5"/><circle cx="200" cy="43" r="1.6" fill="url(#gr)" stroke="${D}" stroke-width=".4"/><circle cx="200" cy="38" r="1.1" fill="url(#gr)" stroke="${D}" stroke-width=".3"/>`;
  // pendant leaves under the medallion, resting on the band
  const foot=leaf(200,196,-150,.6)+leaf(200,196,-30,.6)+`<path d="M200,182 L206,196 L200,204 L194,196Z" fill="url(#g)" stroke="${D}" stroke-width=".7"/>`;
  return `<svg class="orn" viewBox="0 0 400 236" xmlns="http://www.w3.org/2000/svg"><defs>${GOLD}</defs>
  ${band}<g>${half}</g><g transform="translate(400 0) scale(-1 1)">${half}</g>${foot}${crest}${med}</svg>`;
}

const ORN=ornament(),cell=`<div class="cell"><div class="txt"><span>${TEXT.toUpperCase()}</span></div>${ORN}</div>`;
const html=`<!DOCTYPE html><html><head><style>
@font-face{font-family:L;src:url(data:font/ttf;base64,${font});font-weight:100 900}
@page{size:11in 8.5in;margin:0}
*{margin:0;padding:0;box-sizing:border-box}
.page{width:11in;height:8.5in;display:grid;grid-template-columns:repeat(${COLS},${CW}in);grid-template-rows:repeat(${ROWS},${CH}in);overflow:hidden}
.cell{display:flex;flex-direction:column;align-items:center;padding:${PAD}in;border:0.5px dashed #bbb}
.txt{flex:1;display:flex;align-items:center;justify-content:center;width:100%;min-height:0}
.txt span{font-family:L;font-weight:400;letter-spacing:.04em;line-height:1.1;white-space:nowrap;display:inline-block}
.orn{width:100%;height:auto;display:block;flex:none}
</style></head><body><div class="page">${cell.repeat(COLS*ROWS)}</div></body></html>`;
(async()=>{
  const b=await chromium.launch(),p=await b.newPage({viewport:{width:1056,height:816}});
  await p.setContent(html);await p.evaluate(()=>document.fonts.ready);
  await p.evaluate(()=>{for(const t of document.querySelectorAll('.txt')){const s=t.querySelector('span');let fs=400;
    const ok=()=>{s.style.fontSize=fs+'pt';return s.offsetWidth<=t.clientWidth&&s.offsetHeight<=t.clientHeight*.9};while(fs>10&&!ok())fs--}});
  // rainbow outline text as vector paths (as in make_labels.cjs)
  await p.addScriptTag({path:require.resolve('opentype.js/dist/opentype.min.js')});
  await p.evaluate(async(b64)=>{const buf=Uint8Array.from(atob(b64),c=>c.charCodeAt(0)).buffer,font=opentype.parse(buf);let k=0;const NS='http://www.w3.org/2000/svg';
    const RB=['#d93a37','#d9821a','#b89400','#1f9a6a','#1b8fc0','#5638d6'];
    for(const s of document.querySelectorAll('.txt span')){const cs=getComputedStyle(s),px=parseFloat(cs.fontSize),sp=parseFloat(cs.letterSpacing)||0,sc=px/font.unitsPerEm;
      const t=s.innerText,w=s.offsetWidth,h=s.offsetHeight,capH=font.tables.os2.sCapHeight*sc;let d='';
      const gl=font.stringToGlyphs(t);let tw=0;gl.forEach((g,j)=>{tw+=g.advanceWidth*sc+(j<gl.length-1?sp+font.getKerningValue(g,gl[j+1])*sc:0)});
      let x=(w-tw)/2;const y=h/2+capH/2;gl.forEach((g,j)=>{d+=g.getPath(x,y,px).toPathData(2);x+=g.advanceWidth*sc+sp+(j<gl.length-1?font.getKerningValue(g,gl[j+1])*sc:0)});
      const id='rb'+(k++),svg=document.createElementNS(NS,'svg');svg.setAttribute('width',w);svg.setAttribute('height',h);svg.setAttribute('viewBox',`0 0 ${w} ${h}`);svg.style.display='block';
      svg.innerHTML=`<defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" x2="${w}" y1="0" y2="0">`+RB.map((c,i)=>`<stop offset="${i/5}" stop-color="${c}"/>`).join('')+`</linearGradient></defs><path d="${d}" fill="url(#${id})"/>`;
      s.replaceWith(svg)}},font);
  await p.pdf({path:outF,width:'11in',height:'8.5in',printBackground:true,margin:{top:0,right:0,bottom:0,left:0}});
  await p.screenshot({path:outF.replace(/\.pdf$/,'.png'),clip:{x:0,y:0,width:1056,height:816}});
  await b.close();console.log(COLS*ROWS,'labels ->',outF);
})();
