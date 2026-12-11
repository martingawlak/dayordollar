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
// Each label gets its own gold vine, generated from its name: same size, palette, symmetry and
// building blocks (stem, leaves, tendrils, blossoms, berries, center rosette), different arrangement.
const rng=str=>{let h=1779033703^str.length;for(const c of str)h=Math.imul(h^c.charCodeAt(0),3432918353),h=h<<13|h>>>19;
  return ()=>{h=Math.imul(h^h>>>16,2246822507);h=Math.imul(h^h>>>13,3266489909);return((h^=h>>>16)>>>0)/4294967296}};
let vineN=0;
const VINE=name=>{const R=rng(name),r=(a,b)=>a+R()*(b-a),ri=(a,b)=>Math.floor(r(a,b+1)),f=n=>n.toFixed(1),id='g'+(vineN++);
  const leaf=(x,y,ang,sc)=>`<g transform="translate(${f(x)} ${f(y)}) rotate(${f(ang)}) scale(${sc.toFixed(2)})"><path d="M0,0 C5,-7 15,-8 21,0 C15,8 5,7 0,0Z" fill="url(#${id})"/><path d="M1,0 L18,0" stroke="#6b4e12" stroke-width=".7"/></g>`;
  const flower=(x,y,rad,n,rot)=>{let o='';for(let i=0;i<n;i++){const a=rot+i*360/n,px=x+Math.cos(a*Math.PI/180)*rad,py=y+Math.sin(a*Math.PI/180)*rad;
      o+=`<ellipse cx="${f(px)}" cy="${f(py)}" rx="${f(rad*.78)}" ry="${f(rad*.46)}" transform="rotate(${f(a)} ${f(px)} ${f(py)})" fill="url(#${id})" stroke="#6b4e12" stroke-width=".5"/>`}
    return o+`<circle cx="${f(x)}" cy="${f(y)}" r="${f(rad*.55)}" fill="#6b4e12"/><circle cx="${f(x)}" cy="${f(y)}" r="${f(rad*.3)}" fill="#f3dc8a"/>`};
  const spiral=(x,y,dir,size,turns)=>{let d=`M${f(x)},${f(y)}`;const steps=24;for(let i=1;i<=steps;i++){const t=i/steps,ang=t*turns*Math.PI*2,rr=size*(1-t*.8);
      d+=` L${f(x+Math.sin(ang)*rr)},${f(y-dir*(rr-Math.cos(ang)*rr))}`}return d};
  // stem: a wave from the center out to the tip
  const A=r(8,18),waves=r(.8,1.6),ph=r(-.6,.6),x0=212,x1=r(352,366),Y=x=>40+A*Math.sin(ph+(x-x0)/(x1-x0)*waves*Math.PI*2)*Math.min(1,(x-x0)/25);
  const dY=x=>(Y(x+.5)-Y(x-.5));
  let stem=`M${x0},${f(Y(x0))}`;for(let x=x0+3;x<=x1;x+=3)stem+=` L${x},${f(Y(x))}`;
  const curlDir=R()<.5?1:-1,curlS=r(9,13),ex=x1,ey=Y(x1);
  let body=`<path d="${stem}" fill="none" stroke="url(#${id})" stroke-width="${f(r(2.6,3.4))}" stroke-linecap="round" stroke-linejoin="round"/>`;
  body+=`<path d="${spiral(ex,ey,curlDir,curlS,r(1.1,1.5))}" fill="none" stroke="url(#${id})" stroke-width="2.4" stroke-linecap="round"/>`;
  const blooms=[[ex+r(4,8),ey-curlDir*curlS*r(.8,1.1)]];
  // tendrils
  const nt=ri(1,3);for(let i=0;i<nt;i++){const tx=x0+30+(x1-x0-50)*(i+r(.1,.9))/nt,ty=Y(tx),dir=(i%2?1:-1)*(R()<.5?1:-1),sz=r(6,10);
    body+=`<path d="${spiral(tx,ty,dir,sz,r(.9,1.4))}" fill="none" stroke="url(#${id})" stroke-width="1.6" stroke-linecap="round"/>`;if(R()<.6)blooms.push([tx+sz*.3,ty-dir*sz*1.5])}
  // leaves alternate sides, following the stem
  const nl=ri(4,7);for(let i=0;i<nl;i++){const lx=x0+14+(x1-x0-24)*(i+r(.2,.8))/nl,side=i%2?1:-1,ang=Math.atan(dY(lx))*180/Math.PI+side*r(30,55);
    body+=leaf(lx,Y(lx),ang,r(.6,.95))}
  const petals=ri(4,6),pr=r(2.4,3.4),prot=r(0,72);blooms.forEach(([x,y])=>body+=flower(x,y,pr,petals,prot));
  const nb=ri(0,4);for(let i=0;i<nb;i++){const bx=r(x0+15,x1),by=Y(bx)+(R()<.5?1:-1)*r(9,14);body+=`<circle cx="${f(bx)}" cy="${f(by)}" r="${f(r(1.3,2.1))}" fill="url(#${id})"/>`}
  // center rosette
  const cp=ri(5,8),cr=r(6,7.5),crot=r(0,45),cy=Y(x0);
  const center=(R()<.5?leaf(200,cy-cr*1.2,-90,r(.6,.85))+leaf(200,cy+cr*1.2,90,r(.6,.85)):leaf(200-cr*.9,cy-cr*.9,-125,.6)+leaf(200+cr*.9,cy-cr*.9,-55,.6))+flower(200,cy,cr,cp,crot);
  return `<svg class="vine" viewBox="0 0 400 80" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3dc8a"/><stop offset=".45" stop-color="#c9a13b"/><stop offset=".7" stop-color="#9c7424"/><stop offset="1" stop-color="#d8b552"/></linearGradient></defs>
  <g>${body}</g><g transform="translate(400 0) scale(-1 1)">${body}</g>${center}</svg>`};
const esc=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;');
let pages='';
for(let i=0;i<names.length;i+=8){
  const cells=Array.from({length:8},(_,j)=>names[i+j]);
  pages+='<div class="page">'+cells.map(n=>`<div class="cell">${n?'<div class="inner"><span>'+lines(n).map(esc).join('<br>')+'</span>'+VINE(n)+'</div>':''}</div>`).join('')+'</div>';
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
