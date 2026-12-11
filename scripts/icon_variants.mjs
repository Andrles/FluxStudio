import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '../frontend/node_modules/playwright/index.mjs';
const root=path.resolve('design/icons');
const tile=(body,bg='#292A30')=>`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024"><rect x="44" y="44" width="936" height="936" rx="214" fill="${bg}"/><rect x="45" y="45" width="934" height="934" rx="213" fill="none" stroke="#ffffff" stroke-opacity=".12" stroke-width="2"/>${body}</svg>`;
const variants=[
 {id:'01-focus',name:'Фокус',desc:'Кадр и точка рождения изображения',svg:tile(`<g fill="none" stroke="#ECECF4" stroke-width="54" stroke-linecap="round" stroke-linejoin="round"><path d="M274 402V306Q274 274 306 274H402M622 274H718Q750 274 750 306V402M750 622V718Q750 750 718 750H622M402 750H306Q274 750 274 718V622"/></g><circle cx="512" cy="512" r="91" fill="#AEB4F2"/><circle cx="512" cy="512" r="39" fill="#D7DAFA"/>`)},
 {id:'02-flow',name:'Поток',desc:'Лента света складывается в букву F',svg:tile(`<path d="M340 743V356Q340 281 415 281H722V390H462V479H669V588H462V743Z" fill="#B9BEF6"/><path d="M340 743V356Q340 281 415 281H722" fill="none" stroke="#ECEEFF" stroke-width="23" stroke-linejoin="round" stroke-linecap="round"/>`,'#292B38')},
 {id:'03-layers',name:'Слои',desc:'Промпт, изображение, новая версия',svg:tile(`<path d="M512 471L773 617L512 768L251 617Z" fill="#676C9C"/><path d="M512 356L773 502L512 653L251 502Z" fill="#A2AAE5"/><path d="M512 241L773 387L512 538L251 387Z" fill="#EBEDF8"/><path d="M512 241L773 387L512 538" fill="none" stroke="#FFFFFF" stroke-opacity=".6" stroke-width="7"/>`)},
 {id:'04-prism',name:'Призма',desc:'Из текста — свет и форма',svg:tile(`<path d="M508 238L778 727H238Z" fill="#C3C8F6"/><path d="M508 238L508 727H238Z" fill="#F0F1FB"/><path d="M508 238L778 727H508Z" fill="#9099D6"/><path d="M330 560L508 457L677 560L508 657Z" fill="#444B77"/><path d="M508 457L677 560L508 560Z" fill="#BEC5FA"/>`,'#282B34')},
 {id:'05-pixels',name:'Проявление',desc:'Пиксели становятся цельным изображением',svg:tile(`<g fill="#EBEDF8"><rect x="272" y="272" width="204" height="204" rx="38"/><rect x="272" y="514" width="204" height="204" rx="38"/><rect x="514" y="514" width="204" height="204" rx="38"/></g><path d="M631 216Q631 328 743 328Q631 328 631 440Q631 328 519 328Q631 328 631 216Z" fill="#AFB8F4"/><rect x="744" y="454" width="54" height="54" rx="13" fill="#7F8CC4"/>`,'#2C3036')}
];
const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE});
const page=await browser.newPage({viewport:{width:1024,height:1024},deviceScaleFactor:1});
for(const v of variants){
 await fs.writeFile(path.join(root,v.id+'.svg'),v.svg);
 await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block}</style>${v.svg}`);
 await page.screenshot({path:path.join(root,v.id+'.png'),omitBackground:true});
}
const rows=variants.map((v,i)=>`<article><img src="data:image/svg+xml;base64,${Buffer.from(v.svg).toString('base64')}"/><h2><b>0${i+1}</b> ${v.name}</h2><p>${v.desc}</p><div class="small"><img src="data:image/svg+xml;base64,${Buffer.from(v.svg).toString('base64')}" width="48"/><img src="data:image/svg+xml;base64,${Buffer.from(v.svg).toString('base64')}" width="24"/></div></article>`).join('');
const html=`<!doctype html><html lang="ru"><meta charset="utf-8"><title>FLUX Studio · Иконки</title><style>*{box-sizing:border-box}body{margin:0;padding:48px 40px;background:#F2F2F5;color:#282A32;font:14px -apple-system,BlinkMacSystemFont,sans-serif}header{display:flex;justify-content:space-between;align-items:baseline;margin-bottom:44px}h1{font-size:26px;letter-spacing:-.7px;margin:0}header span{color:#62646F}main{display:grid;grid-template-columns:repeat(5,1fr);gap:30px}article>img{width:100%;display:block}h2{font-size:17px;margin:20px 0 8px}h2 b{font-size:12px;color:#666B88;margin-right:8px}p{font-size:13px;line-height:1.55;min-height:44px;color:#666976;margin:0}.small{height:80px;display:flex;gap:15px;align-items:center;margin-top:12px;border-top:1px solid #D9DAE1}footer{margin-top:30px;font-size:12px;color:#696C79}</style><header><h1>FLUX Studio</h1><span>Пять направлений · macOS · 12 декабря 2026</span></header><main>${rows}</main><footer>Оригинальные векторные знаки · Под каждым вариантом — проверка в размерах 48 и 24 px · SVG / PNG 1024 / ICNS</footer></html>`;
await fs.writeFile(path.join(root,'index.html'),html);
await page.setViewportSize({width:1500,height:620});await page.setContent(html);
await page.screenshot({path:path.join(root,'five-icons.png')});
await browser.close();
await fs.writeFile(path.join(root,'variants.json'),JSON.stringify(variants.map(({svg,...v})=>v),null,2));
