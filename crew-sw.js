'use strict';
// Notifications only. Navigation and dashboard requests go directly to the site.
const CACHE='final-mile-web-alerts-v1';
const openKey=new URL('./.fm-notification-open',self.registration.scope).href;
const messages={
  assignment:['New route assignment','Open My Day to review and confirm.'],
  update:['Your assignment changed','Open My Day to see what changed.'],
  response:['Crew response','Open My Team to review the response.'],
  decision:['Replacement update','Open My Team to review the decision.'],
  problemSeen:['Dispatch replied','Open My Day to read the reply.'],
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
  const [title,body]=messages[p.kind]||['Final Mile','Open the app to see your update.'];
  // Apple requires a visible notification on every delivery, including foreground use.
  event.waitUntil(self.registration.showNotification(title,{
    body,icon:new URL('./app-icons/icon-192.png',self.registration.scope).href,
    tag:'fm-'+String(p.eventId||'update').slice(0,72),data:p
  }));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  const p=event.notification.data;
  event.waitUntil((async()=>{
    const scope=new URL(self.registration.scope);
    if(p?.binding && ['day','team','pay'].includes(p.destination)){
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
