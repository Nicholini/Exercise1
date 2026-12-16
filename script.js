(() => {
  'use strict';
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const overlay = document.getElementById('overlay');
  const title = document.getElementById('overlayTitle');
  const message = document.getElementById('overlayText');
  const startButton = document.getElementById('startButton');
  const pauseButton = document.getElementById('pauseButton');
  const soundButton = document.getElementById('soundButton');
  const scoreEl = document.getElementById('score');
  const timerEl = document.getElementById('timer');
  const missesEl = document.getElementById('misses');
  const statusEl = document.getElementById('status');
  const comboEl = document.getElementById('combo');
  const types = [
    {skin:'#f65b62',inner:'#ffb3a1'}, {skin:'#ffad3d',inner:'#ffe29b'},
    {skin:'#f8db51',inner:'#fff2a8'}, {skin:'#8cdb73',inner:'#d7f4a2'},
    {skin:'#f279b8',inner:'#ffc3dd'}, {skin:'#63c6e5',inner:'#c5f3ff'}
  ];
  const rand = (a,b) => a+Math.random()*(b-a);
  const clamp = (n,a,b) => Math.max(a,Math.min(b,n));
  let w=0,h=0,objects=[],halves=[],particles=[],slashes=[],trail=[];
  let score=0,misses=0,timeLeft=60,elapsed=0,spawnTimer=0,comboTime=0;
  let state='ready',dragging=false,pointerId=null,swipeHits=0,lastPoint=null,lastTime=0;
  let muted=false,audio=null,lastBombTime=-100;

  function resize(){
    const box=canvas.getBoundingClientRect(),oldW=w||box.width,oldH=h||box.height;
    w=box.width;h=box.height;
    const dpr=Math.min(window.devicePixelRatio||1,2);
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
    ctx.setTransform(dpr,0,0,dpr,0,0);
    for(const o of [...objects,...halves,...particles]){o.x*=w/oldW;o.y*=h/oldH;}
    trail.forEach(p=>{p.x*=w/oldW;p.y*=h/oldH;});
    if(lastPoint){lastPoint.x*=w/oldW;lastPoint.y*=h/oldH;}
  }
  function stats(){scoreEl.textContent=score;timerEl.textContent=Math.ceil(timeLeft);missesEl.textContent=`${misses} / 5`;}
  function audioReady(){
    if(muted)return;
    try{
      const AudioContext=window.AudioContext||window.webkitAudioContext;
      if(!AudioContext)return;
      if(!audio)audio=new AudioContext();
      if(audio.state==='suspended')audio.resume().catch(()=>{});
    }catch(_){/* Game remains playable when audio is unavailable. */}
  }
  function tone(frequency,duration,type='sine',volume=.08,slide=1){
    if(muted||!audio||audio.state!=='running')return;
    try{
      const now=audio.currentTime,osc=audio.createOscillator(),gain=audio.createGain();
      osc.type=type;osc.frequency.setValueAtTime(frequency,now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20,frequency*slide),now+duration);
      gain.gain.setValueAtTime(volume,now);
      gain.gain.exponentialRampToValueAtTime(.001,now+duration);
      osc.connect(gain);gain.connect(audio.destination);osc.start(now);osc.stop(now+duration+.01);
    }catch(_){/* Ignore audio device errors. */}
  }
  function sliceSound(){tone(rand(460,690),.13,'triangle',.085,1.65);}
  function boomSound(){tone(145,.55,'sawtooth',.19,.16);tone(67,.6,'triangle',.17,.38);}
  function showOverlay(heading,body,action){title.textContent=heading;message.innerHTML=body;startButton.textContent=action;overlay.classList.remove('hidden');}
  function resetSwipe(){dragging=false;pointerId=null;lastPoint=null;swipeHits=0;trail=[];}
  function start(){
    objects=[];halves=[];particles=[];slashes=[];trail=[];
    score=0;misses=0;timeLeft=60;elapsed=0;spawnTimer=.45;lastBombTime=-100;comboTime=0;
    resetSwipe();state='playing';statusEl.textContent='PLAYING';comboEl.textContent='';
    overlay.classList.add('hidden');pauseButton.disabled=false;pauseButton.textContent='Ⅱ PAUSE';
    stats();lastTime=performance.now();audioReady();
  }
  function finish(reason){
    if(state!=='playing')return;
    state='over';resetSwipe();pauseButton.disabled=true;statusEl.textContent='GAME OVER';
    comboEl.textContent='';
    showOverlay('Game Over',`${reason}<br><strong>Final score: ${score}</strong>`,'PLAY AGAIN →');
  }
  function pause(){
    if(state==='playing'){
      state='paused';resetSwipe();statusEl.textContent='PAUSED';pauseButton.textContent='▶ RESUME';
      showOverlay('Paused','Your time is frozen. Ready to continue?','RESUME →');
    }else if(state==='paused'){
      state='playing';statusEl.textContent='PLAYING';pauseButton.textContent='Ⅱ PAUSE';
      overlay.classList.add('hidden');lastTime=performance.now();audioReady();
    }
  }
  function spawn(){
    const progress=elapsed/60;
    const bombAllowed=elapsed>5&&elapsed-lastBombTime>5;
    const bomb=bombAllowed&&Math.random()<(.10+.10*progress);
    const r=bomb?25:rand(20,29),margin=r+22;
    let x=rand(margin,Math.max(margin+1,w-margin));
    // Keep simultaneous launches apart so bombs do not hide behind fruit.
    for(let attempt=0;attempt<12;attempt++){
      if(objects.every(o=>Math.abs(o.x-x)>o.r+r+35||o.y<h-105))break;
      x=rand(margin,Math.max(margin+1,w-margin));
    }
    const speed=Math.sqrt(2*790*Math.max(150,h*.68));
    objects.push({x,y:h+r+8,vx:rand(-90,90)+(w/2-x)*.11,vy:-speed*rand(.98,1.1),r,
      rot:rand(0,Math.PI*2),spin:rand(-2.5,2.5),bomb,kind:types[Math.floor(rand(0,types.length))]});
    if(bomb)lastBombTime=elapsed;
  }
  function particleBurst(o,bomb=false){
    for(let i=0;i<(bomb?32:18);i++){
      const angle=rand(0,Math.PI*2),speed=rand(55,bomb?310:225);
      particles.push({x:o.x,y:o.y,vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed,
        r:rand(2,bomb?7:5),life:rand(.3,.8),max:.8,
        color:bomb?(['#ffce55','#ff663b','#eae7cb'][i%3]):(i%3?o.kind.skin:o.kind.inner)});
    }
  }
  function splitFruit(o){
    for(const side of [-1,1])halves.push({x:o.x,y:o.y,vx:o.vx+side*rand(75,135),vy:o.vy*.28-rand(25,80),
      r:o.r,side,angle:o.rot,spin:side*rand(3,7),life:1.15,kind:o.kind});
    particleBurst(o);
  }
  function slash(x1,y1,x2,y2){slashes.push({x1,y1,x2,y2,life:.18});}
  // Exact line-segment/circle collision: a fast swipe cannot tunnel through a fruit.
  function segmentHit(a,b,o){
    const dx=b.x-a.x,dy=b.y-a.y,den=dx*dx+dy*dy;
    const t=den===0?0:clamp(((o.x-a.x)*dx+(o.y-a.y)*dy)/den,0,1);
    return Math.hypot(o.x-(a.x+t*dx),o.y-(a.y+t*dy))<=o.r+4;
  }
  function sliceBetween(a,b){
    if(state!=='playing'||!dragging)return;
    // Bombs always take precedence if a swipe intersects both bomb and fruit.
    if(objects.some(o=>o.bomb&&segmentHit(a,b,o))){
      const bomb=objects.find(o=>o.bomb&&segmentHit(a,b,o));
      particleBurst(bomb,true);boomSound();slash(a.x,a.y,b.x,b.y);
      finish('💥 You sliced a bomb!');return;
    }
    let hit=false;
    for(let i=objects.length-1;i>=0;i--){
      const o=objects[i];if(o.bomb||!segmentHit(a,b,o))continue;
      objects.splice(i,1);splitFruit(o);swipeHits++;
      const bonus=(swipeHits-1)*5;
      score+=10+bonus;hit=true;comboTime=1.1;
      comboEl.textContent=swipeHits>1?`${swipeHits}× COMBO! +${10+bonus}`:'';
      sliceSound();
    }
    if(hit){slash(a.x,a.y,b.x,b.y);stats();}
  }
  function pos(e){const r=canvas.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top};}
  canvas.addEventListener('pointerdown',e=>{
    if(state!=='playing'||(e.pointerType==='mouse'&&e.button!==0))return;
    audioReady();dragging=true;pointerId=e.pointerId;swipeHits=0;
    try{canvas.setPointerCapture(e.pointerId);}catch(_){}
    lastPoint=pos(e);trail=[{...lastPoint,life:.18}];sliceBetween(lastPoint,lastPoint);
  });
  canvas.addEventListener('pointermove',e=>{
    if(!dragging||state!=='playing'||e.pointerId!==pointerId)return;
    if(e.pointerType==='mouse'&&(e.buttons&1)===0){resetSwipe();return;}
    const next=pos(e);
    // Coalesced pointer events improve precision for fast mouse or pen movement.
    const events=typeof e.getCoalescedEvents==='function'?e.getCoalescedEvents():[];
    for(const event of events){
      const p=pos(event);sliceBetween(lastPoint,p);
      if(state!=='playing')return;
      lastPoint=p;trail.push({...p,life:.18});
    }
    sliceBetween(lastPoint,next);
    if(state!=='playing')return;
    lastPoint=next;trail.push({...next,life:.18});
    if(trail.length>28)trail.splice(0,trail.length-28);
  });
  function release(e){if(e.pointerId===pointerId)resetSwipe();}
  canvas.addEventListener('pointerup',release);canvas.addEventListener('pointercancel',release);
  canvas.addEventListener('lostpointercapture',release);window.addEventListener('blur',resetSwipe);
  startButton.addEventListener('click',()=>{audioReady();if(state==='paused')pause();else start();});
  pauseButton.addEventListener('click',()=>{audioReady();pause();});
  soundButton.addEventListener('click',()=>{
    muted=!muted;soundButton.textContent=muted?'🔇 MUTED':'🔊 SOUND ON';
    soundButton.setAttribute('aria-pressed',String(muted));if(!muted)audioReady();
  });
  window.addEventListener('keydown',e=>{
    if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code))e.preventDefault();
    if(e.repeat)return;
    if(e.code==='Space'){
      audioReady();if(state==='ready'||state==='over')start();else if(state==='paused')pause();
    }else if(e.code==='Escape'&&(state==='playing'||state==='paused'))pause();
  });
  function fruitDrawing(o){
    ctx.save();ctx.translate(o.x,o.y);ctx.rotate(o.rot);
    ctx.shadowColor='#071c1c88';ctx.shadowBlur=13;ctx.shadowOffsetY=6;
    ctx.fillStyle=o.kind.skin;ctx.beginPath();ctx.arc(0,0,o.r,0,Math.PI*2);ctx.fill();
    ctx.shadowColor='transparent';ctx.shadowBlur=0;ctx.shadowOffsetY=0;
    ctx.fillStyle=o.kind.inner;ctx.globalAlpha=.38;ctx.beginPath();ctx.ellipse(-o.r*.27,-o.r*.24,o.r*.42,o.r*.3,-.6,0,Math.PI*2);ctx.fill();ctx.globalAlpha=1;
    ctx.strokeStyle='#fff8d1a0';ctx.lineWidth=2;ctx.beginPath();ctx.arc(0,0,o.r-3,.25,2.4);ctx.stroke();
    ctx.strokeStyle='#71532e';ctx.lineWidth=3;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(0,-o.r+3);ctx.lineTo(2,-o.r-8);ctx.stroke();
    ctx.fillStyle='#7ce18d';ctx.beginPath();ctx.ellipse(9,-o.r-6,10,5,-.55,0,Math.PI*2);ctx.fill();ctx.restore();
  }
  function bombDrawing(o){
    ctx.save();ctx.translate(o.x,o.y);ctx.rotate(o.rot);
    ctx.shadowColor='#ff7c2d';ctx.shadowBlur=14;
    ctx.fillStyle='#10151e';ctx.strokeStyle='#f9aa42';ctx.lineWidth=3;
    ctx.beginPath();ctx.arc(0,0,o.r,0,Math.PI*2);ctx.fill();ctx.stroke();
    ctx.shadowBlur=0;ctx.fillStyle='#4a5964';ctx.beginPath();ctx.ellipse(-8,-9,8,5,-.5,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='#ffe38b';ctx.font=`bold ${o.r}px Arial`;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('!',0,3);
    ctx.strokeStyle='#f4b963';ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(0,-o.r);ctx.quadraticCurveTo(5,-o.r-14,13,-o.r-13);ctx.stroke();
    ctx.fillStyle='#ffeb83';ctx.beginPath();ctx.arc(14,-o.r-14,4+Math.sin(elapsed*15)*1.5,0,Math.PI*2);ctx.fill();
    ctx.restore();
  }
  function halfDrawing(o){
    ctx.save();ctx.translate(o.x,o.y);ctx.rotate(o.angle);
    ctx.beginPath();ctx.arc(0,0,o.r,o.side===1?-Math.PI/2:Math.PI/2,o.side===1?Math.PI/2:Math.PI*1.5,false);
    ctx.closePath();ctx.fillStyle=o.kind.skin;ctx.fill();ctx.lineWidth=2;ctx.strokeStyle=o.kind.inner;ctx.stroke();
    ctx.beginPath();ctx.ellipse(0,0,3,o.r*.75,0,0,Math.PI*2);ctx.fillStyle=o.kind.inner;ctx.fill();ctx.restore();
  }
  function updateEffects(dt){
    for(let i=halves.length-1;i>=0;i--){const o=halves[i];o.x+=o.vx*dt;o.y+=o.vy*dt;o.vy+=790*dt;o.angle+=o.spin*dt;o.life-=dt;if(o.life<=0||o.y>h+o.r*2)halves.splice(i,1);}
    for(let i=particles.length-1;i>=0;i--){const p=particles[i];p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=330*dt;p.life-=dt;if(p.life<=0)particles.splice(i,1);}
    for(let i=slashes.length-1;i>=0;i--){slashes[i].life-=dt;if(slashes[i].life<=0)slashes.splice(i,1);}
    for(const p of trail)p.life-=dt;trail=trail.filter(p=>p.life>0);
    if(comboTime>0){comboTime-=dt;if(comboTime<=0)comboEl.textContent='';}
  }
  function drawEffects(){
    for(const o of halves)halfDrawing(o);
    for(const p of particles){ctx.globalAlpha=clamp(p.life/.35,0,1);ctx.fillStyle=p.color;ctx.beginPath();ctx.arc(p.x,p.y,p.r,0,Math.PI*2);ctx.fill();}
    ctx.globalAlpha=1;ctx.save();ctx.lineCap='round';
    for(const s of slashes){ctx.globalAlpha=s.life/.18;ctx.strokeStyle='#fff9bd';ctx.shadowColor='#eaff7d';ctx.shadowBlur=18;ctx.lineWidth=8;ctx.beginPath();ctx.moveTo(s.x1,s.y1);ctx.lineTo(s.x2,s.y2);ctx.stroke();}
    ctx.restore();
    if(trail.length>1){ctx.save();ctx.lineCap='round';ctx.lineJoin='round';ctx.shadowColor='#d6ff80';ctx.shadowBlur=16;
      for(let i=1;i<trail.length;i++){const a=trail[i-1],b=trail[i];ctx.globalAlpha=clamp(Math.min(a.life,b.life)/.18,0,1);ctx.strokeStyle='#f2ffbb';ctx.lineWidth=3+5*i/trail.length;ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();}
      ctx.restore();}
  }
  function frame(now){
    const dt=Math.min(Math.max((now-lastTime)/1000,0),.033);lastTime=now;
    if(state==='playing'){
      const step=Math.min(dt,timeLeft);timeLeft=Math.max(0,timeLeft-step);elapsed+=step;
      if(timeLeft<=0){stats();finish('⏰ Time is up!');}
      else{
        spawnTimer-=step;
        if(spawnTimer<=0){spawn();spawnTimer=rand(.72,1.08)*(1-.40*elapsed/60);}
        for(let i=objects.length-1;i>=0;i--){
          const o=objects[i];o.x+=o.vx*step;o.y+=o.vy*step;o.vy+=790*step;o.rot+=o.spin*step;
          if(o.y-o.r>h&&o.vy>0){objects.splice(i,1);if(!o.bomb){misses++;if(misses>=5){stats();finish('🍂 Five fruits missed!');break;}}}
        }
        if(state==='playing')updateEffects(step);
        stats();
      }
    }
    ctx.clearRect(0,0,w,h);
    for(const o of objects)o.bomb?bombDrawing(o):fruitDrawing(o);
    drawEffects();requestAnimationFrame(frame);
  }
  window.addEventListener('resize',resize);
  resize();stats();lastTime=performance.now();requestAnimationFrame(frame);
})();
