'use strict';
// Notifications only. Navigation and dashboard requests go directly to the site.
const CACHE='final-mile-web-alerts-v1';
const openKey=new URL('./.fm-notification-open',self.registration.scope).href;
const messages={
  morningStart:['Good morning!','Please tap Start Day when you arrive at the warehouse.'],
  managerMessage:['Manager message','Open Final Mile to read the message.'],
  assignment:['New route assignment','Open My Day to review and confirm.'],
  update:['Your assignment changed','Open My Day to see what changed.'],
  response:['Crew response','Open My Team to review the response.'],
  declined:['Can’t make it','An assignment was declined. Open My Team to arrange coverage.'],
  teamPublished:['Team assignments published','Open My Team to see your assignments.'],
  teamPending:['Still awaiting confirmation','Open My Team to see who hasn’t replied.'],
  decision:['Replacement update','Open My Team to review the decision.'],
  problemSeen:['Dispatch replied','Open My Day to read the reply.'],
  statementReady:['Company settlement ready','Open Final Mile to view your company’s weekly statement.'],
  payReady:['Weekly pay is ready','Open Final Mile to review Friday pay.'],
  payReminder:['Payment reminder','Open Final Mile to review outstanding payments.'],
  test:['Final Mile test','Notifications are working on this device.']
};
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
// A report is evidence from this push subscription only. Never send receipt
// capabilities to an open tab or derive a tap from navigation to My Day.
async function reportAssignment(p,action){
  const proof=p?.[action];
  if(!['assignment','update'].includes(p?.kind)||p.destination!=='day'||
      ![proof,p.eventId].every(x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)))return;
  try{
    const sub=await self.registration.pushManager.getSubscription();
    if(!sub)return;
    const key=new TextEncoder().encode(JSON.stringify(['apple',sub.endpoint]));
    const device=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',key)),
      b=>b.toString(16).padStart(2,'0')).join('');
    const mobile=/iPhone|iPod|Android.*Mobile/i.test(self.navigator.userAgent);
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
    try{
      await fetch('https://us-central1-geodisfmpflu.cloudfunctions.net/crewRecordAlert',{
        method:'POST',credentials:'omit',redirect:'error',signal:controller.signal,
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({data:{device,eventId:p.eventId,proof,action,mobile}})
      });
    }finally{clearTimeout(timer);}
  }catch{/* A missing receipt leaves delivery unconfirmed. */}
}
self.addEventListener('push',event=>{
  let p;
  try{p=event.data.json();}catch{}
  if(p?.v!==1||!Object.hasOwn(messages,p.kind)||!/^[a-f0-9]{64}$/.test(p.binding||''))p={};
  // Keep the assignment destination on older Home Screen installations as well.
  const [title,fallback]=p.kind==='morningStart' && typeof p.title==='string' && typeof p.body==='string'
    ? [p.title.slice(0,60),p.body.slice(0,350)]
    : p.kind==='assignment' && p.reminder===true
    ? ['Assignment reminder','Open My Day to confirm or decline your route.']
    : messages[p.kind]||['Final Mile','Open the app to see your update.'];
  const count=(n,label)=>n+' '+label+(n===1?'':'s');
  const c=p.counts, date=/^\d{4}-\d\d-\d\d$/.test(p.dateKey)?p.dateKey+' · ':'';
  let body=p.kind==='managerMessage'&&typeof p.message==='string'?p.message.slice(0,500):fallback;
  if(c && [c.routes,c.drivers,c.helpers,c.waiting].every(n=>Number.isSafeInteger(n)&&n>=0)){
    if(p.kind==='teamPublished')body=date+[count(c.routes,'route'),count(c.drivers,'driver'),count(c.helpers,'helper')].join(', ');
    if(p.kind==='teamPending')body=date+c.waiting+(c.waiting===1?' reply':' replies')+' pending. Call the crew members who haven’t confirmed.';
  }
  const {dispatchName,dispatchTime,received,...navigation}=p;
  if(p.kind==='problemSeen' && typeof dispatchName==='string' && dispatchName && typeof dispatchTime==='string' && dispatchTime){
    body='Dispatch · '+dispatchName+' · '+dispatchTime+'\nOpen My Day to read the reply.';
  }
  if(p.kind==='statementReady'){
    event.waitUntil((async()=>{
      const pages=await self.clients.matchAll({type:'window'});
      for(const page of pages)if(page.url.startsWith(self.registration.scope))page.postMessage({type:'fm-statement-refresh'});
    })().catch(()=>{}));
  }
  // Apple requires a visible notification on every delivery, including foreground use.
  event.waitUntil(self.registration.showNotification(title,{
    body,icon:new URL('./app-icons/icon-192.png?v=route2',self.registration.scope).href,
    tag:'fm-'+String(p.eventId||'update').slice(0,72),data:p.kind==='managerMessage'?{v:p.v,kind:p.kind,binding:p.binding,dateKey:p.dateKey,eventId:p.eventId,destination:p.destination,routeKey:p.routeKey}:navigation
  }).then(()=>reportAssignment(p,'received')));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  const {opened,...p}=event.notification.data||{};
  event.waitUntil(reportAssignment({...p,opened},'opened'));
  event.waitUntil((async()=>{
    const scope=new URL(self.registration.scope);
    if(p?.binding && ['day','team','pay','statement'].includes(p.destination)){
      try{
        const cache=await caches.open(CACHE);
        await cache.put(openKey,new Response(JSON.stringify({...p,clickedAt:Date.now()})));
      }catch{}
    }
    const home=new URL('index.html',scope);
    const pages=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const page=pages.find(c=>{
      const url=new URL(c.url);
      return url.origin===scope.origin && [scope.pathname,home.pathname].includes(url.pathname);
    });
    if(page){
      try{
        await page.focus();
        page.postMessage({type:'fm-notice-click'});
        return;
      }catch{}
    }
    await self.clients.openWindow(home.href);
  })());
});
