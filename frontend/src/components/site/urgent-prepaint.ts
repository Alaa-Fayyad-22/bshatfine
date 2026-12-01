import { URGENT_DISMISSED_PREFIX } from "@/config/notices";

// Runs once per document load, from the root layout's <head> (a plain inline
// script: next/script's beforeInteractive would only run it after Next's
// runtime loads, i.e. after the first paint). The banner's HTML is not parsed
// yet, so it injects CSS instead of touching elements:
//  - every notice closed earlier in this browser session is hidden (display:
//    none), so a closed notice never flashes on a full page load;
//  - phones and tablets (max-width 900px, same as globals.css) show at most two
//    of the notices still open, and the "+N" row (.urgent-more) only when a
//    third one is open. "Open" must leave the closed ids out, which only this
//    script knows before React hydrates, so these rules live here too.
// After hydration React drops the closed notices from the DOM (UrgentBar), so
// the same rules stay correct; client navigations never need this script.
// Only GUID-shaped ids are used, so nothing from storage can inject CSS.
// Without JavaScript nothing is limited: every notice is shown.
export const URGENT_PREPAINT = `(function(){var p=${JSON.stringify(URGENT_DISMISSED_PREFIX)},x=[];try{for(var i=0;i<sessionStorage.length;i++){var k=sessionStorage.key(i);if(k&&k.indexOf(p)===0){var id=k.slice(p.length);if(/^[0-9a-f-]{36}$/i.test(id))x.push('[data-urgent-id="'+id+'"]')}}}catch(e){}try{var c=x.join(","),o="[data-urgent-id]"+(c?":not("+c+")":""),e="li:nth-child(n+3 of "+o+")",s=document.createElement("style");s.textContent=(c?c+"{display:none!important}":"")+"@media (max-width:900px){.urgent-bar "+e+"{border:0!important}.urgent-bar "+e+">.urgent-item{display:none!important}.urgent-bar:has(li:nth-child(3 of "+o+")) .urgent-more{display:block!important}}";document.head.appendChild(s)}catch(e){}})();`;
