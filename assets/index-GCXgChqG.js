var e=Object.create,t=Object.defineProperty,n=Object.getOwnPropertyDescriptor,r=Object.getOwnPropertyNames,i=Object.getPrototypeOf,a=Object.prototype.hasOwnProperty,o=(e,t)=>()=>(t||(e((t={exports:{}}).exports,t,t.exports),e=null),t.exports),s=(e,i,o,s)=>{if(i&&typeof i==`object`||typeof i==`function`)for(let c of r(i))!a.call(e,c)&&c!==o&&(s=n(i,c),t(e,c,{get:s&&s.get&&!s.configurable?s.get:()=>i[c],enumerable:!s||s.enumerable}));return e},c=(n,r,o)=>(o=n==null?{}:e(i(n)),s(r||!n||!n.__esModule||!a.call(n,`default`)?t(o,`default`,{value:n,enumerable:!0}):o,n));(function(){let e=document.createElement(`link`).relList;if(e&&e.supports&&e.supports(`modulepreload`))return;for(let e of document.querySelectorAll(`link[rel="modulepreload"]`))t(e);new MutationObserver(e=>{for(let n of e)if(n.type===`childList`)for(let e of n.addedNodes)e.tagName===`LINK`&&e.rel===`modulepreload`&&t(e)}).observe(document,{childList:!0,subtree:!0});function t(e){var t;if(e.ep)return;e.ep=!0;let n=(t={},e.integrity&&(t.integrity=e.integrity),e.referrerPolicy&&(t.referrerPolicy=e.referrerPolicy),t.credentials=e.crossOrigin===`use-credentials`?`include`:e.crossOrigin===`anonymous`?`omit`:`same-origin`,t);fetch(e.href,n)}})();var l=[`B`,`KB`,`MB`,`GB`,`TB`];function u(e,t={}){let{decimals:n=e=>e===0?0:e===1?1:2,placeholder:r=`—`,maxUnitIndex:i=l.length-1,exactBytes:a=!1}=t;if(e==null)return r;let o=e,s=0;for(;o>=1024&&s<i;)o/=1024,s++;return s===0&&a?`${o} B`:`${o.toFixed(n(s,o))} ${l[s]}`}function d(e){return u(e,{decimals:(e,t)=>t>=10||e===0?0:1})}function f(e){return Math.round(e/1e6*100)/100}var p=12;function m(e){if(!Number.isFinite(e)||e<0)return`—`;if(e<10)return`a few seconds`;let t=Math.round(e/5)*5;if(t<60)return`~${t} seconds`;let n=Math.round(e/60);if(n<60)return`~${n} ${n===1?`minute`:`minutes`}`;let r=Math.floor(n/60);if(r>=p)return`> ${p} hours`;let i=n%60,a=`~${r} ${r===1?`hour`:`hours`}`;return i?`${a} ${i} ${i===1?`minute`:`minutes`}`:a}function h(e){return e instanceof Error?e.message:String(e)}async function g(e,t,n){let r=0;async function i(){for(;;){let t=r++;if(t>=e.length)return;await n(e[t],t)}}await Promise.all(Array.from({length:Math.min(t,e.length)},()=>i()))}function _(e,t,n={}){let{whitespaceAs:r=`_`,extraAllowed:i=``}=n,a=`A-Za-z0-9._${i}-`,o=`._+-`,s=e.normalize(`NFKD`).replace(/[̀-ͯ]/g,``);return s=s.replace(/\s+/g,r),s=s.replace(RegExp(`[^${a}]+`,`g`),`_`),(s=s.replace(/_{2,}/g,`_`).replace(/\+{2,}/g,`+`).replace(RegExp(`^[${o}]+|[${o}]+$`,`g`),``))||t}function ee(e,t,n){return[...e.split(`/`).map(e=>e.trim()).filter(e=>e&&e!==`.`&&e!==`..`).map(e=>_(e,`_`,n)),t].join(`/`)}var v=class extends Error{constructor(e=`Stopped.`){super(e),this.name=`InterruptedError`}};function te(e){if(e instanceof v)return!0;let t=typeof e==`object`&&e&&`name`in e?String(e.name):``;return t===`AbortError`||t===`ConversionCanceledError`}function ne(e){if(e?.aborted)throw new v}function re(e){try{return localStorage.getItem(e)}catch{return null}}function ie(e,t,n=ae(e)){try{return t===null?localStorage.removeItem(e):localStorage.setItem(e,t),!0}catch(e){return n(e),!1}}function ae(e){return t=>console.warn(`Could not save ${e}:`,t)}function oe(e){return!0}function se(e,t,n=ae(e)){return{key:e,values:t,load(){let n=re(e);return n!==null&&t.includes(n)?n:null},save(t){ie(e,t,n)},clear(){ie(e,null,n)}}}function y(e){let t=document.getElementById(e);if(!t)throw Error(`Expected #${e} to exist in the document`);return t}var ce={themeToggle:`themeToggle`,oauthSigninBtn:`oauthSigninBtn`,oauthSignedIn:`oauthSignedIn`,oauthAvatar:`oauthAvatar`,oauthUsername:`oauthUsername`,oauthSignoutBtn:`oauthSignoutBtn`,versionIndicator:`version-indicator`};function le(e={}){let t={...ce,...e},n=function(e){return document.getElementById(e)}(t.oauthSigninBtn);return{themeToggle:y(t.themeToggle),versionIndicator:y(t.versionIndicator),account:n?{oauthSigninBtn:n,oauthSignedIn:y(t.oauthSignedIn),oauthAvatar:y(t.oauthAvatar),oauthUsername:y(t.oauthUsername),oauthSignoutBtn:y(t.oauthSignoutBtn)}:null}}var ue=[`light`,`dark`];function de(e){console.warn(`Could not save theme preference:`,e)}function fe(e,t=de){return se(e,ue,t)}function pe(e=document.documentElement){let t=e.dataset.theme;return t===`light`||t===`dark`?t:window.matchMedia(`(prefers-color-scheme: dark)`).matches?`dark`:`light`}function me(e,t,n=document.documentElement){n.dataset.theme=e,t.save(e)}function he(e,t,n=document.documentElement){e.oauthSigninBtn.hidden=t,e.oauthSignedIn.hidden=!t,delete n.dataset.signedIn}function ge(e,t){t&&(e.oauthUsername.textContent=t.username,e.oauthAvatar.textContent=function(e){let t=e.trim().split(/\s+/).filter(Boolean);return t.length<2?`??`:(t[0][0]+t[t.length-1][0]).toUpperCase()}(t.name??``))}async function _e(e,t){try{let n=await t();return ge(e,n),n}catch{return null}}function et(e,t){let{onDrop:n,input:r,onPick:i,browseButton:a,guardWindow:o=!0}=t,s=[],c=(e,t,n)=>{e.addEventListener(t,n),s.push(()=>e.removeEventListener(t,n))};for(let t of[`dragenter`,`dragover`])c(e,t,t=>{t.preventDefault(),e.classList.add(`dragover`)});for(let t of[`dragleave`,`drop`])c(e,t,t=>{t.preventDefault(),e.classList.remove(`dragover`)});return c(e,`drop`,e=>{let t=e;t.dataTransfer&&n(t.dataTransfer,t)}),r&&(c(e,`click`,()=>r.click()),c(r,`click`,e=>e.stopPropagation()),i&&c(r,`change`,()=>{r.files?.length&&i(r.files),r.value=``}),a&&c(a,`click`,e=>{e.stopPropagation(),r.click()})),o&&(c(window,`dragover`,e=>e.preventDefault()),c(window,`drop`,e=>e.preventDefault())),{dispose(){for(let e of s.splice(0))e()}}}var tt=[`https:`],nt=new Set([`javascript:`,`data:`,`vbscript:`,`blob:`,`file:`]);function rt(e,t=tt){let n;try{n=new URL(e).protocol}catch{return!1}return t.includes(n)&&!nt.has(n)}var it=/^## /m;function at(e,t={}){let{limit:n=1/0,linkProtocols:r=tt}=t;return e.split(it).slice(1,n+1).map(e=>{let t=e.indexOf(`
`);return{version:(t===-1?e:e.slice(0,t)).trim(),blocks:ot(t===-1?``:e.slice(t+1),r)}})}function ot(e,t){let n=[],r=null;for(let i of e.split(`
`)){let e=i.trim();e&&(e.startsWith(`- `)?(r||(r=[],n.push({kind:`list`,items:r})),r.push(lt(e.slice(2),t))):(r=null,e.startsWith(`#### `)?n.push({kind:`heading`,children:lt(e.slice(5),t)}):n.push({kind:`paragraph`,children:lt(e,t)})))}return n}var st=/^\[([^\]]+)\]\(([^)]+)\)/,ct=/^\*\*([^*]+)\*\*/;function lt(e,t=tt){let n=[],r=``,i=()=>{r&&n.push({kind:`text`,text:r}),r=``},a=0;for(;a<e.length;){let o=e.slice(a);if(o.startsWith("`")){let t=e.indexOf("`",a+1);if(t>a+1){i(),n.push({kind:`code`,text:e.slice(a+1,t)}),a=t+1;continue}}let s=st.exec(o);if(s&&rt(s[2],t)){i(),n.push({kind:`link`,href:s[2],children:lt(s[1],t)}),a+=s[0].length;continue}let c=ct.exec(o);c?(i(),n.push({kind:`strong`,children:lt(c[1],t)}),a+=c[0].length):(r+=e[a],a+=1)}return i(),n}function ut(e,{linkProtocols:t=tt}={},n=document){let r=(e,i)=>{for(let a of i)if(a.kind===`text`)e.appendChild(n.createTextNode(a.text));else if(a.kind===`code`){let t=n.createElement(`code`);t.textContent=a.text,e.appendChild(t)}else if(a.kind===`strong`){let t=n.createElement(`strong`);r(t,a.children),e.appendChild(t)}else if(rt(a.href,t)){let t=n.createElement(`a`);t.setAttribute(`href`,a.href),t.setAttribute(`target`,`_blank`),t.setAttribute(`rel`,`noopener`),r(t,a.children),e.appendChild(t)}else r(e,a.children)},i=(e,t)=>{let i=n.createElement(e);return r(i,t),i},a=n.createDocumentFragment();for(let{version:t,blocks:r}of e){let e=n.createElement(`section`);e.className=`changelog-version`;let o=n.createElement(`h3`);o.textContent=t,e.appendChild(o);for(let t of r)if(t.kind===`heading`)e.appendChild(i(`h4`,t.children));else if(t.kind===`paragraph`)e.appendChild(i(`p`,t.children));else{let r=n.createElement(`ul`);for(let e of t.items)r.appendChild(i(`li`,e));e.appendChild(r)}a.appendChild(e)}return a}function dt(e,t={},n=document){return ut(at(e,t),t,n)}function ft(e,t,n={}){e.replaceChildren(dt(t,n,e.ownerDocument))}var pt={button:`whats-new-button`,dialog:`whats-new-modal`,close:`whats-new-close`,content:`whats-new-content`,showMore:`whats-new-show-more`};function mt(e={}){let t={...pt,...e};return{button:y(t.button),dialog:y(t.dialog),close:y(t.close),content:y(t.content),showMore:y(t.showMore)}}var ht={api:`https://api-dandi.emberarchive.org/api`,web:`https://dandi.emberarchive.org`,oauth:`https://api-dandi.emberarchive.org/oauth`},gt=`https://raw.githubusercontent.com/brain-bbqs/bbqs-web-components/main/data-ingest-task-force.json`,b=class extends Error{status;constructor(e,t){super(e),this.name=`ApiError`,this.status=t}},_t={401:`Authentication failed: please sign out and sign in again.`,403:`Permission denied: your account cannot edit this dataset.`,404:`Not found: check that the dataset still exists and has a draft version.`};function en(e,t={}){if(e instanceof b){let n=e.status,r=t[n]??_t[n];if(r)return r}return e instanceof Error?e.message:String(e)}async function tn(e,t,{method:n=`GET`,json:r}={}){let i=e.accessToken?{Authorization:`Bearer ${e.accessToken}`}:{},a,o;r!==void 0&&(i[`Content-Type`]=`application/json`,a=JSON.stringify(r));try{o=await fetch(`${e.api}${t}`,{method:n,headers:i,body:a})}catch(e){throw new b(`Network error calling ${t}. Check your connection (or the server's CORS policy): ${e instanceof Error?e.message:String(e)}`,0)}if(!o.ok){let e=``;try{e=await o.text()}catch{}throw new b(`${n} ${t} failed with HTTP ${o.status}${e?`: ${e.slice(0,500)}`:``}`,o.status)}return o.status===204?null:await o.json()}function nn(e,t){return t&&t.startsWith(e.api)?t.slice(e.api.length):null}async function rn(e,t=window.location.origin){let n=async t=>{try{return(await fetch(`${e.api}/info/`,{headers:t})).status>0}catch{return!1}},r=await n({}),i=await n({Authorization:`Bearer ${e.accessToken}`}),a;if(!r&&!i)return`CORS diagnosis: the API refuses ALL cross-origin requests from ${t}. The instance operators must add this origin to the server's CORS allowlist (DJANGO_CORS_ALLOWED_ORIGINS / DJANGO_CORS_ALLOWED_ORIGIN_REGEXES).`;if(!i)return`CORS diagnosis: simple requests from ${t} pass, but preflighted (OPTIONS) requests are rejected. The API's CORS layer is not answering preflights for this origin.`;try{a=(await fetch(`${e.api}/blobs/digest/`,{method:`POST`,headers:{Authorization:`Bearer ${e.accessToken}`,"Content-Type":`application/json`},body:JSON.stringify({algorithm:`dandi:dandi-etag`,value:`${`0`.repeat(32)}-1`})})).status>0}catch{a=!1}return a?`CORS diagnosis: GET requests AND other POST requests from ${t} pass CORS, but the upload-initialize response came back without an Access-Control-Allow-Origin header. A proxy/WAF rule specific to the /uploads/ path on the API server is the likely culprit. This can only be fixed by the instance operators.`:`CORS diagnosis: reads work but writes are blocked. dandi-archive servers allow GET/HEAD/OPTIONS from ANY origin (the cors_allow_anyone_read_only hook) but only add CORS headers to write responses for allowlisted origins, and ${t} is not in this server's DJANGO_CORS_ALLOWED_ORIGINS. Ask the instance operators to add this origin to that allowlist (for DANDI itself: the allowed_external_services list in dandi-infrastructure's terraform/main.tf).`}var an=6e4;function on(e){let t=``;for(let n of e)t+=String.fromCharCode(n);return btoa(t).replace(/\+/g,`-`).replace(/\//g,`_`).replace(/=+$/,``)}function sn(e){let t=new Uint8Array(e);return crypto.getRandomValues(t),on(t)}async function cn(e){let t=await crypto.subtle.digest(`SHA-256`,new TextEncoder().encode(e));return on(new Uint8Array(t))}async function ln(e){if(!e.accessToken)return null;let t=await tn(e,`/users/me/`);return t?.username?{username:t.username,name:t.name??null}:null}var un=`Incoming: `;async function dn(e){let t=await fetch(e);if(!t.ok)throw Error(`Reading the list of task force members failed with HTTP ${t.status}`);let{members:n}=await t.json();if(!Array.isArray(n)||!n.length)throw Error(`The list of task force members names nobody`);return new Set(n.map(e=>String(e).toLowerCase()))}async function fn(e,t,n){let[r,i]=await Promise.all([n,tn(e,`/dandisets/${t}/users/`)]);return i.some(({username:e})=>r.has(e.toLowerCase()))}async function pn(e,{taskForceUrl:t=gt,onUnverified:n=mn}={}){let r=((await tn(e,`/dandisets/?user=me&embargoed=true&page_size=1000`))?.results??[]).map(e=>({identifier:e.identifier,title:e.most_recent_published_version?.name??e.draft_version?.name??``,embargoed:e.embargo_status===`EMBARGOED`})).filter(e=>e.title.startsWith(un));if(!r.length)return{datasets:[],unverified:0};let i=dn(t),a=await Promise.all(r.map(t=>fn(e,t.identifier,i).catch(e=>(n(t.identifier,e),null))));return{datasets:r.filter((e,t)=>a[t]===!0).sort((e,t)=>e.title.localeCompare(t.title)),unverified:a.filter(e=>e===null).length}}function mn(e,t){console.warn(`Could not verify the owners of dandiset ${e}:`,t)}function hn(e){return e?.description?.includes(`CONTAINS HUMAN SUBJECTS`)??!1}async function gn(e){return tn(e,`/dandisets/${e.dandisetId}/versions/draft/`)}var _n=c(o(((e,t)=>{var n;(function(r){if(typeof e==`object`)t.exports=r();else if(typeof n==`function`&&n.amd)n(r);else{var i;try{i=window}catch{i=self}i.SparkMD5=r()}})(function(e){var t=[`0`,`1`,`2`,`3`,`4`,`5`,`6`,`7`,`8`,`9`,`a`,`b`,`c`,`d`,`e`,`f`];function n(e,t){var n=e[0],r=e[1],i=e[2],a=e[3];n+=(r&i|~r&a)+t[0]-680876936|0,n=(n<<7|n>>>25)+r|0,a+=(n&r|~n&i)+t[1]-389564586|0,a=(a<<12|a>>>20)+n|0,i+=(a&n|~a&r)+t[2]+606105819|0,i=(i<<17|i>>>15)+a|0,r+=(i&a|~i&n)+t[3]-0x3e423112|0,r=(r<<22|r>>>10)+i|0,n+=(r&i|~r&a)+t[4]-0xa83f051|0,n=(n<<7|n>>>25)+r|0,a+=(n&r|~n&i)+t[5]+0x4787c62a|0,a=(a<<12|a>>>20)+n|0,i+=(a&n|~a&r)+t[6]-0x57cfb9ed|0,i=(i<<17|i>>>15)+a|0,r+=(i&a|~i&n)+t[7]-45705983|0,r=(r<<22|r>>>10)+i|0,n+=(r&i|~r&a)+t[8]+0x698098d8|0,n=(n<<7|n>>>25)+r|0,a+=(n&r|~n&i)+t[9]-0x74bb0851|0,a=(a<<12|a>>>20)+n|0,i+=(a&n|~a&r)+t[10]-42063|0,i=(i<<17|i>>>15)+a|0,r+=(i&a|~i&n)+t[11]-0x76a32842|0,r=(r<<22|r>>>10)+i|0,n+=(r&i|~r&a)+t[12]+0x6b901122|0,n=(n<<7|n>>>25)+r|0,a+=(n&r|~n&i)+t[13]-40341101|0,a=(a<<12|a>>>20)+n|0,i+=(a&n|~a&r)+t[14]-0x5986bc72|0,i=(i<<17|i>>>15)+a|0,r+=(i&a|~i&n)+t[15]+0x49b40821|0,r=(r<<22|r>>>10)+i|0,n+=(r&a|i&~a)+t[1]-0x9e1da9e|0,n=(n<<5|n>>>27)+r|0,a+=(n&i|r&~i)+t[6]-0x3fbf4cc0|0,a=(a<<9|a>>>23)+n|0,i+=(a&r|n&~r)+t[11]+643717713|0,i=(i<<14|i>>>18)+a|0,r+=(i&n|a&~n)+t[0]-373897302|0,r=(r<<20|r>>>12)+i|0,n+=(r&a|i&~a)+t[5]-701558691|0,n=(n<<5|n>>>27)+r|0,a+=(n&i|r&~i)+t[10]+38016083|0,a=(a<<9|a>>>23)+n|0,i+=(a&r|n&~r)+t[15]-660478335|0,i=(i<<14|i>>>18)+a|0,r+=(i&n|a&~n)+t[4]-405537848|0,r=(r<<20|r>>>12)+i|0,n+=(r&a|i&~a)+t[9]+568446438|0,n=(n<<5|n>>>27)+r|0,a+=(n&i|r&~i)+t[14]-0x3cc8f82a|0,a=(a<<9|a>>>23)+n|0,i+=(a&r|n&~r)+t[3]-0xb2af279|0,i=(i<<14|i>>>18)+a|0,r+=(i&n|a&~n)+t[8]+0x455a14ed|0,r=(r<<20|r>>>12)+i|0,n+=(r&a|i&~a)+t[13]-0x561c16fb|0,n=(n<<5|n>>>27)+r|0,a+=(n&i|r&~i)+t[2]-51403784|0,a=(a<<9|a>>>23)+n|0,i+=(a&r|n&~r)+t[7]+0x676f02d9|0,i=(i<<14|i>>>18)+a|0,r+=(i&n|a&~n)+t[12]-0x72d5b376|0,r=(r<<20|r>>>12)+i|0,n+=(r^i^a)+t[5]-378558|0,n=(n<<4|n>>>28)+r|0,a+=(n^r^i)+t[8]-0x788e097f|0,a=(a<<11|a>>>21)+n|0,i+=(a^n^r)+t[11]+0x6d9d6122|0,i=(i<<16|i>>>16)+a|0,r+=(i^a^n)+t[14]-35309556|0,r=(r<<23|r>>>9)+i|0,n+=(r^i^a)+t[1]-0x5b4115bc|0,n=(n<<4|n>>>28)+r|0,a+=(n^r^i)+t[4]+0x4bdecfa9|0,a=(a<<11|a>>>21)+n|0,i+=(a^n^r)+t[7]-0x944b4a0|0,i=(i<<16|i>>>16)+a|0,r+=(i^a^n)+t[10]-0x41404390|0,r=(r<<23|r>>>9)+i|0,n+=(r^i^a)+t[13]+681279174|0,n=(n<<4|n>>>28)+r|0,a+=(n^r^i)+t[0]-358537222|0,a=(a<<11|a>>>21)+n|0,i+=(a^n^r)+t[3]-722521979|0,i=(i<<16|i>>>16)+a|0,r+=(i^a^n)+t[6]+76029189|0,r=(r<<23|r>>>9)+i|0,n+=(r^i^a)+t[9]-640364487|0,n=(n<<4|n>>>28)+r|0,a+=(n^r^i)+t[12]-421815835|0,a=(a<<11|a>>>21)+n|0,i+=(a^n^r)+t[15]+530742520|0,i=(i<<16|i>>>16)+a|0,r+=(i^a^n)+t[2]-995338651|0,r=(r<<23|r>>>9)+i|0,n+=(i^(r|~a))+t[0]-0xbd6ddbc|0,n=(n<<6|n>>>26)+r|0,a+=(r^(n|~i))+t[7]+0x432aff97|0,a=(a<<10|a>>>22)+n|0,i+=(n^(a|~r))+t[14]-0x546bdc59|0,i=(i<<15|i>>>17)+a|0,r+=(a^(i|~n))+t[5]-57434055|0,r=(r<<21|r>>>11)+i|0,n+=(i^(r|~a))+t[12]+0x655b59c3|0,n=(n<<6|n>>>26)+r|0,a+=(r^(n|~i))+t[3]-0x70f3336e|0,a=(a<<10|a>>>22)+n|0,i+=(n^(a|~r))+t[10]-1051523|0,i=(i<<15|i>>>17)+a|0,r+=(a^(i|~n))+t[1]-0x7a7ba22f|0,r=(r<<21|r>>>11)+i|0,n+=(i^(r|~a))+t[8]+0x6fa87e4f|0,n=(n<<6|n>>>26)+r|0,a+=(r^(n|~i))+t[15]-30611744|0,a=(a<<10|a>>>22)+n|0,i+=(n^(a|~r))+t[6]-0x5cfebcec|0,i=(i<<15|i>>>17)+a|0,r+=(a^(i|~n))+t[13]+0x4e0811a1|0,r=(r<<21|r>>>11)+i|0,n+=(i^(r|~a))+t[4]-0x8ac817e|0,n=(n<<6|n>>>26)+r|0,a+=(r^(n|~i))+t[11]-0x42c50dcb|0,a=(a<<10|a>>>22)+n|0,i+=(n^(a|~r))+t[2]+718787259|0,i=(i<<15|i>>>17)+a|0,r+=(a^(i|~n))+t[9]-343485551|0,r=(r<<21|r>>>11)+i|0,e[0]=n+e[0]|0,e[1]=r+e[1]|0,e[2]=i+e[2]|0,e[3]=a+e[3]|0}function r(e){for(var t=[],n=0;n<64;n+=4)t[n>>2]=e.charCodeAt(n)+(e.charCodeAt(n+1)<<8)+(e.charCodeAt(n+2)<<16)+(e.charCodeAt(n+3)<<24);return t}function i(e){for(var t=[],n=0;n<64;n+=4)t[n>>2]=e[n]+(e[n+1]<<8)+(e[n+2]<<16)+(e[n+3]<<24);return t}function a(e){for(var t=e.length,i=[0x67452301,-271733879,-0x67452302,271733878],a=64,o,s,c,l,u;a<=t;a+=64)n(i,r(e.substring(a-64,a)));for(e=e.substring(a-64),o=e.length,s=[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],a=0;a<o;a+=1)s[a>>2]|=e.charCodeAt(a)<<(a%4<<3);if(s[a>>2]|=128<<(a%4<<3),a>55)for(n(i,s),a=0;a<16;a+=1)s[a]=0;return c=t*8,c=c.toString(16).match(/(.*?)(.{0,8})$/),l=parseInt(c[2],16),u=parseInt(c[1],16)||0,s[14]=l,s[15]=u,n(i,s),i}function o(e){for(var t=e.length,r=[0x67452301,-271733879,-0x67452302,271733878],a=64,o,s,c,l,u;a<=t;a+=64)n(r,i(e.subarray(a-64,a)));for(e=a-64<t?e.subarray(a-64):new Uint8Array,o=e.length,s=[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],a=0;a<o;a+=1)s[a>>2]|=e[a]<<(a%4<<3);if(s[a>>2]|=128<<(a%4<<3),a>55)for(n(r,s),a=0;a<16;a+=1)s[a]=0;return c=t*8,c=c.toString(16).match(/(.*?)(.{0,8})$/),l=parseInt(c[2],16),u=parseInt(c[1],16)||0,s[14]=l,s[15]=u,n(r,s),r}function s(e){for(var n=``,r=0;r<4;r+=1)n+=t[e>>r*8+4&15]+t[e>>r*8&15];return n}function c(e){for(var t=0;t<e.length;t+=1)e[t]=s(e[t]);return e.join(``)}c(a(`hello`)),typeof ArrayBuffer<`u`&&!ArrayBuffer.prototype.slice&&(function(){function t(e,t){return(e=e|0||0)<0?Math.max(e+t,0):Math.min(e,t)}ArrayBuffer.prototype.slice=function(n,r){var i=this.byteLength,a=t(n,i),o=i,s,c,l,u;return r!==e&&(o=t(r,i)),a>o?new ArrayBuffer(0):(s=o-a,c=new ArrayBuffer(s),l=new Uint8Array(c),u=new Uint8Array(this,a,s),l.set(u),c)}})();function l(e){return/[\u0080-\uFFFF]/.test(e)&&(e=unescape(encodeURIComponent(e))),e}function u(e){for(var t=[],n=e.length,r=0;r<n-1;r+=2)t.push(parseInt(e.substr(r,2),16));return String.fromCharCode.apply(String,t)}function d(){this.reset()}return d.prototype.append=function(e){return this.appendBinary(l(e)),this},d.prototype.appendBinary=function(e){this._buff+=e,this._length+=e.length;for(var t=this._buff.length,i=64;i<=t;i+=64)n(this._hash,r(this._buff.substring(i-64,i)));return this._buff=this._buff.substring(i-64),this},d.prototype.end=function(e){var t=this._buff,n=t.length,r,i=[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],a;for(r=0;r<n;r+=1)i[r>>2]|=t.charCodeAt(r)<<(r%4<<3);return this._finish(i,n),a=c(this._hash),e&&(a=u(a)),this.reset(),a},d.prototype.reset=function(){return this._buff=``,this._length=0,this._hash=[0x67452301,-271733879,-0x67452302,271733878],this},d.prototype.getState=function(){return{buff:this._buff,length:this._length,hash:this._hash.slice()}},d.prototype.setState=function(e){return this._buff=e.buff,this._length=e.length,this._hash=e.hash,this},d.prototype.destroy=function(){delete this._hash,delete this._buff,delete this._length},d.prototype._finish=function(e,t){var r=t,i,a,o;if(e[r>>2]|=128<<(r%4<<3),r>55)for(n(this._hash,e),r=0;r<16;r+=1)e[r]=0;i=this._length*8,i=i.toString(16).match(/(.*?)(.{0,8})$/),a=parseInt(i[2],16),o=parseInt(i[1],16)||0,e[14]=a,e[15]=o,n(this._hash,e)},d.hash=function(e,t){return d.hashBinary(l(e),t)},d.hashBinary=function(e,t){var n=c(a(e));return t?u(n):n},d.ArrayBuffer=function(){this.reset()},d.ArrayBuffer.prototype.append=function(e){var t=function(e,t,n){var r=new Uint8Array(e.byteLength+t.byteLength);return r.set(new Uint8Array(e)),r.set(new Uint8Array(t),e.byteLength),r}(this._buff.buffer,e,!0),r=t.length,a;for(this._length+=e.byteLength,a=64;a<=r;a+=64)n(this._hash,i(t.subarray(a-64,a)));return this._buff=a-64<r?new Uint8Array(t.buffer.slice(a-64)):new Uint8Array,this},d.ArrayBuffer.prototype.end=function(e){for(var t=this._buff,n=t.length,r=[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],i=0,a;i<n;i+=1)r[i>>2]|=t[i]<<(i%4<<3);return this._finish(r,n),a=c(this._hash),e&&(a=u(a)),this.reset(),a},d.ArrayBuffer.prototype.reset=function(){return this._buff=new Uint8Array,this._length=0,this._hash=[0x67452301,-271733879,-0x67452302,271733878],this},d.ArrayBuffer.prototype.getState=function(){var e=d.prototype.getState.call(this);return e.buff=function(e){return String.fromCharCode.apply(null,new Uint8Array(e))}(e.buff),e},d.ArrayBuffer.prototype.setState=function(e){return e.buff=function(e,t){for(var n=e.length,r=new ArrayBuffer(n),i=new Uint8Array(r),a=0;a<n;a+=1)i[a]=e.charCodeAt(a);return i}(e.buff,!0),d.prototype.setState.call(this,e)},d.ArrayBuffer.prototype.destroy=d.prototype.destroy,d.ArrayBuffer.prototype._finish=d.prototype._finish,d.ArrayBuffer.hash=function(e,t){var n=c(o(new Uint8Array(e)));return t?u(n):n},d})}))(),1),er=2**20,tr=2**30,nr=2**40,rr=1e4,ir=5*er,ar=5*tr,or=64*er,sr=16*er,cr={emptyFile:`Empty files cannot be uploaded to EMBER.`,tooLarge:`File is larger than the S3 maximum object size (5 TB).`,fileChanged:`The file changed on disk while hashing; please re-add it.`};function lr(e,t){if(t<=0)throw Error(e.emptyFile);if(t>5*nr)throw Error(e.tooLarge);let n=or;if(Math.ceil(t/n)>=rr&&(n=Math.ceil(t/rr)),n<ir||n>ar)throw Error(`Internal error: computed part size is outside S3 limits.`);let r=Math.floor(t/n),i=t-r*n;i===0?i=n:r+=1,r===1&&(n=i);let a=[],o=0;for(let e=1;e<=r;e++){let t=e===r?i:n;a.push({number:e,offset:o,size:t}),o+=t}return a}async function ur(e,t,n,r,i,a){let o=0;for(;o<r;){ne(a);let s=Math.min(sr,r-o),c=n+o,l=await t.slice(c,c+s).arrayBuffer();if(l.byteLength!==s)throw Error(e.fileChanged);o+=s,i(l,o)}}async function dr(e,t,n,r=()=>{},i){let a=new _n.default.ArrayBuffer;await ur(e,t,n.offset,n.size,(e,t)=>{a.append(e),r(t)},i);let o=a.end(!0),s=new Uint8Array(16);for(let e=0;e<16;e++)s[e]=o.charCodeAt(e)&255;return s}function fr(e,t){let n=new _n.default.ArrayBuffer;return n.append(e.buffer),`${n.end()}-${t}`}async function pr(e,t,n,r=()=>{},i){let a=n.reduce((e,t)=>e+t.size,0),o=new Uint8Array(n.length*16),s=0;for(let c of n)o.set(await dr(e,t,c,e=>r((s+e)/a),i),(c.number-1)*16),s+=c.size;return r(1),fr(o,n.length)}async function mr(e,t,n=()=>{},r){let i=new _n.default.ArrayBuffer;return await ur(e,t,0,t.size,(e,r)=>{i.append(e),n(r/t.size)},r),n(1),i.end()}function hr(e={}){let t={...cr,...e};return{planParts:e=>lr(t,e),hashPart:(e,n,r,i)=>dr(t,e,n,r,i),computeDandiEtag:(e,n,r,i)=>pr(t,e,n,r,i),computeMd5:(e,n,r)=>mr(t,e,n,r),readChunks:(e,n,r,i,a)=>ur(t,e,n,r,i,a)}}var{planParts:gr,hashPart:_r,computeDandiEtag:ei,computeMd5:ti,readChunks:ni}=hr();function ri(e,t=ht){return{api:t.api,web:t.web,accessToken:e.oauthAccessToken??``,dandisetId:function(e){let t=/(^|[^-\d])(\d{6,})/.exec(e.trim());return t?t[2]:``}(e.dandisetId),embargoed:e.embargoed}}function ii(e){let t=[];return e.api&&/^https?:\/\//.test(e.api)||t.push(`API base URL is missing or invalid.`),e.accessToken?e.dandisetId||t.push(`No dataset selected.`):t.push(`Not signed in.`),t}var ai={themeToggle:`theme-toggle`,oauthSigninBtn:`oauth-signin-btn`,oauthSignedIn:`oauth-signed-in`,oauthAvatar:`oauth-avatar`,oauthUsername:`oauth-username`,oauthSignoutBtn:`oauth-signout-btn`},oi=new Set([`.git`,`.datalad`,`.git-annex`,`.noannex`,`.DS_Store`,`Thumbs.db`,`desktop.ini`,`.Spotlight-V100`,`.Trashes`,`.fseventsd`,`.TemporaryItems`,`.apdisk`,`.VolumeIcon.icns`,`.com.apple.timemachine.donotpresent`,`.AppleDouble`,`.AppleDB`,`$RECYCLE.BIN`,`System Volume Information`,`__pycache__`,`.pytest_cache`,`.mypy_cache`,`.ruff_cache`,`.ipynb_checkpoints`]),si=[/^\._/,/^\.Trash-/,/\.pyc$/,/\.pyo$/];function ci(e){return oi.has(e)||si.some(t=>t.test(e))}var li=`Individual files can't be uploaded on their own.

