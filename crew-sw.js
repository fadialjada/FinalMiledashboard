'use strict';
// Notifications only. Navigation and dashboard requests go directly to the site.
const CACHE='final-mile-web-alerts-v1';
const openKey=new URL('./.fm-notification-open',self.registration.scope).href;
const messages={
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
self.addEventListener('push',event=>{
  let p;
  try{p=event.data.json();}catch{}
  if(p?.v!==1||!Object.hasOwn(messages,p.kind)||!/^[a-f0-9]{64}$/.test(p.binding||''))p={};
  const [title,fallback]=messages[p.kind]||['Final Mile','Open the app to see your update.'];
  const count=(n,label)=>n+' '+label+(n===1?'':'s');
  const c=p.counts, date=/^\d{4}-\d\d-\d\d$/.test(p.dateKey)?p.dateKey+' · ':'';
  let body=p.kind==='managerMessage'&&typeof p.message==='string'?p.message.slice(0,500):fallback;
  if(c && [c.routes,c.drivers,c.helpers,c.waiting].every(n=>Number.isSafeInteger(n)&&n>=0)){
    if(p.kind==='teamPublished')body=date+[count(c.routes,'route'),count(c.drivers,'driver'),count(c.helpers,'helper')].join(', ');
    if(p.kind==='teamPending')body=date+c.waiting+(c.waiting===1?' reply':' replies')+' pending. Call the crew members who haven’t confirmed.';
  }
  const {dispatchName,dispatchTime,...navigation}=p;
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
  }));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  const p=event.notification.data;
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
