const fs=require('fs');
const h=fs.readFileSync('b2.html','utf8'); const js=h.match(/<script>([\s\S]*)<\/script>/)[1];
for (const q of ['','?screen=home&tab=practice&open=islam','?screen=home&tab=train&open=islam','?screen=live','?screen=live&turns=15','?screen=timeout','?screen=coaching','?screen=home&left=0&tab=practice&open=islam']) {
  const els={}; const document={getElementById:(id)=>els[id]??=({innerHTML:'',textContent:'',hidden:true}),addEventListener(){}};
  const api=new Function('document','location','URLSearchParams',js+';render();return {state};')(document,{search:q},URLSearchParams);
  const html=els.app.innerHTML; const text=html.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');
  console.log((q||'(first)').padEnd(45), text.slice(0,150));
}
