// Usage: node make_pickcard.cjs
// NFL weekly pick card, black and white, two 5.5 x 8.5 in cards per US Letter landscape page with a center cut line.
// Edit WEEK, GAMES and MONDAY for a new week.
const path=require('path'),{chromium}=require('playwright');
const WEEK=15;
const GAMES=[ // [away, home]
  ['Seattle','Philadelphia'],['Chicago','Buffalo'],['Miami','Green Bay'],['Indiana','Tennessee'],
  ['Cleveland','N.Y. Giants'],['Baltimore','Pittsburgh'],['N. Orleans','Tampa Bay'],['Atlanta','Washington'],
  ['Cincinnati','Carolina'],['Jacksonville','Houston'],['N.Y. Jets','Arizona'],['Denver','L.V. Raiders'],
  ['Dallas','L.A. Rams'],['Detroit','Minnesota'],
];
const MONDAY=[['N. England','Kansas City']]; // Monday night game(s), under the M / N row
const row=([a,h])=>`<tr><td class="t">${a}</td><td></td><td></td><td class="t">${h}</td></tr>`;
const card=`<div class="card">
  <div class="top"><span>NFL Week ${WEEK}</span><span>Name <i class="blank w2"></i></span></div>
  <table>
    <colgroup><col style="width:37%"><col style="width:13%"><col style="width:13%"><col style="width:37%"></colgroup>
    <tr class="hd"><td>Away</td><td>P</td><td>P</td><td>Home</td></tr>
    ${GAMES.map(row).join('')}
    <tr class="mn"><td></td><td>M</td><td>N</td><td></td></tr>
    ${MONDAY.map(row).join('')}
  </table>
  <div class="foot"><div>3 Combo Only<br>Use 1-${GAMES.length+MONDAY.length}</div><div>Tie Breaker <i class="blank w1"></i></div></div>
</div>`;
const html=`<!DOCTYPE html><html><head><style>
@page{size:11in 8.5in;margin:0}
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:Carlito,Calibri,'Liberation Sans',Arial,sans-serif;font-weight:700;color:#111}
.page{width:11in;height:8.5in;display:flex}
.card{width:5.5in;height:8.5in;padding:.45in .5in;display:flex;flex-direction:column}
.card+.card{border-left:.5px dashed #999}
.top{display:flex;justify-content:space-between;align-items:flex-end;font-size:9.5pt;margin-bottom:3pt}
.blank{display:inline-block;border-bottom:1px solid #111;height:1em;vertical-align:baseline}
.w2{width:1.1in}.w1{width:.75in}
table{width:100%;border-collapse:collapse;table-layout:fixed;border:2px solid #111}
td{border:1.5px solid #111;text-align:center;height:.37in;font-size:15pt;white-space:nowrap;overflow:hidden}
tr.hd td{height:.2in;font-size:7.5pt;border-bottom:2px solid #111}
tr.mn td{font-size:15pt;border-top:2px solid #111;border-bottom:2px solid #111}
.foot{display:flex;justify-content:space-between;align-items:flex-start;font-size:9.5pt;margin-top:5pt;line-height:1.5}
</style></head><body><div class="page">${card}${card}</div></body></html>`;
(async()=>{
  const b=await chromium.launch(),p=await b.newPage({viewport:{width:1056,height:816}});
  await p.setContent(html);await p.evaluate(()=>document.fonts.ready);
  const out=path.join(__dirname,`nfl_week${WEEK}_pick_cards.pdf`);
  await p.pdf({path:out,width:'11in',height:'8.5in',printBackground:true,margin:{top:0,right:0,bottom:0,left:0}});
  await p.screenshot({path:out.replace(/\.pdf$/,'.png')});
  await b.close();console.log('->',out);
})();