Drop the folder that contains them instead.`,ui=`This browser can't read dropped folders; use the browse button instead.`,di=`That folder contains no uploadable files.`,fi=`That folder couldn't be read.

Check that you can open everything in it, then drop it again.`;function pi(e){return new Promise((t,n)=>{let r=[],i=()=>{e.readEntries(e=>{e.length?(r.push(...e),i()):t(r)},n)};i()})}async function mi(e,t,n,r){if(r()&&!ci(e.name)){if(e.isFile){let r=await new Promise((t,n)=>e.file(t,n));n.push({file:r,relativeDir:t})}else if(e.isDirectory){let i=await pi(e.createReader()),a=t?`${t}/${e.name}`:e.name;for(let e of i)await mi(e,a,n,r)}}}async function hi(e,t){let n=[];for(let r of await pi(e.createReader()))await mi(r,e.name,n,t);return{folderName:e.name,entries:n}}function gi(e){let t=[],n=``;for(let r of Array.from(e)){let e=(r.webkitRelativePath||``).split(`/`).filter(Boolean);!n&&e.length>1&&(n=e[0]);let i=e.slice(0,-1);ci(r.name)||i.some(e=>ci(e))||t.push({file:r,relativeDir:i.join(`/`)})}return{folderName:n,entries:t}}function _i(e,t,n){let r=document.createElement(`span`);r.className=`progress-chip-sub`,r.textContent=` ${n}`,e.replaceChildren(document.createTextNode(t),r)}function ea(e,t){let n=t.totalBytes>0?Math.min(100,Math.round(t.doneBytes/t.totalBytes*100)):0;e.fill.style.width=`${n}%`,e.fill.parentElement?.setAttribute(`aria-valuenow`,String(n)),e.pct.textContent=`${n}%`,_i(e.done,d(t.doneBytes),`of ${d(t.totalBytes)}`),e.rate.textContent=t.bytesPerSec>0?`${d(t.bytesPerSec)}/s`:`—`,e.eta.textContent=t.timeLeft,_i(e.files,String(t.doneFiles),`of ${t.totalFiles}`)}function ta(e,t,n,r,i=!1){let a=document.createElement(`li`);a.className=`file-item`,a.id=n,a.title=r,a.innerHTML=`
    ${i?`<input type="checkbox" class="select-check" checked />`:``}
    <span class="file-name"></span>
    <span class="file-size">${d(t.size)}</span>
    <span class="file-status" data-role="status"></span>
    <span class="badge" data-role="badge" hidden></span>
    <span class="progress" data-role="progress-wrap" hidden><span data-role="progress"></span></span>
  `,a.querySelector(`.file-name`).textContent=t.name;let o=a.querySelector(`.select-check`);o?.setAttribute(`aria-label`,`Include ${t.name}`),e.appendChild(a);let s=a.querySelector(`[data-role="badge"]`),c=a.querySelector(`[data-role="progress-wrap"]`),l=a.querySelector(`[data-role="progress"]`),u=a.querySelector(`[data-role="status"]`);return{el:a,checkbox:o,setBadge(e,t){s.hidden=!1,s.textContent=e,s.className=`badge ${t}`},hideBadge(){s.hidden=!0},setStatus(e,t=``){u.textContent=e,u.className=`file-status ${t}`},setProgress(e,t=!1){c.hidden=!1,c.classList.toggle(`done`,t),l.style.width=`${(e*100).toFixed(1)}%`}}}var na=function({clientId:e,storageKey:t,instance:n=ht,redirectUri:r=()=>`${window.location.origin}${window.location.pathname}`,now:i=Date.now}){function a(){let e=sessionStorage.getItem(t);if(sessionStorage.removeItem(t),!e)return null;try{return JSON.parse(e)}catch{return null}}async function o(e){var t;let r=await fetch(`${n.oauth}/token/`,{method:`POST`,headers:{"Content-Type":`application/x-www-form-urlencoded`},body:new URLSearchParams(e).toString()});if(!r.ok){let e=await r.text().catch(()=>``);throw Error(`OAuth token request failed (HTTP ${r.status})${e?`: ${e.slice(0,300)}`:``}`)}return t=await r.json(),{accessToken:t.access_token,refreshToken:t.refresh_token,expiresAt:i()+t.expires_in*1e3}}return{async startLogin(i=e=>window.location.assign(e)){let a=sn(32),o=sn(16),s=await cn(a);{let e={verifier:a,state:o};sessionStorage.setItem(t,JSON.stringify(e))}let c=new URL(`${n.oauth}/authorize/`);c.searchParams.set(`response_type`,`code`),c.searchParams.set(`client_id`,e),c.searchParams.set(`redirect_uri`,r()),c.searchParams.set(`code_challenge`,s),c.searchParams.set(`code_challenge_method`,`S256`),c.searchParams.set(`state`,o),i(c.toString())},async handleRedirectCallback(){let t=new URL(window.location.href),n=t.searchParams.get(`code`),i=t.searchParams.get(`state`);if(!n||!i)return null;t.searchParams.delete(`code`),t.searchParams.delete(`state`),t.searchParams.delete(`scope`),window.history.replaceState({},``,t.toString());let s=a();return!s||s.state!==i?null:o({grant_type:`authorization_code`,code:n,redirect_uri:r(),client_id:e,code_verifier:s.verifier})},async ensureFreshToken(t){return i()<t.expiresAt-an||!t.refreshToken?t:o({grant_type:`refresh_token`,refresh_token:t.refreshToken,client_id:e})},async revokeToken(t){await fetch(`${n.oauth}/revoke_token/`,{method:`POST`,headers:{"Content-Type":`application/x-www-form-urlencoded`},body:new URLSearchParams({token:t.accessToken,token_type_hint:`access_token`,client_id:e}).toString()}).catch(()=>{})}}}({clientId:`KoQNdyPaJULkfRJXa9YSm6PTC29TLzEz8yZH3vNv`,storageKey:`bbqs-uploader.oauth-pkce.v1`}),{startLogin:ra,handleRedirectCallback:ia,ensureFreshToken:aa}=na;function oa(e){return na.revokeToken({...e,accessToken:e.refreshToken??e.accessToken})}async function sa(e,t,n){return await tn(e,t,n)}async function x(e,t,n){let{currentToken:r}=e;if(!r)return sa(e,t,n);let i=await r();if(!i)throw new b(`Not signed in.`,401);try{return await sa({...e,accessToken:i},t,n)}catch(a){if(!(a instanceof b)||a.status!==401)throw a;let o=await r(i);if(!o||o===i)throw a;return sa({...e,accessToken:o},t,n)}}var ca=`sourcedata/raw`,la=`${ca}/`,ua=`.transfer`,da=1e3,fa=50;async function pa(e){let t=new Map,n=`${la}${ua}/`,r=`/dandisets/${e.dandisetId}/versions/draft/assets/?path=${encodeURIComponent(la)}&metadata=false&order=path&page_size=${da}`;for(let i=0;r&&i<fa;i++){let i=await x(e,r);for(let e of i.results??[])typeof e.path==`string`&&typeof e.size==`number`&&!e.path.startsWith(n)&&t.set(e.path,e.size);r=nn(e,i.next)}return t}var ma=new Set([ua,`clip-extractor`]);function ha(e,t,n,r){return new Promise((i,a)=>{let o=new XMLHttpRequest;o.open(`PUT`,e),o.upload.onprogress=e=>{e.lengthComputable&&n(e.loaded)},o.onload=()=>{if(o.status>=200&&o.status<300){let e=(o.getResponseHeader(`ETag`)||``).replace(/"/g,``);if(!e){a(Error(`S3 accepted the part but the ETag response header is not readable. The storage bucket's CORS configuration must expose the ETag header for browser-based uploads to work.`));return}i(e)}else a(Error(`S3 part upload failed with HTTP ${o.status}`))},o.onerror=()=>a(Error(`Network error during S3 part upload (possibly a CORS rejection).`)),o.onabort=()=>a(r?.aborted?new v:Error(`The browser ended the S3 part upload.`)),r&&r.addEventListener(`abort`,()=>o.abort(),{once:!0}),o.send(t)})}async function ga(e,t,n,r,i=3){let a;for(let o=0;o<i;o++){ne(r);try{return await ha(e,t,n,r)}catch(e){if(a=e,te(e)||/ETag response header/.test(h(e)))throw e;n(0),await new Promise(e=>setTimeout(e,1500*2**o))}}throw a}var _a=3,eo=100,to=20;async function no(e,t,n,r,i,a){let o;try{o=await x(e,`/uploads/initialize/`,{method:`POST`,json:{contentSize:t.size,digest:{algorithm:`dandi:dandi-etag`,value:n},dandiset:e.dandisetId}})}catch(t){if(t instanceof b&&t.status===409){let t=await x(e,`/blobs/digest/`,{method:`POST`,json:{algorithm:`dandi:dandi-etag`,value:n}});return ne(a),i(1),{blobId:t.blob_id,reused:!0}}throw t}let s=o.upload_id,c=o.parts;if(c.length!==r.length)throw Error(`Server planned ${c.length} parts but this client computed ${r.length} — aborting.`);let l=Array(c.length).fill(0),u=Array(c.length),d=()=>{let e=l.reduce((e,t)=>e+t,0);i(Math.min(e/t.size,.999))};d(),await g(c,_a,async(e,n)=>{let i=r.at(e.part_number-1);if(!i||i.size!==e.size)throw Error(`Part ${e.part_number} size mismatch between client and server.`);let o=t.slice(i.offset,i.offset+i.size),s=await ga(e.upload_url,o,e=>{l[n]=e,d()},a);l[n]=i.size,d(),u[n]={part_number:e.part_number,size:e.size,etag:s}});let f=await x(e,`/uploads/${s}/complete/`,{method:`POST`,json:{parts:u}}),p=await fetch(f.complete_url,{method:`POST`,body:f.body}),m=await p.text();if(!p.ok||/<Error>/.test(m))throw Error(`S3 rejected the CompleteMultipartUpload request: ${m.slice(0,300)}`);let h=await x(e,`/uploads/${s}/validate/`,{method:`POST`});return i(1),{blobId:h.blob_id,reused:!1}}async function ro(e,t){let n=`/dandisets/${e.dandisetId}/versions/draft/assets/?path=${encodeURIComponent(t)}&metadata=false&page_size=${eo}`;for(let r=0;n&&r<to;r++){let r=await x(e,n),i=r.results?.find(e=>e.path===t);if(i)return i;n=nn(e,r.next)}return null}async function io(e,t,n,r,i){let a={path:t};i&&(a.encodingFormat=i);let o={blob_id:n,metadata:a};return r?x(e,`/dandisets/${e.dandisetId}/versions/draft/assets/${r}/`,{method:`PUT`,json:o}):x(e,`/dandisets/${e.dandisetId}/versions/draft/assets/`,{method:`POST`,json:o})}var ao={401:`Authentication failed: please sign in again.`,403:`Permission denied: your account cannot edit this dandiset.`,404:`Not found: check the dandiset ID (and that a draft version exists).`},oo=`This file can't be read. It may have been changed, moved or deleted, its drive may be disconnected, or you may not have permission to open it. When the other uploads are done, use "Change folder" to choose it again.`,so=0;function co(e,t,n,r=!1){let i=`file-${so++}`,a=ee([ca,...n.split(`/`).filter(Boolean)].join(`/`),function(e,t){let n=e.lastIndexOf(`.`),r=n>0,i=r?e.slice(0,n):e,a=r?e.slice(n).toLowerCase():``;return`${_(i,`file`,t)}${a}`}(t.name));return{row:ta(e,t,i,a,r),path:a}}async function lo(e,t,n,r,i,a,o){let s=ii(r);if(s.length)return e.setBadge(`Blocked`,`err`),e.setStatus(s.join(` `),`err`),o?.(t.size),`blocked`;let c=new AbortController;i.add(c);try{let i=await a.promise;e.setProgress(0),e.setBadge(`Uploading`,`upload`);let s=await ro(r,n);ne(c.signal);let{blobId:l,reused:u}=await no(r,t,i,a.parts,n=>{e.setProgress(n),e.setStatus(`${(n*100).toFixed(0)}%`),o?.(n*t.size)},c.signal);return ne(c.signal),await io(r,n,l,s?.asset_id??null,t.type||void 0),s?(e.setBadge(`Replaced`,`ok`),e.setStatus(u?`matched existing content`:`content updated`,`ok`)):(e.setBadge(`Done`,`ok`),e.setStatus(``,`ok`)),e.setProgress(1,!0),o?.(t.size),s?`replaced`:`done`}catch(n){return c.signal.aborted||te(n)?(e.setBadge(`Cancelled`,`warn`),`cancelled`):(c.abort(),o?.(t.size),console.error(n),await fo(n,e,t,r),`error`)}finally{i.delete(c)}}async function uo(e){try{return await e.slice(0,1).arrayBuffer(),!0}catch{return!1}}async function fo(e,t,n,r){if(t.setBadge(`Error`,`err`),!await uo(n)){t.setStatus(oo,`err`);return}let i=en(e,ao);if(r&&e instanceof b&&e.status===0)try{i+=` ${await rn(r)}`}catch{}t.setStatus(i,`err`)}var po=new URL(`ember-logo-BRFrWvat.png`,import.meta.url).href;function S(e,t){return e===1?t:`${t}s`}function mo(e){e.className=`remote-banner-icon-logo`;let t=document.createElement(`img`);t.src=po,t.alt=``,t.className=`remote-banner-logo`,e.replaceChildren(t)}function ho(e,t){e.remoteBanner.hidden=t===null,t&&(e.remoteBanner.classList.toggle(`checked`,t.kind===`checked`||t.kind===`browse`),e.remoteBanner.classList.toggle(`failed`,t.kind===`failed`),e.remoteRecheckBtn.hidden=t.kind===`checking`,t.kind===`checking`?(e.remoteBannerIcon.className=`remote-banner-spinner`,e.remoteBannerIcon.textContent=``,e.remoteBannerTitle.textContent=`Checking EMBER…`,e.remoteBannerBody.textContent=`Listing what is already in this dataset.`):t.kind===`failed`?(e.remoteBannerIcon.className=``,e.remoteBannerIcon.textContent=`⚠️`,e.remoteBannerTitle.textContent=`Couldn't check what's already on EMBER`,e.remoteBannerBody.textContent=`Everything below is treated as new; re-check to try again.`):t.files===0?(mo(e.remoteBannerIcon),e.remoteBannerTitle.textContent=`Nothing uploaded yet`,t.kind===`browse`?e.remoteBannerBody.textContent=`This dataset is currently empty; pick a base folder to start an initial upload.`:e.remoteBannerBody.textContent=`This dataset is currently empty.`):t.kind===`browse`?(mo(e.remoteBannerIcon),e.remoteBannerTitle.textContent=`On EMBER: ${t.files} ${S(t.files,`file`)} (${d(t.bytes)})`,e.remoteBannerBody.textContent=`Currently uploaded content; choose the matching base folder to submit new uploads.`):(mo(e.remoteBannerIcon),e.remoteBannerTitle.textContent=`Already on EMBER: ${t.files} ${S(t.files,`file`)} (${d(t.bytes)})`,e.remoteBannerBody.textContent=`Existing files are deselected below; re-select to replace the previous upload.`))}function go(e,t,n){e.checkbox&&(t.consumed?(e.checkbox.disabled=!0,e.el.classList.remove(`deselected`,`ignored`)):t.ignoredBy===null?(e.checkbox.disabled=!1,e.checkbox.title=``,e.checkbox.checked=t.checked,e.el.classList.toggle(`deselected`,!t.checked),e.el.classList.remove(`ignored`),t.remote===`uploaded`?(e.setBadge(`Uploaded`,`ok`),e.setStatus(t.checked?`will replace`:`already on EMBER`,t.checked?`warn`:``)):t.remote===`changed`?(e.setBadge(`Changed`,`warn`),e.setStatus(t.checked?`will replace`:`differs on EMBER`,t.checked?`warn`:``)):n?(e.setBadge(`New`,`upload`),e.setStatus(``)):(e.hideBadge(),e.setStatus(``))):(e.el.classList.add(`deselected`,`ignored`),e.checkbox.checked=!1,e.checkbox.disabled=!0,e.checkbox.title=`Excluded by ignore pattern "${t.ignoredBy}"`,e.setBadge(`Ignored`,`mute`),e.setStatus(``)))}function _o(e,t){for(let[n,r]of e){let e=t.get(n);e&&(r.checkbox.checked=e.selectable>0&&e.selected===e.selectable,r.checkbox.indeterminate=e.selected>0&&e.selected<e.selectable,r.checkbox.disabled=e.selectable===0,r.sizeEl.textContent=e.selectable===0?d(e.allBytes):e.selected===e.selectable?d(e.selectableBytes):`${d(e.selectedBytes)} of ${d(e.selectableBytes)}`)}}function es(e,t){let n=[];for(let[r,i]of e){let e=t.get(r);!e||e.files===0||e.uploaded<e.files||(i.setExpanded(!1),n.push(i))}return n}function ts(e,t){let n=document.createElement(`strong`);n.textContent=`${t.selectedFiles} of ${t.totalFiles} ${S(t.totalFiles,`file`)}`;let r=document.createElement(`strong`);r.textContent=d(t.selectedBytes),e.replaceChildren(n,` selected, `,r,` of ${d(t.totalBytes)}`)}function ns(e,t,n){e.replaceChildren(...t.map(e=>{let t=document.createElement(`span`);t.className=`ignore-chip`;let r=document.createElement(`span`);r.textContent=e;let i=document.createElement(`button`);return i.type=`button`,i.textContent=`✕`,i.setAttribute(`aria-label`,`Stop ignoring ${e}`),i.addEventListener(`click`,()=>n(e)),t.append(r,i),t}))}function rs(e){let t=e.replace(/[.+^${}()|[\]\\]/g,`\\$&`).replace(/\*/g,`[^/]*`).replace(/\?/g,`[^/]`);return RegExp(`^${t}$`)}function is(e,t,n){for(let r of e)if(r.endsWith(`/`)){let e=rs(r.slice(0,-1));if(t.split(`/`).filter(Boolean).some(t=>e.test(t)))return r}else if(r.includes(`/`)){let e=[t,n].filter(Boolean).join(`/`);if(rs(r).test(e))return r}else if(rs(r).test(n))return r;return null}function as(e){let t=e.split(`/`).filter(Boolean),n=[],r=``;for(let e of t)r=r?`${r}/${e}`:e,n.push(r);return n}var os=[`blocked`,`cancelled`,`error`,`replaced`,`done`],{planParts:ss,hashPart:cs,computeDandiEtag:ls}=hr({emptyFile:`Empty files cannot be uploaded to EMBER.`,fileChanged:`File changed on disk while it was scanned; please re-add it.`});function us(){return{at:new Date().toISOString(),ms:performance.now()}}function ds(e,t){let n=(performance.now()-e.ms)/1e3;return{startedAt:e.at,completedAt:new Date().toISOString(),MBps:n>0?f(t/n):0}}var fs=`1.1.0`;async function ps(e,t,n){let r=function(e){return`${la}${ua}/transfer-${e.replace(/[:.]/g,`-`)}.json`}(n),i=new File([JSON.stringify(t,null,2)],r.split(`/`).pop(),{type:`application/json`}),a=ss(i.size),o=await ls(i,a),s=await ro(e,r),{blobId:c}=await no(e,i,o,a,()=>{});await io(e,r,c,s?.asset_id??null,i.type)}var ms=6e4,hs=3e5,gs=1e3,_s=3e4;function ec({progress:e,build:t,send:n}){let r=null,i=null,a=!1,o=!1,s=!1,c,l=setTimeout(p,ms);async function u(e){try{return await n(e)}catch(e){return console.warn(`Failed to upload transfer report:`,e),!1}}async function d(){for(;a&&!o;){a=!1;let n=e();n!==r&&await u(t())&&(r=n)}}function f(){a=!0,i??=d().finally(()=>{i=null})}function p(){l=setTimeout(p,hs),f()}function m(){c=void 0,s&&(s=!1,c=setTimeout(m,_s),f())}return{fileErrored(){o||(s=!0,c??=setTimeout(m,gs))},async finish(){o=!0,clearTimeout(l),clearTimeout(c);let e=t();await i,await u(e)}}}function tc(e){let t={name:``,path:``,dirs:new Map,files:[]};for(let n of e){if(!n.relativeDir){t.files.push(n);continue}let e=n.relativeDir.split(`/`).filter(Boolean),r=t,i=``;for(let t of e){i=i?`${i}/${t}`:t;let e=r.dirs.get(t);e||(e={name:t,path:i,dirs:new Map,files:[]},r.dirs.set(t,e)),r=e}r.files.push(n)}return t}function nc(e){let t=e.files.reduce((e,t)=>e+t.file.size,0);for(let n of e.dirs.values())t+=nc(n);return t}var rc=300;function ic(){return new Promise(e=>requestAnimationFrame(()=>e()))}async function ac(e,t,n,r=()=>!0){let i=new Map,a=new Map,o=0;async function s(e,t){for(let n of e.files)i.set(n.file,t);for(let i of e.dirs.values()){if(!r())return;let e=nc(i),c=document.createElement(`li`);c.className=`dir-item`,c.innerHTML=`
        <div class="dir-row">
          <input type="checkbox" class="select-check" checked />
          <button type="button" class="dir-toggle" aria-expanded="true">
            <span class="dir-chevron" aria-hidden="true">▸</span>
            <span class="dir-name"></span>
            <span class="dir-size">${d(e)}</span>
          </button>
        </div>
        <ul class="dir-children"></ul>
      `,c.querySelector(`.dir-name`).textContent=`${i.name}/`;let l=c.querySelector(`.dir-children`),u=c.querySelector(`.dir-toggle`),f=e=>{l.hidden=!e,u.setAttribute(`aria-expanded`,String(e))};u.addEventListener(`click`,()=>f(!!l.hidden));let p=c.querySelector(`.select-check`);p.setAttribute(`aria-label`,`Include everything in ${i.path}/`),p.addEventListener(`change`,()=>n?.(i.path,p.checked)),a.set(i.path,{checkbox:p,sizeEl:c.querySelector(`.dir-size`),setExpanded:f}),t.appendChild(c),++o%rc===0&&await ic(),await s(i,l)}}return await s(tc(t),e),{targets:i,dirs:a}}function oc(e,t){let n=[e];for(let e=0;e<n.length;e++)for(let t of n[e].children)t instanceof HTMLLIElement&&t.classList.contains(`dir-item`)&&n.push(t.lastElementChild);let r=n.map(e=>Array.from(e.children).filter(e=>e.classList.contains(`file-item`))),i=r.map(()=>0),a=Math.max(0,t),o=r.map((e,t)=>t).filter(e=>r[e].length>0);for(;a>0&&o.length>0;){let e=[];for(let t of o){if(a===0)break;i[t]++,a--,i[t]<r[t].length&&e.push(t)}o=e}n.forEach((e,t)=>{let n=e.dataset.seeAll===void 0?i[t]:r[t].length;r[t].forEach((e,t)=>{e.hidden=t>=n}),lc(e,r[t].length-n)})}function sc(e){delete e.dataset.seeAll;for(let t of e.querySelectorAll(`ul[data-see-all]`))delete t.dataset.seeAll}function cc(e){e.dataset.seeAll=``;for(let t of e.children)t instanceof HTMLLIElement&&t.classList.contains(`file-item`)&&(t.hidden=!1);lc(e,0)}function lc(e,t){let n=e.querySelector(`:scope > .more-files`);if(t===0)n?.remove();else{if(!n){n=document.createElement(`li`),n.className=`more-files`;let t=document.createElement(`span`);t.className=`more-files-label`;let r=document.createElement(`button`);r.type=`button`,r.className=`see-all-files`,r.textContent=`[see all files]`;let i=e.parentElement?.querySelector(`:scope > .dir-row .dir-name`)?.textContent;r.setAttribute(`aria-label`,i?`See all files in ${i}`:`See all files`),r.addEventListener(`click`,()=>cc(e)),n.append(t,r),e.append(n)}n.querySelector(`.more-files-label`).textContent=`… ${t} more ${S(t,`file`)}`}}var uc=`bbqs-uploader.checksum-cache`,dc=1,C=`files`,fc=`lastUsed`,pc=10*2**20,mc=64;function hc(e){return new Promise((t,n)=>{e.onsuccess=()=>t(e.result),e.onerror=()=>n(e.error??Error(`IndexedDB request failed`))})}function gc(e,t){return!!(e[t>>3]&1<<(t&7))}function _c(e,t){e[t>>3]|=1<<(t&7)}function el(e,t){return e.partCount===t.length&&e.firstPartSize===t[0].size}function tl(e,t){if(e.length!==t.length)return!1;for(let n=0;n<e.length;n++)if(e[n]!==t[n])return!1;return!0}var w={windowMs:6e4,networkBytesPerSec:125e5,driveBytesPerSec:6e7,networkMaxSilenceMs:1e4,driveMaxSilenceMs:6e4,minSecondsLeft:3600,driveRuledOutFactor:3,minReadBytes:1e9,largeFileBytes:1e8,largeFileShare:.5,smallFileBytes:3e5,networkFadeMs:6e5,driveFadeMs:1/0,recoveryFactor:1.5,restateShare:.25},nl=1e3;function rl(e,t){let n=0,r=0,i=0,a=null;return{setRunning(e,t){a=t?a??e:null},add(o,s){let c=a===null||n===0?0:o-a;if(a=o,c>e)return;let l=Math.exp(-c/t);n=n*l+s,r=r*l+c,i+=c},bytesPerSec(){return i<w.windowMs||n===0?null:n/(r/1e3)}}}function il(e,t,n,r,i){let a=0,o=0,s=0,c=null,l=[],u=null,d=null,f=rl(r,i),p=rl(r,i),m=0,h=0,g=0;function _(){a=0,o=0,s=0,c=null,l=[],u=null,d=null,m=0}function ee(n){let r=l.at(-1);if(r&&s-r.time<nl)return;for(l.push({time:s,bytes:a,largeFileBytes:o});l.length>1&&l[1].time<=s-w.windowMs;)l.shift();let i=l[0],c=s-i.time,d=a-i.bytes;if(c<w.windowMs||d<=0)return;let f=d/(c/1e3),p=n/f,m=(o-i.largeFileBytes)/d;u=(u?f<t*w.recoveryFactor&&m>=w.largeFileShare/w.recoveryFactor:f<t&&p>w.minSecondsLeft&&m>=w.largeFileShare)?{side:e,bytesPerSec:f,secondsLeft:p}:null}return{reset(){_(),h=0,g=0,f=rl(r,i),p=rl(r,i)},shareDrive(){m=s},bytesPerSec(){return f.bytesPerSec()},recentSpeed(){let t=f.bytesPerSec(),n=p.bytesPerSec();if(d===null||t===null||n===null)return null;let r=Math.max(t,n);return{side:e,bytesPerSec:r,secondsLeft:d/r}},hadDriveToItself(){return l.length>0&&l[0].time>=m},overallBytesPerSec(e){return h>=e&&g>0?h/(g/1e3):null},addBytes(e,t,i){if(t===0)return;let u=c===null?0:e-c,d=Math.max(0,t);u<=r&&(s+=u,g+=u,h+=d),c=e,a+=d,f.add(e,d),i>=n&&p.add(e,d),i>=w.largeFileBytes&&(o===0&&a>d&&(l=[]),o+=d)},check(e,{status:t,bytesLeft:n}){for(let n of[f,p])n.setRunning(e,t===`running`);return t===`over`||n<=0?(_(),null):(d=n,c=t===`running`?c??e:null,ee(n),u)}}}function al({side:e,bytesPerSec:t,driveRuledOut:n}){let r=`${d(t)}/s`;return e===`drive`?`Your files are being read at about ${r}. A faster drive, or a faster connection to it (USB 3.0 or faster, Thunderbolt or wired network), may help.`:n?`Your upload is running at about ${r}, much slower than your drive can read. A wired or faster internet connection may help.`:`Your upload is running at about ${r}. The drive or the connection could be the cause.`}var ol=({file:e})=>e.size>=w.largeFileBytes;function sl(e){return e.sort((e,t)=>cl(e)-cl(t))}function cl(e){return ol(e)?Math.floor(Math.log2(e.file.size)):0}async function ll(e,t,n){let r=e.filter(ol).reverse(),i=e.filter(e=>!ol(e)).reverse();async function a(e,t){for(let r=e.pop()??t.pop();r;r=e.pop()??t.pop())await n(r)}await Promise.all(Array.from({length:t},(e,t)=>t===1?a(r,i):a(i,r)))}var ul={minSecondsLeft:3600,recoveryFactor:1.5,stalledAfterMs:12e4,maxCheckGapMs:65e3},dl=3600,fl=24*dl,pl=3,ml=.25,hl=30,gl=()=>({lastSampleTime:null,lastSampleBytes:0,bytesPerSec:0,firstProgressTime:null});function _l(e,t,n){if(e.lastSampleTime===null){e.lastSampleTime=t,e.lastSampleBytes=n;return}let r=(t-e.lastSampleTime)/1e3;if(r<ml)return;let i=(n-e.lastSampleBytes)/r,a=1-Math.exp(-r/pl);e.bytesPerSec+=a*(i-e.bytesPerSec),e.lastSampleTime=t,e.lastSampleBytes=n}function eu(e,t,{doneBytes:n,totalBytes:r,isActive:i}){let a=r>0&&n>=r,o=!a&&!i&&e.firstProgressTime!==null;a||o?e.lastSampleTime=null:_l(e,t,n),n>0&&(e.firstProgressTime??=t);let s=e.firstProgressTime===null||(t-e.firstProgressTime)/1e3<hl,{bytesPerSec:c}=e;return{bytesPerSec:c,timeLeft:function(e,t,n,r,i){return e?`done`:t||r<=0?`—`:n?`estimating…`:m(i/r)}(a,o,s,c,Math.max(0,r-n))}}var tu=6e4;function nu(e){return e<w.smallFileBytes?`small`:e<w.largeFileBytes?`medium`:`large`}function ru(e){let t={small:{files:0,bytes:0},medium:{files:0,bytes:0},large:{files:0,bytes:0}},n={ms:0,count:0,since:1/0},r={ms:0,count:0,since:1/0},i={ms:0,count:0,since:1/0},a=0,o=null;function s(e){let t=o===null?0:e-o;if(o=e,t>tu)return a;a+=t;let s=Math.exp(-t/w.networkFadeMs);for(let e of[n,r,i])e.ms*=s,e.count*=s;return a}function c(t,n){return n.count<=0||a-n.since<w.windowMs?null:t*n.ms/n.count/1e3/e}return{add(e,n){let r=t[nu(e)];r.files+=n,r.bytes+=e*n},start(e,t){let o=nu(t),c={small:r,medium:i,large:null}[o],l=o===`small`?t:1,u=s(e),d=0,f=null;return n.since=Math.min(n.since,a),{sent(e,t){let n=s(e)-u;u=a,f===null?d+=n:c&&(c.ms+=n,c.count+=(t-f)/l),c&&(c.since=Math.min(c.since,a)),f=t},done(e){d+=s(e)-u,n.ms+=d,n.count++}}},timeLeft({hash:e,upload:a,uploadBytesPerSec:o}){let{small:s,medium:l,large:u}=t,d=(e,t)=>e===null||o===null?e:Math.min(e,t/o),f=c(s.files+l.files,n),p=d(c(s.files,r),s.bytes),m=d(c(l.bytes,i),l.bytes),h=Math.max(s.bytes,l.bytes,u.bytes),g=h===u.bytes?a:h===l.bytes?m:f;return{seconds:Math.max(e??0,a??0,(f??0)+(p??0)+(m??0)),isMinimum:g===null}}}}var T=function(e,t=oe){return{key:e,load(){let n=re(e);if(!n)return null;try{let e=JSON.parse(n);return t(e)?e:null}catch(t){return console.warn(`Could not restore ${e}:`,t),null}},save(t){ie(e,t===null?null:JSON.stringify(t))}}}(`bbqs-uploader.settings.v1`),iu=0xa00000,au=[`sub-01`,`sub-02`,`sub-03`,`sub-04`,`ses-1`,`ses-2`,`ses-3`,`raw`,`processed`,`calibration`,`pilot`,`cohort-a`,`cohort-b`],ou=[`recording`,`clip`,`trace`,`scan`,`sample`,`log`,`frame`,`segment`,`session`],su=[`mp4`,`avi`,`mov`,`csv`,`json`,`dat`,`h5`,`png`,`wav`,`txt`];function cu(e){return e[Math.floor(Math.random()*e.length)]}function lu(e,t){let n=new File([],e);return Object.defineProperty(n,"size",{value:t,configurable:!0}),n}function uu(e){return Array.from({length:e},(e,t)=>({file:lu(function(e){return`${cu(ou)}-${String(e).padStart(3,`0`)}.${cu(su)}`}(t+1),Math.round(iu+Math.random()*0x18ff600000)),relativeDir:function(){let e=Math.floor(Math.random()*4);return Array.from({length:e},()=>cu(au)).join(`/`)}()}))}var du=600,fu=3e3;function pu(e,t,n,r){return new Promise((i,a)=>{if(n.aborted){a(new v);return}let o=performance.now(),s,c=()=>{cancelAnimationFrame(s),a(new v)};n.addEventListener(`abort`,c,{once:!0});let l=()=>{let a=Math.min(1,(performance.now()-o)/t);r(e*a),a>=1?(n.removeEventListener(`abort`,c),i()):s=requestAnimationFrame(l)};s=requestAnimationFrame(l)})}var mu=1048576;function hu(e){var t;let n=new URLSearchParams(e),r=e=>n.has(`test`)&&n.has(e),i=e=>r(e)?Math.floor(Number(n.get(e))||0):null,a=i(`num_datasets`),o=i(`remote_listing`),s=i(`mock_upload`),c=r(`slow_transfer`)?(t=n.get(`slow_transfer`))===`drive`?{side:`drive`,bytesPerSec:30*mu,driveRuledOut:!1}:{side:`network`,bytesPerSec:4*mu,driveRuledOut:t!==`unclear`}:null;return{signedOut:r(`signed_out`),datasets:a===null?null:function(e,t){return Array.from({length:Math.max(0,e)},(e,n)=>({identifier:`-${String(n+1).padStart(6,`0`)}`,title:`Incoming: Test dataset ${n+1}`,embargoed:t}))}(a,n.get(`embargoed`)!==`false`),humanSubjects:r(`human_subjects`),remoteListingCount:o!==null&&o>=0?o:null,mockUploadCount:s!==null&&s>0?s:null,freezeScan:r(`freeze_scan`),slowTransfer:c,paced:c??(r(`long_upload`)?{side:`network`,bytesPerSec:15*mu}:null),stalledUpload:r(`stalled_upload`),mockFailures:r(`failed_files`)?2:0}}var gu=Math.max(1,Math.min(navigator.hardwareConcurrency||4,8)),_u=function(e={}){let t=e.dbName??uc,n=e.maxBytes??pc,r=e.now??Date.now,i=null,a=!1,o=0,s=new Map,c=new Map,l=!1;function u(){return i??=new Promise((e,n)=>{if(typeof indexedDB>`u`){n(Error(`IndexedDB is not available.`));return}let r=indexedDB.open(t,dc);r.onupgradeneeded=()=>{r.result.createObjectStore(C,{keyPath:`key`}).createIndex(fc,`lastUsed`)},r.onsuccess=()=>{let t=r.result;d(t),e(t)},r.onerror=()=>n(r.error??Error(`IndexedDB request failed`))})}async function d(e){try{let t=await hc(e.transaction(C,`readonly`).objectStore(C).getAll());o+=t.reduce((e,t)=>e+t.bytes,0),p()}catch{}}function f(e,t){let n=(c.get(e)??Promise.resolve()).then(async()=>{if(!a)try{await t(await u())}catch{}});return c.set(e,n),n}function p(){l||o<=n||(l=!0,(async()=>{try{let e=(await u()).transaction(C,`readwrite`).objectStore(C).index(fc);await new Promise((t,r)=>{let i=e.openCursor();i.onerror=()=>r(i.error??Error(`IndexedDB cursor failed`)),i.onsuccess=()=>{let e=i.result;!e||o<=n?t():(o-=e.value.bytes,e.delete(),e.continue())}})}catch{}finally{l=!1}})())}async function m(e,t){return hc(e.transaction(C,`readonly`).objectStore(C).get(t))}async function h(e,t,n){t.bytes=t.digests.byteLength+t.present.byteLength+t.key.length*2+64,await hc(e.transaction(C,`readwrite`).objectStore(C).put(t)),o+=t.bytes-n,p()}async function g(e,t){let n=await m(e,t);n&&(await hc(e.transaction(C,`readwrite`).objectStore(C).delete(t)),o-=n.bytes)}function _(e){return f(e,async t=>{let n=s.get(e);if(!n||n.digests.size===0)return;s.delete(e);let{parts:i,digests:a}=n,o=await m(t,e),c=o?.bytes??0;o&&el(o,i)||(o={key:e,partCount:i.length,firstPartSize:i[0].size,digests:new ArrayBuffer(i.length*16),present:new Uint8Array(Math.ceil(i.length/8)),lastUsed:0,bytes:0});let l=new Uint8Array(o.digests);for(let[e,t]of a)l.set(t,(e-1)*16),_c(o.present,e-1);o.lastUsed=r(),await h(t,o,c)})}return{async get(e,t){let n=null;return await f(e,async i=>{let a=await m(i,e);if(!a)return;if(!el(a,t)){await g(i,e);return}a.lastUsed=r(),await h(i,a,a.bytes);let o=[];for(let e=0;e<t.length;e++)o.push(gc(a.present,e));n={digests:new Uint8Array(a.digests.slice(0)),present:o}}),n},putPart(e,t,n,r){let i=s.get(e);i&&i.parts.length===t.length||(i={parts:t,digests:new Map,sinceFlush:0},s.set(e,i)),i.digests.set(n,r.slice()),++i.sinceFlush>=mc&&(i.sinceFlush=0,_(e))},flush(e){return _(e)},discard(e){return s.delete(e),f(e,t=>g(t,e))},async clear(){s.clear();try{await hc((await u()).transaction(C,`readwrite`).objectStore(C).clear()),o=0}catch{}},close(){a=!0,s.clear(),i?.then(e=>e.close()).catch(()=>{})}}}(),ed=function(e,t){let n=[],r=[],i=new Map,a=[],o=0;function s(){let t=r.pop();if(t)return t;if(n.length<e){let e=function(e){let t=new Worker(new URL(new URL(`hash.worker-D4ubocJ0.js`,import.meta.url).href,``+import.meta.url),{type:`module`});return t.addEventListener(`message`,n=>e(t,n.data)),t}(d);return n.push(e),e}return null}function c(){for(;;){let e=a.find(e=>!e.queue||e.nextQueued<e.queue.length);if(!e?.queue)return;let t=s();if(!t)return;e.onStart?.(),e.onStart=void 0;let n=e.queue[e.nextQueued++],r=o++;i.set(r,{job:e,part:n,worker:t,lastBytes:0}),t.postMessage({type:`hash-part`,requestId:r,file:e.file,part:n})}}function l(e,n){e.settled=!0;let r=a.indexOf(e);r!==-1&&a.splice(r,1),e.removeAbortListener(),t&&e.cacheKey&&t.flush(e.cacheKey),n===null?e.resolve(fr(e.partDigests,e.parts.length)):e.reject(n);for(let[t,n]of i)n.job===e&&n.worker.postMessage({type:`cancel`,requestId:t})}function u(e,t){if(e.settled)c();else{if(t){let n=[];for(let r=0;r<e.parts.length;r++)t.present[r]?(e.partDigests.set(t.digests.subarray(r*16,(r+1)*16),r*16),e.partsDone++,e.bytesDone+=e.parts[r].size):n.push(e.parts[r]);if(n.length===0){let t=Math.floor(Math.random()*e.parts.length),n=e.parts[t];e.verify={part:n,expected:e.partDigests.slice(t*16,(t+1)*16)},e.partsDone--,e.bytesDone-=n.size,e.queue=[n]}else e.queue=n;e.bytesDone>0&&e.onProgress(e.bytesDone/e.file.size,!1)}else e.queue=e.parts;c()}}function d(e,t){let n=i.get(t.requestId);if(!n)return;let{job:a,part:o}=n;if(t.type===`progress`){if(a.settled)return;a.bytesDone+=t.bytesDone-n.lastBytes,n.lastBytes=t.bytesDone,a.onProgress(a.bytesDone/a.file.size,!0)}else i.delete(t.requestId),a.settled||(t.type===`done`?f(a,o,n.lastBytes,t.digest):t.type===`error`&&l(a,Error(t.message))),r.push(e),c()}function f(e,n,r,i){e.verify&&n===e.verify.part&&!tl(i,e.verify.expected)?(e.verify=void 0,t&&e.cacheKey&&(t.discard(e.cacheKey),t.putPart(e.cacheKey,e.parts,n.number,i)),e.partDigests.fill(0),e.partDigests.set(i,(n.number-1)*16),e.partsDone=1,e.bytesDone=n.size,e.queue=e.parts.filter(e=>e!==n),e.nextQueued=0,e.onProgress(e.bytesDone/e.file.size,!1),e.partsDone===e.parts.length&&l(e,null)):(e.verify=void 0,e.partDigests.set(i,(n.number-1)*16),t&&e.cacheKey&&t.putPart(e.cacheKey,e.parts,n.number,i),e.bytesDone+=n.size-r,e.onProgress(e.bytesDone/e.file.size,!0),e.partsDone++,e.partsDone===e.parts.length&&l(e,null))}return{hash(e,n,r,i,o,s){return new Promise((c,d)=>{if(i?.aborted){d(new v);return}let f={file:e,parts:n,queue:null,nextQueued:0,partDigests:new Uint8Array(n.length*16),partsDone:0,bytesDone:0,cacheKey:t?o:void 0,onProgress:r,onStart:s,settled:!1,resolve:c,reject:d,removeAbortListener:()=>{}};if(i){let e=()=>l(f,new v);f.removeAbortListener=()=>i.removeEventListener(`abort`,e),i.addEventListener(`abort`,e,{once:!0})}a.push(f),t&&o?t.get(o,n).then(e=>u(f,e),()=>u(f,null)):u(f,null)})}}}(gu,_u),E=function(){let e=le(ai);if(!e.account)throw Error(`Expected #${ai.oauthSigninBtn} to exist in the document`);return{...e.account,themeToggle:e.themeToggle,versionIndicator:e.versionIndicator,configForm:y(`config-form`),dandisetSelect:y(`dandiset-id`),dandisetMessage:y(`dandiset-message`),dandisetSingle:y(`dandiset-single`),dandisetSingleText:y(`dandiset-single-text`),dandisetEmbargoError:y(`dandiset-embargo-error`),humanSubjectsBanner:y(`human-subjects-banner`),humanSubjectsUnconfirmed:y(`human-subjects-unconfirmed`),humanSubjectsConfirmBtn:y(`human-subjects-confirm-btn`),humanSubjectsConfirmed:y(`human-subjects-confirmed`),progressSummary:y(`progress-summary`),progressHashFill:y(`progress-hash-fill`),progressHashPct:y(`progress-hash-pct`),progressHashDone:y(`progress-hash-done`),progressHashRate:y(`progress-hash-rate`),progressHashEta:y(`progress-hash-eta`),progressHashFiles:y(`progress-hash-files`),progressUploadFill:y(`progress-upload-fill`),progressUploadPct:y(`progress-upload-pct`),progressUploadDone:y(`progress-upload-done`),progressUploadRate:y(`progress-upload-rate`),progressUploadEta:y(`progress-upload-eta`),progressUploadFiles:y(`progress-upload-files`),slowTransferHint:y(`slow-transfer-hint`),slowTransferText:y(`slow-transfer-text`),stalledUploadText:y(`stalled-upload-text`),helpdeskLink:y(`helpdesk-link`),consultationLink:y(`consultation-link`),failedFilesHint:y(`failed-files-hint`),failedFilesText:y(`failed-files-text`),failedFilesBtn:y(`failed-files-btn`),slowTransferBtn:y(`slow-transfer-btn`),progressFooterLeft:y(`progress-footer-left`),progressFooterMid:y(`progress-footer-mid`),folderCard:y(`folder-card`),filesCard:y(`files-card`),loadRemoteBtn:y(`load-remote-btn`),dropzone:y(`dropzone`),dropzoneReject:y(`dropzone-reject`),browseFolderBtn:y(`browse-folder-btn`),folderInput:y(`folder-input`),folderSummary:y(`folder-summary`),folderSummaryName:y(`folder-summary-name`),folderSummaryStats:y(`folder-summary-stats`),changeFolderBtn:y(`change-folder-btn`),remoteBanner:y(`remote-banner`),remoteBannerIcon:y(`remote-banner-icon`),remoteBannerTitle:y(`remote-banner-title`),remoteBannerBody:y(`remote-banner-body`),remoteRecheckBtn:y(`remote-recheck-btn`),selectionBar:y(`selection-bar`),selectionSummary:y(`selection-summary`),selectAllBtn:y(`select-all-btn`),selectNoneBtn:y(`select-none-btn`),ignoreChips:y(`ignore-chips`),ignorePatternInput:y(`ignore-pattern-input`),ignorePatternAddBtn:y(`ignore-pattern-add`),fileList:y(`file-list`),destRoot:y(`dest-root`),remoteCheckToggle:y(`remote-check-toggle`),revealCountInput:y(`reveal-count`),revealCountValue:y(`reveal-count-value`),revealCountBubble:y(`reveal-count-bubble`),revealCountTicks:y(`reveal-count-ticks`),uploadBar:y(`upload-bar`),uploadAllBtn:y(`upload-all-btn`),cancelAllBtn:y(`cancel-all-btn`),resetAllBtn:y(`reset-all-btn`),viewDandisetLink:y(`view-dataset-link`),clearChecksumCacheBtn:y(`clear-checksum-cache-btn`),longUploadNote:y(`long-upload-note`),longUploadTime:y(`long-upload-time`),speedTipsBtn:y(`speed-tips-btn`),speedTipsModal:y(`speed-tips-modal`),speedTipsClose:y(`speed-tips-close`),whatsNew:mt()}}(),td=new Set,D=new Set,O=new Map,k=function(){let e=new Map,t=[],n=!1,r=e=>!e.consumed&&e.ignoredBy===null,i=e=>r(e)&&e.checked;function a(e){e.ignoredBy=is(t,e.relativeDir,e.file.name)}function o(e){e.deselectedByRemote&&(e.checked=!0),e.deselectedByRemote=!1,e.remote=null}return{add(t,n,r,i=!0){let o={file:t,relativeDir:n,path:r,checked:i,ignoredBy:null,remote:null,deselectedByRemote:!1,consumed:!1};return a(o),e.set(t,o),o},get(t){return e.get(t)},files(){return Array.from(e.values())},hasRemote(){return n},patterns(){return[...t]},setChecked(t,n){let i=e.get(t);i&&r(i)&&(i.checked=n,i.deselectedByRemote=!1)},setSubtreeChecked(t,n){let i=[];for(let a of e.values())r(a)&&(t===``||a.relativeDir===t||a.relativeDir.startsWith(`${t}/`))&&(a.deselectedByRemote=!1,a.checked!==n&&(a.checked=n,i.push(a)));return i},setPatterns(n){t=[...n];for(let t of e.values())a(t)},applyRemote(t){n=t.size>0;for(let n of e.values()){o(n);let e=t.get(n.path);e!==void 0&&(n.remote=e===n.file.size?`uploaded`:`changed`,n.remote===`uploaded`&&n.checked&&!n.consumed&&(n.checked=!1,n.deselectedByRemote=!0))}},clearRemote(){n=!1;for(let t of e.values())o(t)},summary(){let t=0,n=0,r=0,a=0;for(let o of e.values())o.consumed||(r++,a+=o.file.size,i(o)&&(t++,n+=o.file.size));return{selectedFiles:t,selectedBytes:n,totalFiles:r,totalBytes:a}},dirAggregates(){let t=new Map;for(let n of e.values())for(let e of as(n.relativeDir)){let i=t.get(e);i||(i={selectable:0,selected:0,selectableBytes:0,selectedBytes:0,files:0,allBytes:0,uploaded:0},t.set(e,i)),i.files++,i.allBytes+=n.file.size,n.remote===`uploaded`&&i.uploaded++,r(n)&&(i.selectable++,i.selectableBytes+=n.file.size,n.checked&&(i.selected++,i.selectedBytes+=n.file.size))}return t},consumeSelected(){let t=[];for(let n of e.values())i(n)&&(n.consumed=!0,t.push(n));return t},clear(){e.clear(),t=[],n=!1}}}(),nd=new Map,rd=new Map,A=0,j=new Set,M=0,N=()=>hu(window.location.search),{signedOut:id,freezeScan:ad,slowTransfer:od,paced:P,stalledUpload:sd}=N(),cd=N().mockFailures,F=!1;function ld(){return fd.size>0}function ud(){E.cancelAllBtn.hidden=!ld()&&D.size===0}var I=new Map,L=new Map,dd=new Map,fd=new Set,pd=null,md=new Map;function hd(e,t,n,r){cf||(cf=!0,window.setInterval(ep,500)),t.setBadge(`Waiting`,`mute`);let i=new AbortController;D.add(i),ud();let a=null,o=r(i.signal,()=>{t.setBadge(`Scanning`,`scan`),a=us()}),s=()=>{let t=L.get(e),n=sf.get(e)??0;t&&a&&n>0&&(t.checksum=ds(a,n))};o.then(()=>{I.has(e)&&(O.set(e,t),rf++,hf(e,e.size,!1),t.setBadge(`Scanned`,`mute`),s())}).catch(n=>{te(n)?t.setBadge(`Cancelled`,`warn`):fo(n,t,e),I.has(e)&&(nf+=e.size-(of.get(e)??0),B+=e.size,G.add(e.size,-1)),s()}).finally(()=>{t.setProgress(0),D.delete(i),ud()});let c={parts:n,promise:o};return I.set(e,c),c}function gd(e,t,n){if(ad)return function(e,t){return hd(e,t,[],(e,t)=>new Promise((n,r)=>{t(),e.addEventListener(`abort`,()=>r(new v),{once:!0})}))}(e,t);if(F)return function(e,t){return hd(e,t,[],async(n,r)=>(r(),await pu(e.size,_d(e,`drive`),n,n=>{t.setProgress(Math.min(.999,e.size>0?n/e.size:1)),hf(e,n,!1)}),`mock-etag`))}(e,t);let r;try{r=ss(e.size)}catch(n){let r=n instanceof Error?n:Error(String(n));return hd(e,t,[],()=>Promise.reject(r))}return hd(e,t,r,(i,a)=>{var o;return ed.hash(e,r,(n,r)=>{t.setProgress(n*.999),hf(e,n*e.size,r)},i,(o={relativeDir:n,name:e.name,size:e.size,lastModified:e.lastModified},`${o.relativeDir}/${o.name}|${o.size}|${o.lastModified}`),a)})}function _d(e,t){if(t===`network`&&sd)return 1/0;if(P?.side!==t)return function(e){let t=e/1048576,n=du+Math.log2(Math.max(1,t))*200;return Math.min(fu,Math.max(du,n))}(e.size);let n=t===`drive`?V:Math.min(V,gu);return e.size*n*1e3/P.bytesPerSec}async function ef(e,t,n,r){let i=new AbortController;td.add(i);try{if(await n.promise,e.setProgress(0),e.setBadge(`Uploading`,`upload`),await pu(t.size,_d(t,`network`),i.signal,n=>{let i=t.size>0?n/t.size:1;e.setProgress(i),e.setStatus(`${(i*100).toFixed(0)}%`),r?.(n)}),cd>0)throw cd--,Error(`This failure is made up.`);return e.setBadge(`Done`,`ok`),e.setStatus(``,`ok`),e.setProgress(1,!0),r?.(t.size),`done`}catch(n){return i.signal.aborted||te(n)?(e.setBadge(`Cancelled`,`warn`),`cancelled`):(r?.(t.size),e.setBadge(`Error`,`err`),e.setStatus(h(n),`err`),`error`)}finally{td.delete(i)}}var R=0,tf=0,z=0,nf=0,B=0,rf=0,V=0,af=()=>Object.fromEntries(os.map(e=>[e,0])),H=af(),of=new Map,sf=new Map,U=new Map,cf=!1,lf=gl(),uf=gl(),W=function(){let e={drive:il(`drive`,w.driveBytesPerSec,w.smallFileBytes,w.driveMaxSilenceMs,w.driveFadeMs),network:il(`network`,w.networkBytesPerSec,w.largeFileBytes,w.networkMaxSilenceMs,w.networkFadeMs)},t=null,n=!1;function r(n){if(!e.network.hadDriveToItself())return!1;let r=w.driveRuledOutFactor/(t?.driveRuledOut?w.recoveryFactor:1),i=e.drive.overallBytesPerSec(w.minReadBytes);return i!==null&&i>=n*r}function i(n,r,i){if(!n)return r;let a=e.network.recentSpeed();if(!a)return!i||t?.side===`drive`||function(t){let n=e.network.bytesPerSec();return n!==null&&t.bytesPerSec+n<w.driveBytesPerSec}(n)?n:null;let o=w.recoveryFactor,s=t?.side===`network`,c=t?.side===`drive`?o:s?1/o:1;if(a.secondsLeft<n.secondsLeft*c)return n;let l=w.driveBytesPerSec*(s?o:1);return r??(n.bytesPerSec+a.bytesPerSec<l?a:null)}function a({side:e,bytesPerSec:n}){return t?.side===e&&Math.abs(n-t.bytesPerSec)/t.bytesPerSec<w.restateShare?t.bytesPerSec:n}return{addBytes(t,n,r,i){e[n].addBytes(t,r,i)},check(o,s){let c=s.drive.status!==`over`;(c||n)&&e.network.shareDrive(),n=c;let l=i(e.drive.check(o,s.drive),e.network.check(o,s.network),s.network.status===`running`);return t=l&&{side:l.side,bytesPerSec:a(l),driveRuledOut:l.side===`network`&&r(l.bytesPerSec)}},bytesPerSec:t=>e[t].bytesPerSec(),secondsLeft:t=>e[t].recentSpeed()?.secondsLeft??null,reset(){e.drive.reset(),e.network.reset(),t=null,n=!1}}}(),df=function(){let e=null,t=0;return{sent(n){e=n,t=0},check(n,r){let i=e===null?0:n-e;return e=n,r?i<=ul.maxCheckGapMs&&(t+=i):t=0,t>=ul.stalledAfterMs},reset(){e=null,t=0}}}(),ff=function(){let e=null;function t({seconds:t,isMinimum:n}){if(!e||e.isMinimum!==n)return!1;let r=t/e.unit-e.count;return n?r>=0&&r<=1.25:Math.abs(r)<=Math.max(.75,e.count*.1)}function n({seconds:t,isMinimum:n}){return e?n||t>ul.minSecondsLeft/ul.recoveryFactor:t>ul.minSecondsLeft}return{update(r){if(!r||!n(r))return e=null,null;if(!e||!t(r)){let{seconds:t,isMinimum:n}=r,i=t<2*fl?dl:fl;e={count:n?Math.floor(t/i):Math.max(1,Math.round(t/i)),unit:i,isMinimum:n}}let{count:i,unit:a,isMinimum:o}=e;if(i===0)return``;let s=`${i} ${S(i,a===dl?`hour`:`day`)}`;return`${o?`At least`:`About`} ${s} left`}}}(),G=ru(gu),pf=!1;function mf(){pf||(pf=!0,requestAnimationFrame(()=>{pf=!1,ep()}))}function hf(e,t,n){if(!I.has(e))return;let r=Math.round(t),i=of.get(e)??0;tf+=r-i,n&&(W.addBytes(performance.now(),`drive`,r-i,e.size),sf.set(e,(sf.get(e)??0)+r-i)),of.set(e,r),mf()}function gf(e,t){if(!I.has(e))return;let n=Math.round(t),r=U.get(e)??0;if(!(U.has(e)&&r===e.size)){if(z+=n-r,t<e.size){let t=performance.now();W.addBytes(t,`network`,n-r,e.size),n>r&&df.sent(t)}U.set(e,n),mf()}}function _f(e,t,n,r,i){let a=eu(t,performance.now(),{doneBytes:n,totalBytes:R,isActive:i});ea(e,{doneBytes:n,totalBytes:R,doneFiles:r,totalFiles:V,...a})}function ep(){_f({fill:E.progressHashFill,pct:E.progressHashPct,done:E.progressHashDone,rate:E.progressHashRate,eta:E.progressHashEta,files:E.progressHashFiles},lf,tf,rf,D.size>0),_f({fill:E.progressUploadFill,pct:E.progressUploadPct,done:E.progressUploadDone,rate:E.progressUploadRate,eta:E.progressUploadEta,files:E.progressUploadFiles},uf,z,ng(),j.size>0);let e=[];H.done&&e.push(`${H.done} done`),H.error&&e.push(`${H.error} ${S(H.error,`error`)}`),H.cancelled&&e.push(`${H.cancelled} cancelled`),H.blocked&&e.push(`${H.blocked} blocked`),E.progressFooterLeft.textContent=e.join(`, `),E.progressFooterMid.textContent=H.replaced?`${H.replaced} replaced`:``;let t=F&&od?(od.side===`drive`?D:j).size>0?od:null:W.check(performance.now(),ap()),n=F?sd&&j.size>0:df.check(performance.now(),Array.from(j).some(rp));op(t&&al(t),n);let r=ff.update(ip());(function(e){E.longUploadNote.hidden=e===null,E.longUploadTime.hidden=!e,e&&E.longUploadTime.textContent!==e&&(E.longUploadTime.textContent=e)})(n?null:r),function(){let e=ap().network.status===`over`?tp():null;E.failedFilesHint.hidden!==(e===null)&&(E.failedFilesHint.hidden=e===null),e!==null&&E.failedFilesText.textContent!==e&&(E.failedFilesText.textContent=e)}()}function tp(){let{failed:e,elsewhere:t}=np(),n=e=>`${e} ${S(e,`file`)}`,r=`${n(e)} ${e===1?`was`:`were`} not uploaded`;if(t===0)return e>0?`${r}. Choose the folder again to send only what is missing.`:null;let i=`${n(t)} of an upload to another dataset ${t===1?`is`:`are`} left out here`,a=e+t===1?`it`:`them`;return`${e>0?`${r}, and ${i}`:i}. Choose the folder again to send ${a}.`}function np(){let e=E.dandisetSelect.value,t=sh?.kind===`checking`,n=0,r=0,i=0;for(let[a,{sizeBytes:o,status:s}]of L){let c=k.get(a);o===0||c?.ignoredBy||(s===`error`||s===`blocked`?n++:c?.remote===`uploaded`||(e&&!t&&md.get(a)!==e?i++:s===`cancelled`&&r++))}return{failed:n>0?n+r:0,elsewhere:i}}function rp(e){let t=U.get(e);return t!==void 0&&t<Math.round(e.size*.999)}function ip(){let{drive:e,network:t}=ap();if(t.status===`over`||t.bytesLeft<=0)return null;if(F&&P){let n=P.side===`drive`?e.status!==`over`:j.size>0,{bytesLeft:r}=P.side===`drive`?e:t;return n?{seconds:r/P.bytesPerSec,isMinimum:P.side===`drive`}:null}return G.timeLeft({hash:W.secondsLeft(`drive`),upload:W.secondsLeft(`network`),uploadBytesPerSec:W.bytesPerSec(`network`)})}function ap(){let e=D.size>0,t=j.size>0;return{drive:{status:e?`running`:`over`,bytesLeft:R-tf-nf},network:{status:t?`running`:e||ld()?`waiting`:`over`,bytesLeft:R-z-B}}}function op(e,t){let n=(e,t)=>{e.hidden!==t&&(e.hidden=t)};n(E.slowTransferHint,!e&&!t),n(E.stalledUploadText,!t),n(E.slowTransferText,t),n(E.slowTransferBtn,t),e&&E.slowTransferText.textContent!==e&&(E.slowTransferText.textContent=e)}var sp=20,cp=4;function lp(){E.revealCountInput.max=String(A);let e=[];for(let t=0;t<=sp;t++){let n=document.createElement(`span`);n.className=t%(sp/cp)===0?`tick major`:`tick`,n.style.left=`${t/sp*100}%`,e.push(n)}let t=new Set(Array.from({length:5},(e,t)=>Math.round(t*A/cp)));for(let n of t){let t=document.createElement(`span`);t.className=`tick-label`,t.style.left=A>0?`${n/A*100}%`:`0%`,t.textContent=String(n),e.push(t)}E.revealCountTicks.replaceChildren(...e),up()}function up(){let e=Number(E.revealCountInput.value),t=Number(E.revealCountInput.max);E.revealCountValue.textContent=String(e);let n=t>0?e/t:0;E.revealCountBubble.style.left=`calc(8px + (100% - 16px) * ${n})`}(function(e,t){e.textContent=`v${t}`})(E.versionIndicator,`1.3.42`),function(e,t){let{changelog:n,recentVersions:r=3,hash:i=`#changelog`,linkProtocols:a}=t,o=t.window??window,{button:s,dialog:c,close:l,content:u,showMore:d}=e,f=[],p=(e,t,n)=>{e.addEventListener(t,n),f.push(()=>e.removeEventListener(t,n))};ft(u,n,{limit:r,linkProtocols:a}),d.hidden=n.split(it).length-1<=r;let m={open(){c.open||c.showModal(),i&&o.location.hash!==i&&(o.location.hash=i.slice(1))},close(){c.close()},showAll(){ft(u,n,{linkProtocols:a}),d.hidden=!0},dispose(){for(let e of f.splice(0))e()}};return p(s,`click`,()=>m.open()),p(l,`click`,()=>m.close()),p(d,`click`,()=>m.showAll()),p(c,`click`,e=>{e.target===c&&m.close()}),i&&(p(c,`close`,()=>{if(o.location.hash!==i)return;let e=new URL(o.location.href);e.hash=``,o.history.replaceState({},``,e.toString())}),p(o,`hashchange`,()=>{o.location.hash===i&&m.open()}),o.location.hash===i&&m.open()),m}(E.whatsNew,{changelog:`# Changelog

