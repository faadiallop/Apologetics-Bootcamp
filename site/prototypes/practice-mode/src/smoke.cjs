const fs=require('fs');
for (const v of ['a','b','c']) for (const q of ['','?left=0','?tab=practice','?page=topic']) {
  const h=fs.readFileSync(v+'.html','utf8'); const js=h.match(/<script>([\s\S]*)<\/script>/)[1];
  const els={}; const handlers={};
  const document={getElementById:(id)=>els[id]??=({id,innerHTML:'',hidden:true,textContent:''}),addEventListener:(t,f)=>(handlers[t]??=[]).push(f)};
  const location={search:q};
  const f=new Function('document','location','URLSearchParams',js+';return {state,start,render};');
  const api=f(document,location,URLSearchParams);
  const before=api.state.left; api.start('practice','islam','any');
  if (!els.app.innerHTML.includes('Boot camp') && !els.app.innerHTML.includes('Practice')) throw new Error(v+q+' empty');
  console.log(v,q||'-','left',before,'->',api.state.left,'note:',(els.note||{textContent:''}).textContent.slice(0,80), 'locked:', els.app.innerHTML.includes('opens at 12:00 AM'));
}
