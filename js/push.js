/* FGBF notification preference panel — the SDK is loaded only on explicit interaction. */
(function () {
  'use strict';
  const KEY = 'fgbf-push-device-v1';
  let sdk = null, loading = false, message = '', testOnly = false, mounted = null, auth = null, endpoint = '';
  const local = () => { try { return JSON.parse(localStorage.getItem(KEY)||'null'); } catch (_) { return null; } };
  const save = x => { try { if(x)localStorage.setItem(KEY,JSON.stringify(x)); else localStorage.removeItem(KEY); } catch (_) {} };
  const currentOwner = () => { const o=auth && auth(); return o && o.ready && o.until>Date.now() ? o:null; };
  const ios = () => /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1);
  const standalone = () => !!navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  const permission = () => typeof Notification==='undefined'?'unsupported':Notification.permission;
  // The new look preview (?look=new) words this card as the mockup does.
  const newLook = () => !!document.documentElement?.classList.contains('look-new');
  function render() {
    const el=mounted;
    if (!el || !el.isConnected) return;
    const o=currentOwner(), prior=local(), denied=permission()==='denied', fresh=newLook();
    const active=sdk ? sdk.User.PushSubscription.optedIn && prior && sdk.User.PushSubscription.id===prior.id : prior && permission()==='granted';
    el.innerHTML='<div class="mhead"><h3>'+(fresh?'Phone alerts':'Push notifications')+'</h3><span data-push-status class="sub"></span></div>'+
      '<p class="fine">New chat messages, plus game day (once a day, as your starters first play), lineup, trade, waiver, roster and weekly-result alerts. No map-by-map pings. OneSignal delivers notifications to this device; sensitive league details stay inside FGBF.</p>'+
      '<p class="fine" data-push-note></p><div data-push-actions class="push-actions"></div><p role="status" class="fine" data-push-message></p>';
    const status=el.querySelector('[data-push-status]'), note=el.querySelector('[data-push-note]'), actions=el.querySelector('[data-push-actions]');
    status.textContent=loading?'Working…':active?(fresh?'On for this device':'On'):denied?'Blocked by browser':fresh?'Off on this device':'Off';
    el.querySelector('[data-push-message]').textContent=message;
    function button(label, fn) {const b=document.createElement('button');b.type='button';b.className='btn push-button';b.textContent=label;b.disabled=loading;if(fn===enable||(fn===prepare&&!active))b.dataset.primary='';b.addEventListener('click',fn);actions.append(b);}
    if(ios()&&!standalone()) {note.textContent='On iPhone or iPad (iOS 16.4+), add FGBF to your Home Screen from Safari, then open the installed app and enable notifications there.';return;}
    if(denied) {note.textContent='Notifications are blocked. Use your browser or device notification settings to allow FGBF again.';}
    else if(active) {note.textContent='Alerts are on for '+String(prior.team).toUpperCase()+' on this device and stay on when you close the app. You do not need to turn them on again.';}
    else if(!o) {note.textContent='Sign in with your league PIN first to connect this device to your team.';const a=document.createElement('a');a.href='#signin';a.textContent='Sign in';actions.append(a);}
    else {note.textContent=testOnly?'Commissioner test mode (AR only).':'Enabling links this device to '+o.team.toUpperCase()+'. You can turn alerts off any time.';}
    // New look: a browser that has blocked alerts gets the setting to change, not a set-up button that can do nothing.
    if(!sdk && (o||prior) && !(fresh && denied && !prior)) button(active?'Turn off or change':fresh?'Set up phone alerts':'Set up notifications',prepare);
    if(sdk && o && !denied && (!active || prior.team!==o.team)) button('Enable notifications',enable);
    if(sdk && (prior||sdk.User.PushSubscription.optedIn)) button('Turn off notifications',disable);
  }
  async function request(url, options) {
    const ctl=new AbortController(), timer=setTimeout(()=>ctl.abort(),20000);
    try {const r=await fetch(url,{...options,signal:ctl.signal,cache:'no-store'});if(!r.ok)throw Error('Notification service unavailable.');return await r.json();}
    finally{clearTimeout(timer);}
  }
  async function prepare() {
    if(loading||sdk)return;loading=true;message='Connecting notification service…';render();
    try {
      const u=new URL(endpoint);u.searchParams.set('pushConfig','1');const config=await request(u);
      if(!config.available||!config.appId)throw Error('Notifications are not active yet. Ask the commissioner.');
      testOnly=!!config.testOnly;
      if(testOnly && currentOwner()?.team!=='ar' && !local())throw Error('Notifications are in commissioner testing.');
      // Separate, stable subdirectory scope prevents conflict with the existing FGBF offline worker.
      const dir=new URL('push/onesignal/',document.baseURI).pathname;
      sdk=await new Promise((resolve,reject)=>{
        const wait=setTimeout(()=>reject(Error('OneSignal did not load. Reload and try again.')),20000);
        window.OneSignalDeferred=window.OneSignalDeferred||[];
        window.OneSignalDeferred.push(async os=>{
          try {
            await os.init({appId:config.appId,serviceWorkerPath:dir.slice(1)+'OneSignalSDKWorker.js',
              serviceWorkerParam:{scope:dir},autoResubscribe:false,notifyButton:{enable:false},
              welcomeNotification:{disable:true},promptOptions:{slidedown:{prompts:[{type:'push',autoPrompt:false}]}}});
            clearTimeout(wait);resolve(os);
          }catch(e){clearTimeout(wait);reject(Error('Could not initialize notifications. Reload and try again.'));}
        });
        const script=document.createElement('script');script.src='https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js';script.async=true;
        script.onerror=()=>{clearTimeout(wait);reject(Error('Notification SDK unavailable. Reload and try again.'));};
        document.head.append(script);
      });
      if(!sdk.Notifications.isPushSupported())throw Error('This browser does not support web push. Try Safari Home Screen or Chrome.');
      sdk.User.PushSubscription.addEventListener('change',render);
      sdk.Notifications.addEventListener('permissionChange',render);
      const before=local(); let on=false;
      // Just after loading, the SDK can take a moment to report a device that is already enrolled.
      if(before && permission()==='granted') for(let i=0;i<20&&!on;i++){
        const sub=sdk.User.PushSubscription; on=sub.optedIn&&sub.id===before.id;
        if(!on) await new Promise(r=>setTimeout(r,250));
      }
      message=on?'Alerts are already on.':'Ready. Tap Enable notifications to allow alerts.';
    }catch(e){message=e.message||'Notification setup failed.';}finally{loading=false;render();}
  }
  async function waitForSubscription(on) {
    for(let i=0;i<80;i++){
      const sub=sdk.User.PushSubscription;
      if(on ? sub.optedIn && sub.id : !sub.optedIn) return sub.id;
      await new Promise(r=>setTimeout(r,250));
    }
    throw Error(on?'Subscription did not finish. Check notification permission and try again.':'Could not confirm opt-out. Disable FGBF notifications in device settings.');
  }
  async function enroll(o,id,action) {
    const result=await request(endpoint,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},
      body:JSON.stringify({action,team:o.team,session:o.token,subscriptionId:id})});
    if(!result.ok || result.registered!==(action==='push_register'))throw Error(result.error||'Device registration was not confirmed.');
  }
  async function enable() {
    const o=currentOwner();if(!o||!sdk||loading)return;
    loading=true;message='Waiting for notification permission…';render();
    try {
      // Called synchronously from the user's actual tap, before any await (required by iOS).
      if(permission()!=='granted') await sdk.Notifications.requestPermission();
      if(permission()!=='granted')throw Error('Notification permission was not granted.');
      await sdk.User.PushSubscription.optIn();
      const id=await waitForSubscription(true);
      if(currentOwner()!==o)throw Error('Sign-in ended. Sign in again and retry.');
      await enroll(o,id,'push_register');
      save({id,team:o.team});
      message='Notifications enabled on this device. Delivery still depends on your phone or browser settings.';
    }catch(e){message=e.message||'Could not enable alerts.';try{await sdk.User.PushSubscription.optOut();}catch(_){}save(null);}
    finally{loading=false;render();}
  }
  async function disable() {
    if(loading||!sdk)return;loading=true;message='Turning notifications off…';render();
    const prior=local(), o=currentOwner(), id=sdk.User.PushSubscription.id||prior?.id;
    try {await sdk.User.PushSubscription.optOut();await waitForSubscription(false);save(null);message='Notifications are off on this device.';
      if(o&&prior?.team===o.team&&id){try{await enroll(o,id,'push_unregister');}catch(_){message+=' Device opt-out is confirmed; server cleanup can be retried later.';}}
    }catch(e){message=e.message||'Could not confirm notification opt-out.';}finally{loading=false;render();}
  }
  window.FGBFPush={enrolledFor(team){const prior=local();return prior?.team===team && permission()==='granted';},mount(el,getOwner,url){mounted=el;auth=getOwner;endpoint=url;render();}};
})();