## 1.3.42

#### 🐛 Bug Fix

- Kept the page from scrolling sideways on a phone when folders are nested several levels deep. The rows of the file list make better use of the width there, and where that is not enough, only the list scrolls sideways ([#145](https://github.com/brain-bbqs/bbqs-uploader/pull/145))
- Kept long folder sizes such as "149 GB of 201 GB" inside their row ([#145](https://github.com/brain-bbqs/bbqs-uploader/pull/145))

## 1.3.41

#### 🐛 Bug Fix

- Made the browser ask before you close the tab while your files are still being scanned. So far it only asked while a file was being sent, so an upload could end unnoticed ([#144](https://github.com/brain-bbqs/bbqs-uploader/pull/144))

## 1.3.40

#### 🚀 Enhancement

- Recorded the version of this app in the transfer reports (\`sourcedata/raw/.transfer/\`), because the meaning of some of their numbers has changed over time; their \`schemaVersion\` is 1.1.0 now ([#143](https://github.com/brain-bbqs/bbqs-uploader/pull/143))

## 1.3.39

#### 🏠 Internal

- Renamed what no longer went by the right name in the code: the slider that sets how many files are shown, the folder that a file is in, the dataset picker and what belongs to it, and two files ([#141](https://github.com/brain-bbqs/bbqs-uploader/pull/141))

## 1.3.38

#### 🚀 Enhancement

- Used the word "scan" on the page for one thing only, the reading of your files before their upload: the button at the bottom reads "Clear scan cache" now instead of "Clear checksum cache", a message about a changed file says "scanned" instead of "hashing", and the hint for dropping a folder says that its contents are "listed" first ([#140](https://github.com/brain-bbqs/bbqs-uploader/pull/140))

#### 🏠 Internal

- Called the same step "hash" in the names in the code, also in those of two files that were called after the etag ([#140](https://github.com/brain-bbqs/bbqs-uploader/pull/140))

## 1.3.37

#### 🏠 Internal

- Moved the speed and the time left of the scan and the upload into a module of its own with direct tests, and the drawing of their progress bars into another one, so that the preview of an upload in Storybook shows the page's own code and markup as well ([#139](https://github.com/brain-bbqs/bbqs-uploader/pull/139))

## 1.3.36

#### 🚀 Enhancement

- Checked your incoming datasets against a public list of data ingest task force members instead of asking a separate service, and named the task force as the people to ask for access ([#138](https://github.com/brain-bbqs/bbqs-uploader/pull/138))

## 1.3.35

#### 🏠 Internal

- Moved the drawing of the file list's rows, folders, selection summary, ignore patterns and Upload button into a module of its own, so that their previews in Storybook show the page's own code and markup instead of copies that had drifted from it ([#137](https://github.com/brain-bbqs/bbqs-uploader/pull/137))

## 1.3.34

#### 🏠 Internal

- Moved the banner about what is already on EMBER into a module of its own, so that its preview in Storybook shows the page's own code and markup instead of a copy ([#136](https://github.com/brain-bbqs/bbqs-uploader/pull/136))

## 1.3.33

#### 🏠 Internal

- Gave steps that the page's code repeated one helper each: listing what a dataset holds, stopping everything, clearing the file list, including or leaving out a folder, and the plural of a counted word ([#135](https://github.com/brain-bbqs/bbqs-uploader/pull/135))

## 1.3.32

#### 🐛 Bug Fix

- Kept a file from failing when the browser itself stopped sending its content, for example because you pressed the browser's Stop button while leaving the page; what was stopped is sent again ([#134](https://github.com/brain-bbqs/bbqs-uploader/pull/134))

#### 🏠 Internal

- Gave facts that were stated in several places one definition each: the folder that uploads land in, how an upload can end, how a cancelled one is told from a failed one, the size of a part's checksum, and that the archive's answers have a body ([#134](https://github.com/brain-bbqs/bbqs-uploader/pull/134))
- Replaced the app's own copies of what the shared packages offer: the step to the next page of a listing, and the checksum of a transfer report ([#134](https://github.com/brain-bbqs/bbqs-uploader/pull/134))

## 1.3.31

#### 🚀 Enhancement

- Showed a folder's name and size as soon as it has been read, before its files are listed ([#133](https://github.com/brain-bbqs/bbqs-uploader/pull/133))

#### 🐛 Bug Fix

- Fixed two folders being mixed, or the same files being listed twice, when a folder was dropped or chosen while another one was still being read or listed; the later one now replaces the earlier one ([#133](https://github.com/brain-bbqs/bbqs-uploader/pull/133))
- Fixed "Reset" and "Change folder" leaving part of a large folder behind, out of sight but still up for upload, when they were clicked while its files were still being listed ([#133](https://github.com/brain-bbqs/bbqs-uploader/pull/133))
- Fixed only a part of a large folder being offered for upload when the dataset was switched while its files were still being listed ([#133](https://github.com/brain-bbqs/bbqs-uploader/pull/133))
- Fixed the list of "Load from EMBER" being mixed with a folder, or with the list of another dataset, that was chosen while it was still loading ([#133](https://github.com/brain-bbqs/bbqs-uploader/pull/133))
- Added a message for a dropped folder that cannot be read, for example because of a subfolder that you may not open; before, nothing happened ([#133](https://github.com/brain-bbqs/bbqs-uploader/pull/133))

## 1.3.30

#### 🚀 Enhancement

- Scanned files one after another instead of all at the same time, so each one can be uploaded as soon as its own scan is done, and not close to the end of the whole scan. Small files go first, so that a huge one does not hold them up, and large ones are uploaded next to them. The files of an upload that you start while another one is being scanned wait until that scan is done ([#132](https://github.com/brain-bbqs/bbqs-uploader/pull/132))
- Showed on each file of an upload whether it is waiting, being scanned or scanned, and an error as soon as its scan fails ([#132](https://github.com/brain-bbqs/bbqs-uploader/pull/132))
- Showed the time left of an upload that takes hours as soon as files have been sent for a minute, and not only after the scan ([#132](https://github.com/brain-bbqs/bbqs-uploader/pull/132))
- Stopped naming the drive as the cause of a scan that is slow only because files are uploaded from the same drive at the same time ([#132](https://github.com/brain-bbqs/bbqs-uploader/pull/132))

#### 🐛 Bug Fix

- Fixed the time left in folders with many small files: it could be days for an upload of less than an hour, or missing for one of several hours ([#132](https://github.com/brain-bbqs/bbqs-uploader/pull/132))
- Showed the message about a stalled upload also when not even the first bytes of a file get through ([#132](https://github.com/brain-bbqs/bbqs-uploader/pull/132))
- Corrected the speeds of single files in the dataset's transfer reports: that of a scan no longer counts the time a file waited for its turn, nor the parts that were not read again because their checksum was saved earlier, and content that EMBER already had gets no upload speed ([#132](https://github.com/brain-bbqs/bbqs-uploader/pull/132))

## 1.3.29

#### 🚀 Enhancement

- Added a message when you switch to a dataset that lacks files of an upload to another one, with a button to choose the folder again and send them ([#131](https://github.com/brain-bbqs/bbqs-uploader/pull/131))

#### 🐛 Bug Fix

- Fixed files being left out of an upload without a word when the dataset was switched after a folder had been chosen: files that the former dataset already had stayed deselected, although the new one did not have them. Files that you deselected yourself stay deselected ([#131](https://github.com/brain-bbqs/bbqs-uploader/pull/131))

## 1.3.28

#### 🚀 Enhancement

- Added a message at the end of an upload in which files failed, with how many are missing and a button to choose the folder again and send only those ([#130](https://github.com/brain-bbqs/bbqs-uploader/pull/130))

## 1.3.27

#### 🐛 Bug Fix

- A file that was changed, moved or deleted after it was chosen, or whose drive was disconnected, now says so instead of reporting a network problem ([#129](https://github.com/brain-bbqs/bbqs-uploader/pull/129))

## 1.3.26

#### 🐛 Bug Fix

- Fixed "Cancel" leaving out files that were scanned and waiting their turn, which were uploaded anyway, and going away once the first of two overlapping uploads ended ([#127](https://github.com/brain-bbqs/bbqs-uploader/pull/127))
- Fixed "Cancel" still adding a file to the dataset when it was clicked just after the file's last part was sent, or while the archive looked up content it already had ([#127](https://github.com/brain-bbqs/bbqs-uploader/pull/127))
- Stopped a file that failed from sending the rest of its parts in the background, where neither "Cancel" nor "Reset" could stop them ([#127](https://github.com/brain-bbqs/bbqs-uploader/pull/127))

## 1.3.25

#### 🐛 Bug Fix

- Kept the sign-in alive during an upload, so files no longer fail when a batch takes longer than a sign-in lasts ([#128](https://github.com/brain-bbqs/bbqs-uploader/pull/128))
- Signing out now ends the sign-in on the archive completely, and in every open tab of the page ([#128](https://github.com/brain-bbqs/bbqs-uploader/pull/128))
- Fixed files being uploaded after a "Cancel", "Reset" or "Change folder" that came right after the click on "Upload" ([#128](https://github.com/brain-bbqs/bbqs-uploader/pull/128))

## 1.3.24

#### 🚀 Enhancement

- Added a note with the time left to uploads that take more than an hour, which asks to keep the tab open and the computer awake, and a message when nothing has been sent for two minutes ([#126](https://github.com/brain-bbqs/bbqs-uploader/pull/126))

## 1.3.23

#### 🚀 Enhancement

- Reworded the USB advice in the tips for faster uploads to start with the connections to use: USB 3.0 or faster (USB-A or USB-C) or Thunderbolt; the hint about a slow drive now names the same ones ([#119](https://github.com/brain-bbqs/bbqs-uploader/pull/119))

## 1.3.22

#### 🚀 Enhancement

- Kept the dataset's record of transfer speeds and failed files up to date while an upload runs, so an upload that is interrupted still leaves one behind ([#120](https://github.com/brain-bbqs/bbqs-uploader/pull/120))
- Named each \`sourcedata/raw/.transfer/transfer-<timestamp>.json\` report after the start of its upload instead of its end; the time a report was written is in its \`updatedAt\` field ([#120](https://github.com/brain-bbqs/bbqs-uploader/pull/120))

#### 🐛 Bug Fix

- Fixed a sign-out being undone when the sign-in was being renewed at that moment ([#120](https://github.com/brain-bbqs/bbqs-uploader/pull/120))
- Stopped counting the uploader's own reports among the files "Already on EMBER" ([#120](https://github.com/brain-bbqs/bbqs-uploader/pull/120))

## 1.3.21

#### 🚀 Enhancement

- Added a hint below the progress bars when a long upload runs slowly, which says whether the connection or the drive is slow where it can tell, and opens the tips for faster uploads ([#121](https://github.com/brain-bbqs/bbqs-uploader/pull/121))
- Moved the transfer speed recommendations from the top of the page into a window that opens from a "Tips for faster uploads" link ([#121](https://github.com/brain-bbqs/bbqs-uploader/pull/121))

## 1.3.20

#### 🏠 Internal

- Removed unused code and image files, and corrected code comments that described earlier behavior ([#123](https://github.com/brain-bbqs/bbqs-uploader/pull/123))

## 1.3.19

#### 🚀 Enhancement

- Published the JSON Schema of the transfer reports at the address it names, [upload.brain-bbqs.org/schemas/transfer-report.v1.schema.json](https://upload.brain-bbqs.org/schemas/transfer-report.v1.schema.json) ([#124](https://github.com/brain-bbqs/bbqs-uploader/pull/124))

#### 🐛 Bug Fix

- Corrected the message for an empty file, which named DANDI instead of EMBER, and the tooltip of "Clear checksum cache", since files are scanned when you click "Upload" ([#124](https://github.com/brain-bbqs/bbqs-uploader/pull/124))

## 1.3.18

#### 🏠 Internal

- Tried Argos in place of Chromatic for the visual snapshots, now covering Firefox and WebKit too; the app behaves as before ([#125](https://github.com/brain-bbqs/bbqs-uploader/pull/125))

## 1.3.17

#### 🐛 Bug Fix

- Fixed the upload counts after a "Reset" or "Change folder" during a running upload, which had carried over files of the old one ([#117](https://github.com/brain-bbqs/bbqs-uploader/pull/117))

## 1.3.16

#### 🐛 Bug Fix

- Stopped a background request that could only fail, sent when an upload was blocked because you were signed out ([#116](https://github.com/brain-bbqs/bbqs-uploader/pull/116))

#### 🏠 Internal

- Moved to Node.js 26 and current major versions of the development tools, with quarterly npm updates through Dependabot and type-checked tests ([#116](https://github.com/brain-bbqs/bbqs-uploader/pull/116))

## 1.3.15

#### 🏠 Internal

- Updated Vite, the build tool, to 8.4.4 ([#115](https://github.com/brain-bbqs/bbqs-uploader/pull/115))

## 1.3.14

#### 🏠 Internal

- Updated cross-spawn, a build dependency, to 7.1.2 ([#113](https://github.com/brain-bbqs/bbqs-uploader/pull/113))

## 1.3.13

#### 🚀 Enhancement

- Added a "[see all files]" link to the end of each folder's "… N more files" row, which shows every file in just that folder without moving the file-count slider ([#110](https://github.com/brain-bbqs/bbqs-uploader/pull/110))

## 1.3.12

#### 🏠 Internal

- Updated frontend build dependencies (npm group update) ([#108](https://github.com/brain-bbqs/bbqs-uploader/pull/108))

## 1.3.11

#### 🏠 Internal

- Updated frontend build dependencies (npm group update) ([#106](https://github.com/brain-bbqs/bbqs-uploader/pull/106))

## 1.3.10

#### 🐛 Bug Fix

- Fixed the page scrolling sideways on narrow phone screens, moving the title below the sign-in button and the "Change folder" button below the folder name when space runs out ([#100](https://github.com/brain-bbqs/bbqs-uploader/pull/100))

## 1.3.9

#### 🏠 Internal

- Moved the "What's New" modal onto the shared \`@brain-bbqs/ui\` package; nothing looks or behaves differently ([#99](https://github.com/brain-bbqs/bbqs-uploader/pull/99))

## 1.3.8

#### 🏠 Internal

- Moved the theme toggle, account menu, human-subjects confirmation and dropzone wiring onto the shared \`@brain-bbqs/ui\` package; nothing behaves differently ([#98](https://github.com/brain-bbqs/bbqs-uploader/pull/98))

## 1.3.7

#### 🏠 Internal

- Moved the page's styling onto the shared \`@brain-bbqs/ui\` stylesheet; nothing looks different ([#97](https://github.com/brain-bbqs/bbqs-uploader/pull/97))

## 1.3.6

#### 🐛 Bug Fix

- Fixed a folder picked while your datasets were still loading never being checked against EMBER, which left already-uploaded files selected for upload ([#96](https://github.com/brain-bbqs/bbqs-uploader/pull/96))

## 1.3.5

#### 🏠 Internal

- Moved sign-in and the EMBER archive client onto the shared \`@brain-bbqs/ember-client\` package; existing sign-ins carry over unchanged ([#95](https://github.com/brain-bbqs/bbqs-uploader/pull/95))

## 1.3.4

#### 🏠 Internal

- Moved the shared formatting, upload queue, path sanitization and storage helpers, and the shared test helpers, onto the \`@brain-bbqs/utils\` and \`@brain-bbqs/test-utils\` packages ([#94](https://github.com/brain-bbqs/bbqs-uploader/pull/94))

## 1.3.3

#### 🏠 Internal

- Updated the shared \`@brain-bbqs/config\` package to 0.2.0 ([#93](https://github.com/brain-bbqs/bbqs-uploader/pull/93))

## 1.3.2

#### 🏠 Internal

- Moved the build, lint, test and Storybook configuration onto the shared \`@brain-bbqs/config\` package ([#92](https://github.com/brain-bbqs/bbqs-uploader/pull/92))

## 1.3.1

#### 🏠 Internal

- Upgraded Vitest to v5 (and \`@vitest/coverage-v8\` to match), keeping mocks uncleared between tests in the same suite the way the app's boot-once test setup relies on ([#89](https://github.com/brain-bbqs/bbqs-uploader/pull/89))
- The Chromatic snapshots now capture each page at phone and tablet sizes in both orientations as well as desktop, and fail by naming any element that runs off the side of the screen ([#91](https://github.com/brain-bbqs/bbqs-uploader/pull/91))

## 1.2.3

#### 🐛 Bug Fix

- The ignore-pattern entry box and its Add button are now disabled once a batch has finished uploading, since none of the newly consumed files can be affected by ignore patterns anymore ([#81](https://github.com/brain-bbqs/bbqs-uploader/pull/81))

## 1.2.1

#### 🐛 Bug Fix

- The progress summary's per-phase ETA now reliably reads "done" once a phase completes; floating-point drift in the accumulated byte counters could previously leave it stuck on the placeholder dash even though every file had finished ([#79](https://github.com/brain-bbqs/bbqs-uploader/pull/79))

## 1.2.0

#### 🚀 Enhancement

- A selected folder's own name is now kept as the base of the upload path: its contents land under \`sourcedata/raw/<folder name>/\` instead of being unpacked directly into \`sourcedata/raw/\` ([#78](https://github.com/brain-bbqs/bbqs-uploader/pull/78))

## 1.1.9

#### 🐛 Bug Fix

- The read-only "Load from EMBER" browse no longer lists the dataset's \`clip-extractor/\` contents, which are tool outputs rather than uploaded material; they are now skipped the same way the app's internal transfer reports already were ([#77](https://github.com/brain-bbqs/bbqs-uploader/pull/77))

## 1.1.8

#### 🐛 Bug Fix

- Fixed the Dataset card's "View on EMBER" button sticking around after signing out mid-session, still pointing at the dataset that was selected before; signing out now clears the dataset selection along with the card's message, matching what a page reload already showed ([#76](https://github.com/brain-bbqs/bbqs-uploader/pull/76))

## 1.1.7

#### 🏠 Internal

- The dataset picker's admin-owner check no longer sends your EMBER sign-in token to the companion admin-check service; that service now answers from its own DANDI credentials, so your token only ever goes to EMBER itself ([#75](https://github.com/brain-bbqs/bbqs-uploader/pull/75))

## 1.1.6

#### 🐛 Bug Fix

- Fixed the dropzone's rejection message ("Individual files can't be uploaded on their own") sitting flush against the left edge instead of centered under the drop prompt ([#74](https://github.com/brain-bbqs/bbqs-uploader/pull/74))
- The same rejection message now splits onto two lines, putting "Drop the folder that contains them instead." on its own line below the explanation ([#74](https://github.com/brain-bbqs/bbqs-uploader/pull/74))

## 1.1.5

#### 🐛 Bug Fix

- Fixed the fixed corner watermark and bottom-left footer links overlapping card content once the window is too narrow to fit them in the margins; they now flow below the page instead of floating on top of it, and the redundant BBQS watermark logo (already shown in the header) is hidden ([#73](https://github.com/brain-bbqs/bbqs-uploader/pull/73))

## 1.1.4

#### 🚀 Enhancement

- Various style and quality of life improvements.

## 1.1.2

#### 🐛 Bug Fix

- "View on EMBER" now opens the dataset's file browser scrolled to where uploads actually land, instead of the dataset root ([#70](https://github.com/brain-bbqs/bbqs-uploader/pull/70))
- Dropped mentions of the internal \`sourcedata/raw\` archive path from the app's tooltips and labels; it's a behind-the-scenes detail, not something users need to track ([#70](https://github.com/brain-bbqs/bbqs-uploader/pull/70))

## 1.1.1

#### 🚀 Enhancement

- Added "🐛 Report a bug" and "💡 Request a feature" links to the bottom-left footer, pointing to the repo's new GitHub issue templates; the footer now stacks "✨ What's New", "🐛 Report a bug", "💡 Request a feature", and the version/cache-clearing row on their own lines ([#68](https://github.com/brain-bbqs/bbqs-uploader/pull/68))

## 1.1.0

#### 🚀 Enhancement

- Redesigned file selection around base folders: the dropzone now accepts exactly one dataset folder (dropping loose files shows an explanation instead of silently queueing them), the folder's own name is no longer part of the destination path (its contents land directly under \`sourcedata/raw/\`), and a compact summary row with a "Change folder" button replaces the dropzone once a folder is picked ([#66](https://github.com/brain-bbqs/bbqs-uploader/pull/66))
- Added include/exclude selection over the staged folder: per-file checkboxes, tri-state folder checkboxes with selected-of-total size rollups, Select all/none buttons, a live "N of M files selected" summary, and glob-style ignore patterns editable as chips (\`*.tmp\` matches filenames, \`scratch/\` matches any folder segment, patterns containing \`/\` match the full path); the Upload button now carries the live selection, e.g. "Upload 9 files (247 GB)" ([#66](https://github.com/brain-bbqs/bbqs-uploader/pull/66))
- The app now checks what already exists under \`sourcedata/raw/\` in the selected dataset and folds it into the tree: already-uploaded files (same path and size) start deselected with an "Uploaded" badge (re-checking one marks it "will replace"), size mismatches are flagged "Changed" and stay selected, and the rest are marked "New"; a banner summarizes the check with a Re-check button, switching datasets re-runs it, folders whose entire contents are already uploaded start collapsed (the reveal slider re-expands them), and a "Compare with EMBER" toggle (on by default) turns the whole check off for classic staging ([#66](https://github.com/brain-bbqs/bbqs-uploader/pull/66))
- File scanning (checksumming) now starts when "Upload" is clicked, for the selected files only, instead of on drop for everything, so staging a large folder that will be mostly excluded no longer reads every byte of it up front ([#66](https://github.com/brain-bbqs/bbqs-uploader/pull/66))
- Split the upload card in two: the folder picker (dropzone, then the picked-folder summary) is its own card, with everything file-selection in a second card below it; a new "Load from EMBER" button in the Dataset card fills that second card with a read-only browse of what the dataset already holds under \`sourcedata/raw/\`, as a reminder of which base folder to pick ([#66](https://github.com/brain-bbqs/bbqs-uploader/pull/66))

#### 🏠 Internal

- Added component stories for the redesigned selection UI (selection tree, remote contents banner, full upload card), built on the production modules with deterministic fixtures, and design notes in \`docs/file-management-redesign.md\` ([#66](https://github.com/brain-bbqs/bbqs-uploader/pull/66))
- New unit suites for the selection model and the archive-listing client, integration coverage of the selection tree, the archive diff, and ignore patterns, plus a boot smoke test that runs \`src/main.ts\` against the real \`index.html\` markup (raising the coverage ratchet to statements 75, branches 65, functions 74, lines 76) ([#66](https://github.com/brain-bbqs/bbqs-uploader/pull/66))

## 1.0.8

#### 🚀 Enhancement

- Added a human-subjects compliance gate: when the selected dataset's draft description contains the phrase \`CONTAINS HUMAN SUBJECTS\`, a red warning banner appears below the speed tips requiring the user to confirm their data is de-identified and covered by their institution's IRB approval, with the drag-and-drop area hidden and the upload button disabled until they click "I confirm"; each dataset only needs confirming once per session ([#61](https://github.com/brain-bbqs/bbqs-uploader/pull/61))

#### 🏠 Internal

- Roughly doubled unit test coverage (statements 31% to 64%): new suites for \`api.ts\` (including all four \`diagnoseCors\` verdicts), \`s3-upload.ts\` (retry/backoff, abort, missing-ETag), \`upload-pipeline.ts\` (409 blob reuse, part mismatches, pagination), \`transfer-report.ts\`, \`errors.ts\`, the \`etag-worker.ts\` hash pool (round-robin, cache hits, stale-record verification, cancellation) and its worker script, plus the \`elements\`, \`fileRow\`, \`connection\`, \`dropzone\`, and \`processFile\` UI modules; also covered the previously untested halves of \`settings.ts\` and \`mockUpload.ts\` ([#60](https://github.com/brain-bbqs/bbqs-uploader/pull/60))
- Raised the coverage ratchet thresholds to match (statements 60, branches 57, functions 63, lines 60); \`src/main.ts\` remains the one uncovered file ([#60](https://github.com/brain-bbqs/bbqs-uploader/pull/60))
- Gave the 67 MB out-of-order etag oracle test an explicit 60s timeout so it cannot flake on slow CI containers ([#60](https://github.com/brain-bbqs/bbqs-uploader/pull/60))

## 1.0.6

#### 🏠 Internal

- Widened Vitest coverage to all of \`src/\` (was \`src/lib/\` only), added a \`json\` reporter, and set ratchet thresholds (statements 30, branches 25, functions 34, lines 30) just below current levels so a coverage regression fails locally and in CI before the Codecov upload ([#57](https://github.com/brain-bbqs/bbqs-uploader/pull/57))
- Moved the deterministic gates into their own fail-fast Lint workflow (typecheck, lint, unit tests with coverage, Codecov upload, with the upload now pointing at \`coverage/lcov.info\` explicitly), leaving the Test workflow with just the Playwright \`integration\` job, so browser runs never block the coverage upload ([#57](https://github.com/brain-bbqs/bbqs-uploader/pull/57))
- Tightened ESLint to type-aware linting: \`recommended-type-checked\` over \`src/\` and \`configs/\` via \`projectService\`, plus \`no-floating-promises\`, \`no-misused-promises\`, \`no-explicit-any\`, \`no-unnecessary-condition\`, \`await-thenable\`, \`complexity\` (max 15), and \`max-depth\` (max 4); fixed the violations this surfaced (unsafe \`JSON.parse\` typing, promise rejections without \`Error\` reasons, promise-returning event handlers, unnecessary type assertions/conditions, and three functions refactored below the complexity cap) ([#57](https://github.com/brain-bbqs/bbqs-uploader/pull/57))
- Added ESLint and typescript-eslint as pinned devDependencies with an \`npm run lint\` script ([#57](https://github.com/brain-bbqs/bbqs-uploader/pull/57))
- Converted the pre-commit \`eslint\` hook from an isolated mirrors-eslint environment to a local hook that runs the repo's own eslint from \`node_modules\`, so pre-commit and \`npm run lint\` share one environment; type-aware rules need the app's dependency types, which an isolated hook environment cannot see (TypeScript ignores \`NODE_PATH\`), and its run had pushed a wrong auto-fix. pre-commit.ci skips the hook (it cannot run \`npm ci\`); the \`npm run lint\` CI step enforces linting ([#57](https://github.com/brain-bbqs/bbqs-uploader/pull/57))
- Added optional Stryker mutation testing (\`npm run test:mutation\`, config at \`configs/stryker.config.json\`); not a CI gate since it is slow, and mutation score, not raw coverage, is the real signal of test quality ([#57](https://github.com/brain-bbqs/bbqs-uploader/pull/57))

## 1.0.5

#### 🚀 Enhancement

- Added Google Analytics (\`gtag.js\`), gated behind a cookie-consent banner shown on first visit; declining or leaving the banner unanswered never loads GA or sets a cookie, and the choice is stored in \`localStorage\` under \`bbqs-uploader.analytics-consent\` and re-checked on every page load ([#56](https://github.com/brain-bbqs/bbqs-uploader/pull/56))

## 1.0.4

#### 🐛 Bug Fix

- Fixed the upload progress bar's speed/time-left estimate getting skewed when "Upload" is pressed before every file has finished scanning: a few small files finishing their scan and starting to transfer while larger files are still mid-scan no longer reads as a stall in the rate tracker ([#55](https://github.com/brain-bbqs/bbqs-uploader/pull/55))
- Capped the displayed "time left" estimate at "> 12 hours" instead of showing an ever-growing hour count ([#55](https://github.com/brain-bbqs/bbqs-uploader/pull/55))

## 1.0.3

#### 🚀 Enhancement

- Added transfer speed tracking: each "Upload" batch now posts a timestamped \`transfer-<timestamp>.json\` report to a hidden \`sourcedata/raw/.transfer/\` directory, recording per-file checksum and upload throughput (in MB/s) plus a session summary, using the same checksum/upload pipeline as any other asset ([#54](https://github.com/brain-bbqs/bbqs-uploader/pull/54))
- Recorded a null checksum/upload entry in the transfer report for a file cancelled before it processed a single chunk/byte, instead of a misleadingly-omitted field; a cancellation with partial progress still records the rate achieved up to that point ([#54](https://github.com/brain-bbqs/bbqs-uploader/pull/54))
- Added \`src/schemas/transfer-report.v1.schema.json\`, a JSON Schema documenting the transfer report's shape as an external contract for anything reading these files back out of \`sourcedata/raw/.transfer/\`. Named "report" rather than "manifest": it's a per-batch performance record, not a listing of what was uploaded (DANDI's own asset listing already covers that) ([#54](https://github.com/brain-bbqs/bbqs-uploader/pull/54))
- Added a \`schemaVersion\` field to the transfer report schema and every generated instance, and put the schema's own major version in its filename/\`$id\` (\`transfer-report.v1.schema.json\`), so a future shape change can be told apart from older reports already sitting in the archive ([#54](https://github.com/brain-bbqs/bbqs-uploader/pull/54))

#### 🐛 Bug Fix

- Skipped uploading the transfer report when "Reset" was clicked mid-upload, instead of posting a stale, empty one from the just-cleared state ([#54](https://github.com/brain-bbqs/bbqs-uploader/pull/54))

## 1.0.2

#### 🚀 Enhancement

- Hid the dropzone card once files are queued, instead of leaving it visible above the file list alongside the progress bars ([#53](https://github.com/brain-bbqs/bbqs-uploader/pull/53))

## 1.0.1

#### 🐛 Bug Fix

- Blocked uploads to a dandiset that is not embargoed, instead of allowing direct uploads to any dandiset the user owns. The dataset picker now tracks each incoming dandiset's embargo status, showing a single error card below the dataset dropdown/name and disabling the "Upload" button (with a "not-allowed" cursor on hover and a greyed-out look) when the selected dandiset isn't embargoed, instead of surfacing the same message on every file row ([#52](https://github.com/brain-bbqs/bbqs-uploader/pull/52))
- Fixed the Dataset card's dropdown/name shrinking to a narrower column whenever the new embargo error card was also visible below it, a side effect of that section's grid using multiple auto-fit columns instead of one ([#52](https://github.com/brain-bbqs/bbqs-uploader/pull/52))

#### 🚀 Enhancement

- Moved the dandiset ID to the front of each dropdown option (e.g. \`(000123) Incoming: Lab Name\`) instead of trailing the title in parentheses ([#52](https://github.com/brain-bbqs/bbqs-uploader/pull/52))

## 1.0.0

#### 🚀 Enhancement

- Restyled the "View dataset" link in the Dataset card heading as a filled "View on EMBER" button, matching the archive's flame-red accent instead of a plain underlined text link ([#50](https://github.com/brain-bbqs/bbqs-uploader/pull/50))
- Renamed the footer's "Clear scan cache" button to "Clear checksum cache" (and its confirmation text to "Checksum cache cleared"), matching the digest it actually clears ([#50](https://github.com/brain-bbqs/bbqs-uploader/pull/50))
- Normalized the bottom-left footer text (version link, separator dots, "What's New", "Clear checksum cache") to a single font size and bolded it, instead of three slightly different sizes at normal weight ([#50](https://github.com/brain-bbqs/bbqs-uploader/pull/50))

#### 🏠 Internal

- Pointed the PR preview bot's posted links and the live test injection links in \`docs/README.md\` at the new \`upload.brain-bbqs.org\` custom domain instead of the old \`brain-bbqs.github.io/bbqs-uploader\` GitHub Pages URL, now that #49 configured a custom domain for the whole Pages site ([#50](https://github.com/brain-bbqs/bbqs-uploader/pull/50))
- Dropped the \`www.\` prefix from the custom domain in \`public/CNAME\`: \`www.upload.brain-bbqs.org\` doesn't resolve, only the bare \`upload.brain-bbqs.org\` does ([#50](https://github.com/brain-bbqs/bbqs-uploader/pull/50))

## 0.1.14

#### 🚀 Enhancement

- Added a "Request a consultation from our Tech Support Team to attempt to improve your transfer speeds" link to the speed tips card, opening a prepopulated Q&A discussion post on the [brain-bbqs GitHub Discussions](https://github.com/orgs/brain-bbqs/discussions) page ([#51](https://github.com/brain-bbqs/bbqs-uploader/pull/51))
- Moved the "1,000 Mbps is recommended for contents over 100 GB" note out of the speed tips card title and into its own subtitle line ([#51](https://github.com/brain-bbqs/bbqs-uploader/pull/51))

## 0.1.13

#### 🏠 Internal

- Documented the expected \`409 (Conflict)\` DevTools console lines from \`POST /uploads/initialize/\` when re-uploading already-archived content: the 409 is the server dedup fast-path working as intended, the browser itself logs every non-2xx response and pages cannot suppress it, and the previously tried \`/blobs/digest/\` pre-check stays reverted because it swapped the noise onto every genuinely new upload and was racy (the official dandi-cli dropped the same pre-check in [dandi/dandi-cli#494](https://github.com/dandi/dandi-cli/issues/494)); a server-side fix is tracked upstream in [dandi/dandi-archive#1813](https://github.com/dandi/dandi-archive/issues/1813). Notes added at the 409 handler in \`upload-pipeline.ts\` and in a new "Expected console noise" section of \`docs/README.md\`, including how to hide the lines in DevTools while testing ([#48](https://github.com/brain-bbqs/bbqs-uploader/pull/48))

#### 🐛 Bug Fix

- Hid the dropzone (drag-and-drop / browse files / browse folder) until the user is signed in, instead of letting a signed-out visitor drop files that could never actually upload ([#47](https://github.com/brain-bbqs/bbqs-uploader/pull/47))
- Hid the entire upload card (not just the dropzone) for a signed-out visitor with nothing queued, instead of leaving an empty bordered box on the page; it still reappears if a file was queued before a mid-session sign-out, showing the resulting "Blocked" row ([#47](https://github.com/brain-bbqs/bbqs-uploader/pull/47))

## 0.1.11

#### 🐛 Bug Fix

- Hitting "Cancel" no longer leaves the scanning/uploading summary bars' speed and time-left estimates climbing without bound: the rate tracker kept resampling a stalled byte count every tick once a cancelled phase stopped making progress, decaying the smoothed speed toward 0 and sending the "time left" estimate toward infinity. The summary bars now freeze in place (at whatever percentage cancellation actually landed on) instead of continuing to grow the estimate, or (for a cancellation specifically, as opposed to a real per-file error) jumping straight to 100%/"done" ([#45](https://github.com/brain-bbqs/bbqs-uploader/pull/45))

## 0.1.10

#### 🚀 Enhancement

- Added a "Reset" button to the far right of the upload bar that clears the file queue back to the empty state, cancelling any in-progress scanning or uploading first ([#44](https://github.com/brain-bbqs/bbqs-uploader/pull/44))
- Added a "Clear scan cache" button next to the version/What's New links that forgets every cached file scan digest, so the next drop of any file re-scans it from scratch ([#44](https://github.com/brain-bbqs/bbqs-uploader/pull/44))

#### 🐛 Bug Fix

- Fixed a bug where clicking "Reset" while an upload batch was still running left the rest of that batch reading from bookkeeping Reset had already cleared, surfacing a spurious "Cannot read properties of undefined (reading 'promise')" error in the console for files that were mid-queue at the time ([#44](https://github.com/brain-bbqs/bbqs-uploader/pull/44))

## 0.1.9

#### 🚀 Enhancement

- The BBQS logo in the header now links to brain-bbqs.org
- Redesigned the dropped-file tree: directory rows now trace a connector rail down to their children and drop the item-count figure, for a more compact, VS Code explorer-style layout
- The "Scanning" and "Uploading" progress bars now each get their own color (teal and indigo, respectively), mirrored in the bar title, its percentage, and a small lead-in dot, so the two phases are distinguishable at a glance instead of sharing one color at two widths; each row's own badge and mini progress bar now pick up the same coloring while that row is scanning or uploading

## 0.1.8

#### 🐛 Bug Fix

- The "Sign in with EMBER" button no longer flashes on refresh for an already-signed-in visitor; a pre-paint script in \`index.html\` now hides it before first paint when stored OAuth tokens are found, matching the existing theme-flash fix ([#42](https://github.com/brain-bbqs/bbqs-uploader/pull/42))
- Fixed a layout jump that the button fix above exposed: the theme toggle used to shift sideways once the signed-in avatar popped in after the sign-in button was hidden, since the header's \`oauth-row\` is right-aligned. The avatar's (still-empty) slot is now reserved before first paint too, alongside the button ([#42](https://github.com/brain-bbqs/bbqs-uploader/pull/42))

## 0.1.6

#### 🐛 Bug Fix

- The "Incoming dataset" dropdown now always ranks its options by ascending integer dandiset id (oldest first), instead of the archive's title order ([#39](https://github.com/brain-bbqs/bbqs-uploader/pull/39))
- Manually picking a different dataset from the "Incoming dataset" dropdown now actually persists across reloads; the dropdown's \`change\` handler previously only refreshed the OAuth token and "View dataset" link without saving the new selection, so a reload always reverted to whichever dataset was auto-selected the first time the list loaded ([#39](https://github.com/brain-bbqs/bbqs-uploader/pull/39))

## 0.1.5

#### 🐛 Bug Fix

- Device-specific hidden files (\`.DS_Store\`, \`Thumbs.db\`, \`desktop.ini\`, AppleDouble \`._*\` sidecar files, \`$RECYCLE.BIN\`, etc.) dropped or selected as part of a folder are now filtered out before upload, instead of only VCS folders like \`.git\` ([#38](https://github.com/brain-bbqs/bbqs-uploader/pull/38))
- \`.noannex\` is now also filtered out alongside \`.git\`, \`.datalad\`, and \`.git-annex\` ([#38](https://github.com/brain-bbqs/bbqs-uploader/pull/38))
- Python cache/tooling artifacts (\`__pycache__/\`, \`*.pyc\`, \`*.pyo\`, \`.pytest_cache/\`, \`.mypy_cache/\`, \`.ruff_cache/\`, \`.ipynb_checkpoints/\`) dropped or selected as part of a folder are now filtered out before upload as well, since many uploaders work in Python environments ([#38](https://github.com/brain-bbqs/bbqs-uploader/pull/38))
- Dropping a folder containing an empty (0-byte) file no longer breaks the batch: planning the upload parts for such a file used to throw synchronously mid-scan, silently aborting the rest of that drop so every subsequent file, and the expand-depth slider, never appeared ([#38](https://github.com/brain-bbqs/bbqs-uploader/pull/38))

## 0.1.4

#### 🏠 Internal

- Pre-production cleanup pass: removed dead code left over from earlier iterations (the unused \`VideoProbeResult\` type, the never-called \`HashPool.terminate()\`, the test-only \`directEntryCount\`/\`maxDirectEntries\` tree helpers, the unused \`ApiError.body\` field and \`apiFetch\` \`expectJson\` option, and unused CSS rules for \`label\`s, text inputs, \`button.hint\`, \`.help\`, \`.sr-only\`, and \`button:disabled\` from the pre-OAuth form era) ([#36](https://github.com/brain-bbqs/bbqs-uploader/pull/36))
- Renamed the \`localStorage\`/\`sessionStorage\` keys from the pre-rename \`dandi-mp4-uploader.*\` prefix to \`bbqs-uploader.*\`, matching the IndexedDB name; existing visitors are signed out once and lose their stored theme choice ([#36](https://github.com/brain-bbqs/bbqs-uploader/pull/36))
- Linting and formatting now run exclusively through pre-commit in isolated environments: added an eslint hook (\`mirrors-eslint\`, typescript-eslint recommended, config at \`configs/eslint.config.cjs\`), and removed the broken \`lint\` script, the \`format\`/\`format:check\` scripts, and the eslint/prettier devDependencies; pre-commit.ci enforces the hooks on PRs ([#36](https://github.com/brain-bbqs/bbqs-uploader/pull/36))
- Deduplicated repeated logic: one shared bounded-concurrency \`runQueue\` (previously implemented separately in \`main.ts\` and the part-upload pool), one shared scaffold for real/mock hashing setup, \`yieldToMain\` defined once, mock-animation helpers moved next to the other mock-upload code, one shared Playwright config base, and shared integration-test helpers for dropping files, seeding the theme, and mocking the upload API ([#36](https://github.com/brain-bbqs/bbqs-uploader/pull/36))
- Bumped the pre-commit prettier hook from 3.1.0 to 3.9.5, extended typecheck to cover the Chromatic and Storybook configs, and ignored \`storybook-static/\` ([#36](https://github.com/brain-bbqs/bbqs-uploader/pull/36))

## 0.1.2

#### 🚀 Enhancement

- Added a "Recommendations for optimal transfer speed" box below the subtitle (SSD storage, wired Ethernet, Fiber internet, and a link to check baseline upload speed) ([#34](https://github.com/brain-bbqs/bbqs-uploader/pull/34))

## 0.1.1

#### 🚀 Enhancement

- The dropzone prompt now ends with explicit "files" and "folder" browse links: clicking "folder" opens the browser's folder picker (recursive, same as dragging a folder onto the box), while "files" and clicks anywhere else on the box open the plain file picker as before. Folders no longer have to be dragged in to be selected ([#33](https://github.com/brain-bbqs/bbqs-uploader/pull/33))

## 0.0.20

#### 🚀 Enhancement

- Redesigned the summary progress readout from tqdm-style text (\`42% (1.4 GB / 3.4 GB) [01:23<02:45, 15 MB/s]\`) into labeled stat chips: each phase now shows a headline percentage above a full-width bar, with captioned Scanned/Uploaded, Speed, Time left, and Files figures beneath it, set in the app font (with tabular numerals) instead of monospace ([#30](https://github.com/brain-bbqs/bbqs-uploader/pull/30))
- Time-left estimates now read in plain words ("~3 minutes", "a few seconds") and round more coarsely as they grow, and the Speed figure is smoothed with a ~3s exponential moving average instead of the lifetime average, so both track current throughput without flickering; the Time left chip additionally shows "estimating…" during a phase's first 30 seconds of activity (counted from that phase's own first byte of progress), since instant checksum-cache hits at the start of a scan otherwise skew the early estimate far too low ([#30](https://github.com/brain-bbqs/bbqs-uploader/pull/30))
- The summary bars now carry \`role="progressbar"\` with live \`aria-valuenow\`, so overall progress is announced to screen readers ([#30](https://github.com/brain-bbqs/bbqs-uploader/pull/30))

#### 🐛 Bug Fix

- The fixed footer bar at the bottom of the viewport no longer swallows clicks aimed at page content behind its empty middle stretch (such as the upload bar's Upload/Cancel buttons once the file card grows tall enough to reach it); pointer events now pass through everywhere except over the bar's actual links and logo ([#30](https://github.com/brain-bbqs/bbqs-uploader/pull/30))

## 0.0.19

#### 🚀 Enhancement

- Centered the "BBQS Uploader" title in the header, flanked symmetrically by the BBQS logo and the sign-in controls ([#28](https://github.com/brain-bbqs/bbqs-uploader/pull/28))
- Matched the signed-in avatar circle's size to the circular BBQS header logo (both 3rem) ([#28](https://github.com/brain-bbqs/bbqs-uploader/pull/28))
- Restyled the "Scanning"/"Uploading" progress bar titles to match the file-name text at the left of the per-file progress rows (normal case, regular text color) instead of uppercase muted labels ([#28](https://github.com/brain-bbqs/bbqs-uploader/pull/28))
- Moved each phase's "done/total files" count out of the byte-level stats line beside its bar; both the Scanning and Uploading bars now have their own simple bold file counter below and to the right of the bar, in the style of the footer's original count (which the Uploading counter replaces) ([#28](https://github.com/brain-bbqs/bbqs-uploader/pull/28))
- Added a "Show more" button at the bottom of the What's New modal that renders the entire rest of the changelog ([#28](https://github.com/brain-bbqs/bbqs-uploader/pull/28))
- Moved the "View dataset ↗" link from the file-drop card's upload bar into the Dataset card's heading, and dropped the single-dataset view's redundant "View in archive ↗" link pointing at the same page ([#28](https://github.com/brain-bbqs/bbqs-uploader/pull/28))
- Added a light/dark mode toggle next to the sign-in button that overrides the OS preference and persists across visits ([#28](https://github.com/brain-bbqs/bbqs-uploader/pull/28))

## 0.0.18

#### 🐛 Bug Fix

- Files whose destination path already holds an asset are no longer silently skipped on a pure path match (which ignored content, so a changed local file never updated its stale asset); they now upload normally and replace the existing asset, with content dedup left to the server's blob digest check so unchanged bytes are still never re-transferred. Rows finish as "Replaced" (with "content updated" or "matched existing content") instead of "Skipped", and the progress footer counts replaced files ([#27](https://github.com/brain-bbqs/bbqs-uploader/pull/27))

## 0.0.17

#### 🚀 Enhancement

- Added a persistent per-part checksum cache (IndexedDB): part digests are written through as hashing completes, so re-dropping an unchanged file (across page reloads or after a cancelled/interrupted scan) resumes from its already-hashed parts instead of re-hashing from scratch. Files are keyed by relative path + name + size + mtime (the strongest identity a browser exposes); since that is a heuristic, a fully cached file re-hashes one randomly chosen part and compares it against the cached digest before its etag is trusted, discarding the record and re-hashing everything on mismatch. Records are evicted least-recently-used past a ~10MB budget ([#26](https://github.com/brain-bbqs/bbqs-uploader/pull/26))

## 0.0.16

#### 🚀 Enhancement

- Parallelized checksum hashing across the parts of a single large file: the per-file "one worker hashes all of a file's parts sequentially" lanes were replaced by a shared pool of part-hashing workers (one per CPU core, up to 8) fed by a queue of individual parts drained round-robin across all files being hashed, so a lone multi-part file now uses every core instead of one, and a newly dropped file gets serviced as soon as any worker frees up instead of waiting behind another file's remaining parts ([#25](https://github.com/brain-bbqs/bbqs-uploader/pull/25))
- Made checksum hashing cancellable: "Cancel all" now also aborts in-progress and queued hashing (mid-part, at 16MB chunk granularity) and is offered while files are still scanning, with cancelled rows marked "Cancelled" ([#25](https://github.com/brain-bbqs/bbqs-uploader/pull/25))

## 0.0.15

#### 🚀 Enhancement

- Reworked the file tree's slider from a per-folder "auto-expand folders up to N entries" threshold into a continuous "show N files" reveal: at position N exactly N file rows are visible in total across the whole tree, handed out one at a time round-robin across directories in breadth-first order so no single large folder can hog the slots; folder rows are always shown, and every folder still holding hidden files gets a "… N more files" placeholder row instead of being cut off silently ([#24](https://github.com/brain-bbqs/bbqs-uploader/pull/24))
- Restyled the reveal slider as a ruler: minor tick marks every 5% of the track with labeled major ticks at each quarter of the file count (replacing the browser-dependent \`<datalist>\` dots), and an "N files" value bubble that rides along with the slider thumb instead of a static readout beside it; the track is also wider now (220px, up from 90px) ([#24](https://github.com/brain-bbqs/bbqs-uploader/pull/24))

## 0.0.14

#### 🚀 Enhancement

- Made the signed-in avatar icon about a third larger ([#23](https://github.com/brain-bbqs/bbqs-uploader/pull/23))
- Reworded the upload progress footer count from "X/Y files" to "X/Y files done", and added a separate "done/total files" counter to each of the Scanning and Uploading progress bars individually ([#23](https://github.com/brain-bbqs/bbqs-uploader/pull/23))

#### 🐛 Bug Fix

- Fixed the file tree failing to render and the expand-depth slider becoming unresponsive when dropping a large folder, by yielding to the browser periodically while building the tree/queueing files, coalescing hash-progress UI updates to once per animation frame, and debouncing the slider's full-tree traversal ([#23](https://github.com/brain-bbqs/bbqs-uploader/pull/23))
- Changed the tree's expand slider to judge each folder by its own direct entry count (files and subfolders held directly inside it) rather than its full recursive subtree size; a single dominant aggregator folder no longer acts as an all-or-nothing gate where nothing below it shows until the slider clears it and then everything does at once, since dominant folders typically hold only a handful of direct subfolders even when their full subtree is huge ([#23](https://github.com/brain-bbqs/bbqs-uploader/pull/23))

## 0.0.13

#### 🚀 Enhancement

- Replaced the dropzone's single page icon with three icons (video camera, microscope, paper) to better represent the range of research contents that can be uploaded ([#22](https://github.com/brain-bbqs/bbqs-uploader/pull/22))

## 0.0.12

#### 🚀 Enhancement

- Simplified the "Dataset" and file-drop cards: dropped the numbered "1 ·"/"2 ·" section titles and the "Files" heading, since the cards are self-explanatory ([#20](https://github.com/brain-bbqs/bbqs-uploader/pull/20))
- When the signed-in user has only one incoming dataset, it's now shown as "Uploading directly to EMBER Dandiset \`000xyz\`, "Incoming: ..."" (the identifier in a code style) with a link out to its archive view, instead of a disabled single-option dropdown ([#20](https://github.com/brain-bbqs/bbqs-uploader/pull/20))
- Removed the connection status dot and its hover text next to the dataset picker, since the picker's own states already communicate sign-in and loading status ([#20](https://github.com/brain-bbqs/bbqs-uploader/pull/20))
- Renamed the app to "BBQS Uploader" with the BBQS logo in the header, and added a subtitle ("Your direct upload link to the EMBER-DANDI Archive") flanked by a doubled-size EMBER logo on both sides ([#20](https://github.com/brain-bbqs/bbqs-uploader/pull/20))
- Reworded the no-datasets-found message to "You have not been added to any direct-upload datasets; please reach out to EMBER/BBQS admins to request this." ([#20](https://github.com/brain-bbqs/bbqs-uploader/pull/20))
- Replaced the dropzone's arrow icon with a page icon, and removed the "or select a folder" link underneath it; folders can still be uploaded by dragging them onto the box ([#20](https://github.com/brain-bbqs/bbqs-uploader/pull/20))
- The dataset picker's status messages (signed out, loading, no datasets, error) are now shown as plain text instead of a disabled dropdown option ([#20](https://github.com/brain-bbqs/bbqs-uploader/pull/20))
- Cropped the BBQS header logo to a circle and made it 25% larger ([#20](https://github.com/brain-bbqs/bbqs-uploader/pull/20))
- Tightened up copy: added periods to the dropzone prompt and the sign-in message ([#20](https://github.com/brain-bbqs/bbqs-uploader/pull/20))

## 0.0.11

#### 🚀 Enhancement

- Replaced pasting a DANDI API key with a "Sign in with EMBER" button, top-right in the header (mirroring the main archive's layout), that authenticates via the archive's OAuth2 (Authorization Code + PKCE) flow ([#19](https://github.com/brain-bbqs/bbqs-uploader/pull/19))
- Replaced the free-text Dandiset ID field with a dropdown that auto-populates with the signed-in user's own dandisets titled "Incoming: ..." (the BBQS convention for a lab's staging dataset), so there's nothing to type or look up ([#19](https://github.com/brain-bbqs/bbqs-uploader/pull/19))
- Colored the "Sign in with EMBER" button in the archive's flame red (matched from the logo mark) instead of the app's generic accent color ([#19](https://github.com/brain-bbqs/bbqs-uploader/pull/19))
- Added a colored initials avatar (e.g. "CB") next to the username once signed in, matching the main archive's own convention, so there's a clearer signal of being signed in than just the button disappearing ([#19](https://github.com/brain-bbqs/bbqs-uploader/pull/19))
- The signed-in header now shows just the avatar; the username and "Sign out" only appear in a hover popover beneath it, matching the main archive's own avatar-menu behavior ([#19](https://github.com/brain-bbqs/bbqs-uploader/pull/19))
- Reworded the avatar popover to match the main archive's own wording ("You are logged in as **{username}**.") and outlined the avatar in flame red instead of filling it, and added a logout icon next to "Sign out" ([#19](https://github.com/brain-bbqs/bbqs-uploader/pull/19))
- Shortened the "Incoming dataset" label to just "Dataset", and the dropdown now greys out (disabled) when there's only one dataset to pick, since there's nothing to choose between ([#19](https://github.com/brain-bbqs/bbqs-uploader/pull/19))

#### 🐛 Bug Fix

- The signed-in username/avatar in the header now appears as soon as sign-in succeeds, instead of being gated behind having an "Incoming: " dataset available to select ([#19](https://github.com/brain-bbqs/bbqs-uploader/pull/19))
- The OAuth redirect URI is now computed from wherever the page is actually being served (production root, a PR preview, local dev) instead of a hardcoded production URL, so sign-in can work from any of those locations once registered on the archive side ([#19](https://github.com/brain-bbqs/bbqs-uploader/pull/19))

## 0.0.10

#### 🚀 Enhancement

- Added a "What's New" link next to the version tag that opens a modal showing the rendered CHANGELOG.md content for the latest 3 versions ([#18](https://github.com/brain-bbqs/bbqs-uploader/pull/18))

## 0.0.9

#### 🚀 Enhancement

- Added recursive folder drag-and-drop (and a "select a folder" click-to-browse alternative), walking the full directory tree and uploading every file, not just \`.mp4\`s, under \`sourcedata/raw/<same relative path>\` in the dandiset ([#17](https://github.com/brain-bbqs/bbqs-uploader/pull/17))
- \`.git\`, \`.datalad\`, and \`.git-annex\` folders (and any files inside them) are automatically skipped when uploading a dropped or selected folder ([#17](https://github.com/brain-bbqs/bbqs-uploader/pull/17))
- The file list now groups dropped files by folder, collapsing any folder with more than 30 files/subfolders into a single expandable row instead of listing every entry ([#17](https://github.com/brain-bbqs/bbqs-uploader/pull/17))
- Reworded the dropzone copy to "Drop your research contents here" instead of "files or folders" ([#17](https://github.com/brain-bbqs/bbqs-uploader/pull/17))
- Replaced the per-file "Start upload"/"Remove" confirmation and "Replace/Skip" existing-asset prompt with a single "Upload N files" button above the file list; files with a path collision are now skipped automatically instead of prompting ([#17](https://github.com/brain-bbqs/bbqs-uploader/pull/17))
- Simplified each file row to a single compact line (badge, name, size, and a right-aligned progress bar/status) and added a static \`sourcedata/raw\` heading above the tree, removing the per-file editable archive-path box and idle "Ready to upload." text, though the full destination path is still available as a hover tooltip on each row ([#17](https://github.com/brain-bbqs/bbqs-uploader/pull/17))
- Dropped the "Queued" badge (a file being in the list already implies it's queued) and shrank the file tree's rows, borders, spacing, and badges considerably so a handful of folders no longer fills the whole page ([#17](https://github.com/brain-bbqs/bbqs-uploader/pull/17))
- Added a rotating chevron to each folder row so expanded/collapsed state is visible at a glance, and replaced the folder emoji with a trailing \`/\` on folder names for a more compact look ([#17](https://github.com/brain-bbqs/bbqs-uploader/pull/17))
- Folder rows now show the total size of their contents (e.g. "9 items · 47 MB"), summed recursively across all nested files, styled a bit lighter than the item count for clarity ([#17](https://github.com/brain-bbqs/bbqs-uploader/pull/17))
- Moved the dandi-etag checksum computation into a pool of Web Workers (one per available CPU core, up to 8), so hashing multiple concurrently-uploading files actually uses multiple CPU cores instead of interleaving on the single JS main thread; workers are spawned lazily on first upload, not at page load ([#17](https://github.com/brain-bbqs/bbqs-uploader/pull/17))
- Added an "Expand depth" slider next to the \`sourcedata/raw/\` heading; only the first two levels of nesting expand by default (folders with more than 30 entries still start collapsed regardless), and dragging the slider re-expands/collapses the whole tree to any depth on the fly. The slider's range is capped to the actual depth of the dropped tree (no further than the deepest folder) and snaps to tick marks, one per level ([#17](https://github.com/brain-bbqs/bbqs-uploader/pull/17))
- Added a cumulative progress tracker above the file list, visible as soon as files are added: separate "Scanning" and "Uploading" progress bars (tqdm-style, each showing bytes done/total, elapsed<ETA, and throughput, e.g. \`62% (620 MB / 1.0 GB) [00:12<00:07, 51.7 MB/s]\`, styled in a monospace font with the percentage in accent color) plus a three-column footer (done/error/cancelled counts on the left, skipped in the middle, an \`N/M files\` counter on the right). It covers everything added this session across multiple "Upload" rounds, not just the most recent batch. Each bar's elapsed/rate timer starts independently (scanning from the first file dropped, uploading only once the first byte actually starts transferring), so early rates aren't skewed by idle time ([#17](https://github.com/brain-bbqs/bbqs-uploader/pull/17))
- Scanning (checksumming) now starts the moment a file is dropped or selected, instead of waiting for the "Upload" click; by the time you hit Upload, most files' checksums are already computed ([#17](https://github.com/brain-bbqs/bbqs-uploader/pull/17))
- Replaced the per-file "view in archive"/"download" links on completion with a single "View dataset ↗" link (next to the Upload button) pointing at the dandiset itself; the per-file download link was removed entirely since a direct asset download link isn't meaningful here ([#17](https://github.com/brain-bbqs/bbqs-uploader/pull/17))
- Moved each file row's status badge to sit next to its progress bar (was on the far left, is now on the right, closer to the path/status text it reflects) ([#17](https://github.com/brain-bbqs/bbqs-uploader/pull/17))

#### 🐛 Bug Fix

- Removed the MP4 structure/decodability check, which ran a probe against a single shared hidden \`<video>\` element and could get many concurrently-dropped files stuck on "Checking" ([#17](https://github.com/brain-bbqs/bbqs-uploader/pull/17))

## 0.0.8

#### 🐛 Bug Fix

- Tightened the bottom-left version link flush to the page corner and restyled the Center for Open Neuroscience logo as a large, faint watermark in the bottom-right corner, matching the footer treatment on the stamped-checklist site ([#10](https://github.com/brain-bbqs/bbqs-uploader/pull/10))

## 0.0.7

#### 🚀 Enhancement

- Added a short message next to the status dot explaining the problem when the connection check fails, matching what was previously only in the hover tooltip ([#13](https://github.com/brain-bbqs/bbqs-uploader/pull/13))
- Dropped the leftover ".mp4 files" mention from the successful connection message, since the dropzone copy no longer mentions a specific file type ([#13](https://github.com/brain-bbqs/bbqs-uploader/pull/13))

## 0.0.6

#### 🚀 Enhancement

- Replaced the connection status bar with a small status dot next to the Dandiset ID field ([#13](https://github.com/brain-bbqs/bbqs-uploader/pull/13))
- Removed the "Destination folder" connection setting and the DANDI instance selector; the uploader now always connects to the EMBER-DANDI archive ([#13](https://github.com/brain-bbqs/bbqs-uploader/pull/13))

## 0.0.5

#### 🚀 Enhancement

- Updated the drag-and-drop dropzone copy to reference "research files" instead of \`.mp4\` files, and made the sentence's styling consistent (no partial bolding) ([#13](https://github.com/brain-bbqs/bbqs-uploader/pull/13))
- Removed the "Remember settings in this browser" checkbox; connection settings (including the API key) are now always persisted to \`localStorage\` ([#13](https://github.com/brain-bbqs/bbqs-uploader/pull/13))
- Replaced the "Save & test connection" button with an automatic connection check that runs whenever a connection field changes, shown via a colored status bar instead of a button/status paragraph ([#13](https://github.com/brain-bbqs/bbqs-uploader/pull/13))

## 0.0.4

#### 🏠 Internal

- Bumped \`vitest\` from \`2.1.9\` to \`4.1.10\` and resolved merge conflicts against \`main\` ([#11](https://github.com/brain-bbqs/bbqs-uploader/pull/11))
- Pinned the footer version indicator to a static placeholder (via a new \`CHROMATIC_STATIC_VERSION\` env var) when building Storybook and the Chromatic Playwright snapshots, so routine \`package.json\` version bumps no longer retrigger unrelated Chromatic diffs ([#11](https://github.com/brain-bbqs/bbqs-uploader/pull/11))
- Set up Codecov: unit tests now run with coverage in CI and upload results via \`codecov/codecov-action\`, added an \`lcov\` reporter to the Vitest coverage config, and ignored the local \`coverage/\` output directory ([#12](https://github.com/brain-bbqs/bbqs-uploader/pull/12))

## 0.0.2

#### 🏠 Internal

- Added \`pre-commit\` with \`prettier\`, \`codespell\`, and REUSE license-compliance hooks; added \`configs/prettier.config.cjs\`, \`format\`/\`format:check\` npm scripts, \`LICENSES/MIT.txt\`, a root \`LICENSE\` file, and \`REUSE.toml\` to bring the repository into REUSE compliance; reformatted the codebase with Prettier ([#4](https://github.com/brain-bbqs/bbqs-uploader/pull/4))
- Moved \`.codespellrc\` into \`configs/\` alongside the other tool configs ([#4](https://github.com/brain-bbqs/bbqs-uploader/pull/4))

## 0.0.1

#### 🚀 Enhancement

- Added a fully static, backend-free web app for uploading \`.mp4\` files to an existing dandiset on the DANDI Archive: drag-and-drop UI, a faithful JS port of the DANDI ETag checksum algorithm, resumable multipart S3 uploads with retry handling, MP4 structure/decodability validation, and GitHub Pages deployment ([#1](https://github.com/brain-bbqs/bbqs-uploader/pull/1))

#### 🏠 Internal

- Added Storybook component documentation and Chromatic visual regression testing, plus corresponding GitHub Actions workflows ([#3](https://github.com/brain-bbqs/bbqs-uploader/pull/3))
- Refactored from a single vanilla-JS \`app.js\` into a TypeScript + Vite project with a modular \`src/lib\`/\`src/ui\` architecture, added Vitest unit tests and Playwright integration tests, and introduced CI workflows for testing and deployment ([#2](https://github.com/brain-bbqs/bbqs-uploader/pull/2))
`}),function(e,t={}){let n=t.store??fe(t.storageKey??`theme`,t.onError),r=t.root??document.documentElement,i={store:n,current:()=>pe(r),toggle(){let e=pe(r)===`dark`?`light`:`dark`;return me(e,n,r),e}};return e.addEventListener(`click`,()=>i.toggle()),i}(E.themeToggle,{storageKey:`bbqs-uploader.theme`}),E.helpdeskLink.href=E.consultationLink.href;for(let e of[E.speedTipsBtn,E.slowTransferBtn])e.addEventListener(`click`,()=>E.speedTipsModal.showModal());E.speedTipsClose.addEventListener(`click`,()=>E.speedTipsModal.close()),E.speedTipsModal.addEventListener(`click`,e=>{e.target===E.speedTipsModal&&E.speedTipsModal.close()});var K=null,dp=``,fp=[],pp=!1,mp=function(e,t=()=>{}){let n=new Set,r=new Set,i=`hidden`,a=``;function o(){let o=r.has(a),s=n.has(a);i=o?s?`confirmed`:`unconfirmed`:`hidden`,e.banner.hidden=!o,e.unconfirmed.hidden=s,e.confirmed.hidden=!s,t(i)}let s={render(e,t){return a=e,t?r.add(e):r.delete(e),o(),i},isBlocking(e){return r.has(e)&&!n.has(e)},confirm(e){n.add(e),e===a&&o()},get state(){return i}};return e.confirmBtn.addEventListener(`click`,()=>{a?s.confirm(a):o()}),s}({banner:E.humanSubjectsBanner,unconfirmed:E.humanSubjectsUnconfirmed,confirmBtn:E.humanSubjectsConfirmBtn,confirmed:E.humanSubjectsConfirmed},()=>{um(),nm(),X()}),hp=0;function gp(){let e=T.load();em(e?e.oauth:K??void 0)}function _p(e){K=e,em(e??void 0)}function em(e){T.save({dandisetId:E.dandisetSelect.value.trim()||dp,oauth:e})}function q(){let e=fp.find(e=>e.identifier===E.dandisetSelect.value);return ri({dandisetId:E.dandisetSelect.value,oauthAccessToken:id?void 0:K?.accessToken,embargoed:e?.embargoed})}function J(){return!id&&!!K}var Y=!1;function tm(){return!E.folderSummary.hidden}function X(){let e=k.files().length>0;E.folderCard.hidden=(!J()||cm())&&!tm(),E.filesCard.hidden=!e&&!Y,rm()}function nm(){E.dropzone.hidden=!J()||tm()||cm()}function rm(){let e=J()&&!!q().dandisetId,t=N().remoteListingCount!==null&&!!E.dandisetSelect.value;E.loadRemoteBtn.hidden=tm()||!e&&!t}function im(){he(E,J()),nm(),X()}var am=function(e){let t=null;async function n(t){let n=e.get();if(!n||t!==void 0&&n.accessToken!==t||e.getStored()===null)return;let r=t===void 0?n:{...n,expiresAt:0},i;try{i=await aa(r)}catch{let t=e.getStored();if(!t||t.expiresAt<=n.expiresAt)return;i=t}i!==r&&e.get()===n&&e.getStored()!==null&&e.set(i)}return async r=>{for(;t&&t.refusedToken!==r;)await t.done;return await(t??={refusedToken:r,done:n(r).finally(()=>{t=null})}).done,e.get()?.accessToken??``}}({get:()=>id?null:K,set:_p,getStored(){let e=T.load();return e?e.oauth??null:void 0}});async function om(){await am()}function sm(e){E.dandisetMessage.hidden=e!==`message`,E.dandisetSingle.hidden=e!==`single`,E.dandisetSelect.hidden=e!==`dropdown`,um()}function cm(){return mp.isBlocking(E.dandisetSelect.value)}function lm(){return q().embargoed===!1||cm()}function um(){E.dandisetEmbargoError.hidden=q().embargoed!==!1,E.uploadAllBtn.disabled=lm()}function dm(){mp.render(E.dandisetSelect.value,pp&&!!E.dandisetSelect.value)}async function fm(){let e=++hp;if(pp=!1,dm(),E.dandisetSelect.value.startsWith(`-`)){N().humanSubjects&&(pp=!0,dm());return}let t=q();if(t.dandisetId&&J()){try{let n=await gn(t);if(e!==hp)return;pp=hn(n)}catch(t){if(e!==hp)return;console.warn(`Could not check the selected dataset's metadata for human-subjects data:`,t)}dm()}}function pm(e){E.dandisetMessage.textContent=e,E.dandisetSelect.value&&(dp=E.dandisetSelect.value),E.dandisetSelect.replaceChildren(),fp=[],sm(`message`)}function mm(e,t=0){if(fp=e,!e.length){pm(t>0?`Could not check who owns your incoming datasets; datasets that cannot be checked are never offered. Please reload the page in a few minutes.`:`You have not been added to any direct-upload datasets; please reach out to the BBQS data ingest task force to request this.`);return}let n=e.length>1?[...e].sort((e,t)=>Number(e.identifier)-Number(t.identifier)):e;E.dandisetSelect.replaceChildren(...n.map(e=>{let t=document.createElement(`option`);return t.value=e.identifier,t.textContent=`(${e.identifier}) ${e.title}`,t}));let r=n.find(e=>e.identifier===dp)??n[0];E.dandisetSelect.value=r.identifier,e.length===1?function(e){sm(`single`);let t=document.createElement(`code`);t.textContent=e.identifier,E.dandisetSingleText.replaceChildren(`Uploading directly to EMBER Dandiset `,t,`, "${e.title}"`)}(r):sm(`dropdown`)}async function hm(){let e=id?null:N().datasets;if(e){K&&(await om(),_e(E,()=>ln(q()))),mm(e),gm(),fm();return}if(!J()){pm(`Please sign in to see your incoming datasets.`),gm(),fm();return}let t=E.dandisetSelect.value;await om(),_e(E,()=>ln(q())),pm(`Loading your incoming datasets…`);try{let{datasets:e,unverified:t}=await pn(q(),{onUnverified:()=>{}});mm(e,t)}catch{pm(`Could not load your datasets`)}gp(),gm(),fm(),E.dandisetSelect.value&&E.dandisetSelect.value!==t&&fh()}function gm(){let e=q();e.dandisetId?(E.viewDandisetLink.href=`${e.web}/dandiset/${e.dandisetId}/draft/files?location=${encodeURIComponent(ca)}`,E.viewDandisetLink.hidden=!1):E.viewDandisetLink.hidden=!0,rm()}function _m(){E.uploadBar.hidden=k.files().length===0,function(e,t){e.hidden=t.selectedFiles===0,e.textContent=`Upload ${t.selectedFiles} ${S(t.selectedFiles,`file`)} (${d(t.selectedBytes)})`}(E.uploadAllBtn,k.summary())}function eh(e){let t=nd.get(e.file);t&&go(t,e,k.hasRemote())}function Z(){_o(rd,k.dirAggregates()),ts(E.selectionSummary,k.summary()),_m(),um(),nh()}function th(e,t){for(let n of k.setSubtreeChecked(e,t))eh(n);Z()}function nh(){let e=k.files(),t=e.length>0&&!ld()&&e.every(e=>e.consumed);E.ignorePatternInput.disabled=t,E.ignorePatternAddBtn.disabled=t}function rh(){for(let e of k.files())eh(e)}function ih(){ns(E.ignoreChips,k.patterns(),e=>{ah(k.patterns().filter(t=>t!==e))})}function ah(e){k.setPatterns(e),ih(),rh(),Z()}function oh(){let e=E.ignorePatternInput.value.trim();e&&!k.patterns().includes(e)&&(E.ignorePatternInput.value=``,ah([...k.patterns(),e]))}var Q=0,sh=null;function $(e){sh=e,ho(E,e)}var ch=null;function lh(e){k.applyRemote(e),rh(),Z(),ch??=es(rd,k.dirAggregates());let t=0;for(let n of e.values())t+=n;$({kind:`checked`,files:e.size,bytes:t})}function uh(){k.clearRemote();for(let e of ch??[])e.setExpanded(!0);rh(),Z()}async function dh(e,t){$({kind:`checking`});try{await om();let n=await pa(q());if(e!==Q)return;await t(n)}catch(t){if(e!==Q)return;console.warn(`Could not list the dataset's existing ${la} contents:`,t),$({kind:`failed`})}}async function fh(){if(k.files().length===0)return;if(!E.remoteCheckToggle.checked){$(null);return}let e=++Q,t=N().remoteListingCount;if(t!==null){let e=k.files().map(e=>({path:e.path,size:e.file.size})).sort((e,t)=>e.path.localeCompare(t.path)).slice(0,t);lh(new Map(e.map((e,t)=>[e.path,t===0?e.size+1:e.size])));return}let n=q();!J()||!n.dandisetId?$(null):await dh(e,lh)}function ph(){Y=!1,E.fileList.replaceChildren(),sc(E.fileList),E.fileList.classList.remove(`browse`),E.destRoot.classList.remove(`browse`),E.destRoot.hidden=!0,rd.clear(),A=0,$(null)}async function mh(e){let t=Q;ph(),$({kind:`checking`}),Y=!0,E.fileList.classList.add(`browse`),E.destRoot.classList.add(`browse`);let n=Array.from(e,([e,t])=>{let n=e.startsWith(`sourcedata/raw/`)?e.slice(la.length):e,r=n.split(`/`).filter(Boolean);return{file:lu(r.pop()??n,t),relativeDir:r.join(`/`)}}).filter(e=>!e.relativeDir.split(`/`).some(e=>ma.has(e)));if(!await _h(n,!1,()=>t===Q))return;let r=0;for(let e of n)r+=e.file.size;$({kind:`browse`,files:n.length,bytes:r}),X(),_m()}async function hh(){if(tm())return;let e=++Q,t=N().remoteListingCount;if(t!==null){await mh(new Map(uu(t).map(e=>[[ca,e.relativeDir,e.file.name].filter(Boolean).join(`/`),e.file.size])));return}let n=q();J()&&n.dandisetId&&(Y=!0,X(),await dh(e,mh))}var gh=200;async function _h(e,t,n){A=e.length,lp(),E.revealCountInput.value=String(Math.min(30,A)),up();let r=document.createElement(`ul`),i=await ac(r,e,th,n),a=[];for(let{file:o,relativeDir:s}of e){let{row:e,path:c}=co(i.targets.get(o)??r,o,s,t);if(a.push({file:o,relativeDir:s,row:e,path:c}),a.length%gh===0&&await ic(),!n())return null}for(let[e,t]of i.dirs)rd.set(e,t);for(;r.firstChild;)E.fileList.append(r.firstChild);return oc(E.fileList,Number(E.revealCountInput.value)),E.destRoot.hidden=!1,a}var eg=!1;async function tg({folderName:e,entries:t},n=new Set){(tm()||Y)&&sg();let r=M,i=t.reduce((e,{file:t})=>e+t.size,0);E.folderSummaryName.textContent=e||`Selected folder`,E.folderSummaryStats.textContent=`${t.length} ${S(t.length,`file`)}, ${d(i)}`,E.folderSummary.hidden=!1,nm(),X();let a=await _h(t,!0,()=>r===M);if(a){for(let{file:e,relativeDir:t,row:r,path:i}of a){nd.set(e,r);let a=k.add(e,t,i,!n.has(i));a.ignoredBy===null&&a.checked||eh(a),r.checkbox?.addEventListener(`change`,()=>{k.setChecked(e,r.checkbox.checked),eh(a),Z()})}E.selectionBar.hidden=!1,X(),Z(),fh()}}function ng(){return Object.values(H).reduce((e,t)=>e+t,0)}function rg(e,t){return{schemaVersion:fs,appVersion:`1.3.42`,dandisetId:e,sessionStartedAt:t,updatedAt:new Date().toISOString(),summary:{totalBytes:R,hashMBps:f(lf.bytesPerSec),uploadMBps:f(uf.bytesPerSec),filesTotal:V,filesDone:H.done+H.replaced,filesErrored:H.error},files:Array.from(L,([e,t])=>({...t,upload:t.upload??function(e){let t=dd.get(e),n=U.get(e)??0;return t&&n>0&&n<e.size?ds(t,n):null}(e)}))}}async function ig(e,t,n){if(F||ad)return!1;let r={...e,accessToken:await am()};return!ii(r).length&&(await ps(r,t,n),!0)}async function ag(){if(lm())return;let e=k.consumeSelected();if(!e.length)return;let t=new Date().toISOString();pd??=t;let n=pd,r=[];for(let t of e){let e=nd.get(t.file);e&&(eh(t),e.setStatus(``),L.set(t.file,{path:t.path,sizeBytes:t.file.size,checksum:null,upload:null,status:`pending`}),md.set(t.file,E.dandisetSelect.value),V++,R+=t.file.size,G.add(t.file.size,1),r.push({file:t.file,row:e,path:t.path,relativeDir:t.relativeDir}))}for(let{file:e,row:t,relativeDir:n}of sl(r))gd(e,t,n);let i={...q(),currentToken:am},a=M,o=ec({progress:()=>[V,tf,rf,z,ng()].join(`/`),build:()=>rg(i.dandisetId,n),send:e=>ig(i,e,t)});fd.add(o),E.progressSummary.hidden=!1,Z(),ud(),ep(),await ll(r,gu,async({file:e,row:t,path:n})=>{let r=I.get(e);if(!r)return;let s=await r.promise.then(()=>!0,()=>!1);if(a!==M)return;if(!s)B-=e.size,G.add(e.size,1);else if(!O.delete(e))return;j.add(e);let c=us();dd.set(e,c);let l=G.start(performance.now(),e.size),u=0,d=t=>{t<e.size&&(u=t,l.sent(performance.now(),t)),gf(e,t)},f;try{f=F?await ef(t,e,r,d):await lo(t,e,n,i,td,r,d)}finally{dd.delete(e),j.delete(e)}if(a!==M)return;G.add(e.size,-1),H[f]++;let p=L.get(e);p&&(p.status=f,f===`done`||f===`replaced`?(l.done(performance.now()),u>0&&(p.upload=ds(c,e.size))):f===`cancelled`&&(B+=e.size-(U.get(e)??0),u>0&&(p.upload=ds(c,u)))),f===`error`&&o.fileErrored(),ep()}),a===M&&(fd.delete(o),ud(),_m(),nh(),await o.finish())}function og(){for(let e of D)e.abort();for(let e of td)e.abort();W.reset(),df.reset(),ff.update(null)}function sg(){for(let e of fd)e.finish();fd.clear(),M++,eg=!1,og(),ph(),I.clear(),O.clear(),of.clear(),sf.clear(),U.clear(),L.clear(),md.clear(),k.clear(),nd.clear(),ch=null,Q++,pd=null,E.folderSummary.hidden=!0,E.selectionBar.hidden=!0,E.remoteCheckToggle.checked=!0,E.ignorePatternInput.value=``,ih(),E.dropzoneReject.hidden=!0,rf=B=nf=z=tf=R=V=0,H=af(),lf=gl(),uf=gl(),G=ru(gu),j.clear(),E.progressSummary.hidden=!0,E.revealCountInput.value=`0`,lp(),nm(),X(),ud(),_m(),ep(),nh()}var cg=await ia().catch(e=>(console.warn(`OAuth sign-in callback failed:`,e),null));(function(){let e=T.load();e&&(e.dandisetId&&(dp=e.dandisetId),e.oauth&&(K=e.oauth))})(),cg&&_p(cg),im(),function(e,t){let n=t=>function(e,t){e.textContent=``,t.split(`

`).forEach((t,n)=>{n&&e.append(document.createElement(`br`),document.createElement(`br`)),e.append(t)}),e.hidden=!1}(e.dropzoneReject,t);function r(r){r.entries.length?(e.dropzoneReject.hidden=!0,t(r)):n(di)}let i=0;et(e.dropzone,{input:e.folderInput,browseButton:e.browseFolderBtn,onPick:e=>{i++,r(gi(e))},onDrop:t=>{let a=function(e){let t=Array.from(e.items).map(e=>e.kind===`file`?e.webkitGetAsEntry?.():null).filter(e=>!!e).find(e=>e.isDirectory);return t&&!ci(t.name)?t:null}(t);if(a){let t=++i,o=()=>t===i;e.dropzoneReject.hidden=!0,hi(a,o).then(e=>{o()&&r(e)},e=>{console.warn(`Could not read the dropped folder:`,e),o()&&n(fi)})}else if(t.items.length>0||t.files.length>0){let e=Array.from(t.items).some(e=>typeof e.webkitGetAsEntry==`function`);n(e?li:ui)}}})}(E,e=>{eg?function(e){let t=e.folderName===E.folderSummaryName.textContent,n=t?k.patterns():[],r=k.files().filter(e=>!e.consumed&&!e.checked&&!e.deselectedByRemote);sg(),ah(n),tg(e,new Set(t?r.map(e=>e.path):[]))}(e):tg(e)});var{mockUploadCount:lg}=N();lg===null?N().remoteListingCount!==null&&hh():(F=!0,tg({folderName:`mock-dataset`,entries:uu(lg).map(e=>({...e,relativeDir:[`mock-dataset`,e.relativeDir].filter(Boolean).join(`/`)}))})),E.dandisetSelect.addEventListener(`change`,()=>{um(),fm(),gp(),om().then(gm),Y?hh():(uh(),ch=null,fh())}),E.changeFolderBtn.addEventListener(`click`,()=>{sg(),E.folderInput.click()}),E.failedFilesBtn.addEventListener(`click`,()=>{eg=!0,E.folderInput.click()}),E.folderInput.addEventListener(`cancel`,()=>{eg=!1}),E.loadRemoteBtn.addEventListener(`click`,()=>void hh()),E.remoteRecheckBtn.addEventListener(`click`,()=>{k.files().length===0?hh():fh()}),E.remoteCheckToggle.addEventListener(`change`,()=>{E.remoteCheckToggle.checked?fh():(Q++,uh(),$(null))}),E.selectAllBtn.addEventListener(`click`,()=>th(``,!0)),E.selectNoneBtn.addEventListener(`click`,()=>th(``,!1)),E.ignorePatternAddBtn.addEventListener(`click`,oh),E.ignorePatternInput.addEventListener(`keydown`,e=>{e.key===`Enter`&&(e.preventDefault(),oh())}),E.configForm.addEventListener(`submit`,e=>e.preventDefault()),function(e,t){e.oauthSigninBtn.addEventListener(`click`,()=>t.onSignIn()),e.oauthSignoutBtn?.addEventListener(`click`,()=>t.onSignOut())}(E,{onSignIn:()=>void ra(),onSignOut:()=>{let e=T.load()?.oauth,t=K;_p(null),im(),t&&oa(t),e&&e.accessToken!==t?.accessToken&&oa(e),hm()}}),window.addEventListener(`storage`,({key:e,newValue:t})=>{e===`bbqs-uploader.settings.v1`&&t&&K&&(JSON.parse(t).oauth||T.load()?.oauth?.accessToken!==K.accessToken&&(oa(K),K=null,im(),hm()))}),hm();var ug=!1;E.revealCountInput.addEventListener(`input`,()=>{up(),ug||(ug=!0,requestAnimationFrame(()=>{ug=!1;for(let e of rd.values())e.setExpanded(!0);sc(E.fileList),oc(E.fileList,Number(E.revealCountInput.value))}))}),E.uploadAllBtn.addEventListener(`click`,()=>void ag()),E.cancelAllBtn.addEventListener(`click`,()=>{og();for(let[e,t]of O)t.setBadge(`Cancelled`,`warn`),H.cancelled++,B+=e.size,G.add(e.size,-1),L.get(e).status=`cancelled`;O.clear()}),E.resetAllBtn.addEventListener(`click`,sg),E.clearChecksumCacheBtn.addEventListener(`click`,()=>{_u.clear();let e=E.clearChecksumCacheBtn.textContent;E.clearChecksumCacheBtn.disabled=!0,E.clearChecksumCacheBtn.textContent=`Scan cache cleared`,window.setTimeout(()=>{E.clearChecksumCacheBtn.disabled=!1,E.clearChecksumCacheBtn.textContent=e},1500)}),window.addEventListener(`beforeunload`,e=>{ld()&&(e.preventDefault(),e.returnValue=``)});