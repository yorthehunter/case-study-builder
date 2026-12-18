/**
 * Light/dark toggle. Progressive enhancement: the page reads fine with no
 * script and follows the system setting. With script, a button appears and
 * the reader's choice is remembered on this device.
 *
 * Two tiny inline scripts, no dependencies:
 * - THEME_INIT runs in <head> so the saved choice applies before first paint
 *   (no flash of the wrong theme).
 * - THEME_TOGGLE runs at the end of <body> and wires up the button.
 */
export const THEME_KEY = 'cs-theme';

export const THEME_INIT = `(function(){try{var t=localStorage.getItem('${THEME_KEY}');if(t==='light'||t==='dark')document.documentElement.setAttribute('data-theme',t)}catch(e){}})();`;

export const THEME_TOGGLE = `(function(){
var root=document.documentElement,btn=document.querySelector('.cs-theme');
if(!btn)return;
var mq=window.matchMedia('(prefers-color-scheme: dark)');
function current(){return root.getAttribute('data-theme')||(mq.matches?'dark':'light')}
function sync(){btn.setAttribute('aria-pressed',String(current()==='dark'))}
btn.hidden=false;sync();
btn.addEventListener('click',function(){
var next=current()==='dark'?'light':'dark';
root.setAttribute('data-theme',next);
try{localStorage.setItem('${THEME_KEY}',next)}catch(e){}
sync();
});
if(mq.addEventListener)mq.addEventListener('change',sync);
})();`;

export const THEME_BUTTON = `<button class="cs-theme" type="button" aria-pressed="false" hidden>Dark mode</button>`;
