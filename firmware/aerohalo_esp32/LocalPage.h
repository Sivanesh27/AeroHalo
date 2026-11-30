// Minimal control page served by the fan itself at http://aerohalo.local
// (works with no internet; talks to the fan's WebSocket on port 81).
#pragma once
#include <pgmspace.h>

static const char LOCAL_PAGE[] PROGMEM = R"HTML(<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>AeroHalo local</title>
<style>body{font-family:system-ui,sans-serif;background:#0a0f1d;color:#e8eef9;margin:0;padding:16px}
.card{background:#121b31;border:1px solid #24324f;border-radius:14px;padding:14px;margin-bottom:12px}
h1{font-size:20px;margin:0 0 4px}.m{color:#93a3c2;font-size:13px}.g{display:grid;grid-template-columns:repeat(2,1fr);gap:8px}
.t{background:#17223d;border-radius:10px;padding:8px}.t b{display:block;font-size:22px}button{background:#17223d;color:#e8eef9;border:1px solid #24324f;
border-radius:10px;padding:10px 12px;font-weight:700;margin:3px}button.on{background:#22d3ee;color:#04121c}input{width:100%}
#led{display:inline-block;width:14px;height:14px;border-radius:50%;vertical-align:middle;margin-right:6px}</style></head><body>
<div class="card"><h1>AeroHalo <span id="id"></span></h1><div class="m"><span id="led"></span><b id="st">connecting…</b> <span id="fl"></span></div></div>
<div class="card g"><div class="t">Impeller<b id="rpm">–</b></div><div class="t">Power W<b id="w">–</b></div>
<div class="t">Motor °C<b id="mc">–</b></div><div class="t">Room °C<b id="rc">–</b></div><div class="t">Vibration mm/s<b id="vb">–</b></div><div class="t">Jet m/s<b id="jt">–</b></div></div>
<div class="card"><button id="pw">Power</button><button data-m="auto">Auto</button><button data-m="manual">Manual</button><button data-m="eco">Eco</button><button data-m="sleep">Sleep</button>
<p class="m">Speed <b id="sv"></b></p><input id="sp" type="range" min="0" max="100"><p><button id="rs">Reset faults</button></p>
<p class="m">Full 3D dashboard: open the AeroHalo web app → Connect → Cloud or Bluetooth.</p></div>
<script>let ws,t={},n=1;const $=i=>document.getElementById(i);
function c(cmd,a){ws&&ws.readyState==1&&ws.send(JSON.stringify(Object.assign({t:'cmd',id:n++,c:cmd},a||{})))}
function go(){ws=new WebSocket('ws://'+location.hostname+':81/');ws.onmessage=e=>{const m=JSON.parse(e.data);
if(m.t=='hello')$('id').textContent=m.id;if(m.t=='ack'&&!m.ok)alert(m.err);if(m.t!='tel')return;t=m;
$('st').textContent=m.status;$('fl').textContent=(m.faults||[]).concat(m.warns||[]).join(', ');$('led').style.background=m.led.color;
$('rpm').textContent=m.rpm;$('w').textContent=m.wallW;$('mc').textContent=m.motorC;$('rc').textContent=m.roomC;$('vb').textContent=m.vib;$('jt').textContent=m.jet;
$('pw').className=m.power?'on':'';document.querySelectorAll('[data-m]').forEach(b=>b.className=b.dataset.m==m.mode?'on':'');
if(document.activeElement!=$('sp')){$('sp').value=m.speedSet;$('sv').textContent=m.speedSet+' %'}};ws.onclose=()=>setTimeout(go,2000)}
$('pw').onclick=()=>c('power',{on:!t.power});$('rs').onclick=()=>c('reset');$('sp').onchange=e=>c('speed',{v:+e.target.value});
document.querySelectorAll('[data-m]').forEach(b=>b.onclick=()=>c('mode',{v:b.dataset.m}));go();</script></body></html>)HTML";
