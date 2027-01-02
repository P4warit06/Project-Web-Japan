// The look of the saved page (page.ts): the same paper, ink and trip line as the app (app/globals.css), with
// the fonts that are on the phone. It stands in the page, because without internet nothing else can be loaded.
import { createHash } from "node:crypto";

export const PAGE_STYLE = `
:root{color-scheme:light dark;--paper:#f4f4f1;--ink:#17171a;--soft:#5c5c60;--rule:#d3d3ce;--accent:#8a2aae}
.line-0{--line:#2f4f7f}.line-1{--line:#c05a22}.line-2{--line:#5a7d36}.line-3{--line:#bd5278}.line-4{--line:#1d7889}.line-5{--line:#a87a00}
@media (prefers-color-scheme:dark){
:root{--paper:#1c1d20;--ink:#f1f1ee;--soft:#a8a9ad;--rule:#3a3c42;--accent:#d97bf0}
.line-0{--line:#8fa9d6}.line-1{--line:#ee9564}.line-2{--line:#9cc277}.line-3{--line:#ec8fb0}.line-4{--line:#62c2d3}.line-5{--line:#e0b440}
}
*,::before,::after{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;text-size-adjust:100%;background:var(--paper)}
body{margin:0 auto;max-width:42rem;padding:calc(1.25rem + env(safe-area-inset-top)) max(1rem,env(safe-area-inset-right)) calc(3rem + env(safe-area-inset-bottom)) max(1rem,env(safe-area-inset-left));background:var(--paper);color:var(--ink);font:1rem/1.7 system-ui,"Noto Sans Thai",sans-serif;overflow-wrap:anywhere}
h1,h2,h3,p,ul,ol{margin:0;padding:0}
ul,ol{list-style:none}
h1{font-size:1.75rem;line-height:1.35}
h2{margin:2.75rem 0 .75rem;padding-bottom:.25rem;border-bottom:2px solid var(--ink);font-size:1.125rem}
h3{margin:1.5rem 0 .25rem;font-size:1rem}
h1,.own{font-family:"Noto Serif Thai",Georgia,serif}
.own{white-space:pre-line}
.soft{color:var(--soft)}
.small{font-size:.9375rem}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
a{color:var(--accent);text-underline-offset:.2em}
a:focus-visible{outline:3px solid var(--accent);outline-offset:3px;border-radius:2px}
.copy{margin-bottom:2rem;padding-bottom:.75rem;border-bottom:1px solid var(--rule)}
.copy a,nav a{display:inline-flex;align-items:center;min-height:2.75rem}
nav{display:flex;flex-wrap:wrap;column-gap:1.5rem;margin-top:.75rem}
.route{position:relative;padding-left:2.25rem}
.route::before{content:"";position:absolute;left:.55rem;top:.9rem;bottom:.9rem;width:.3rem;background:var(--line)}
.stop{position:relative}
.stop::before{content:"";position:absolute;left:-2.25rem;top:.15rem;width:1.4rem;height:1.4rem;border:.3rem solid var(--line);border-radius:50%;background:var(--paper)}
.plan li,.packing li{display:flex;flex-wrap:wrap;column-gap:.75rem;padding:.375rem 0}
.plan li>div,.name{flex:1 1 8rem;min-width:min(8rem,100%)}
.plan time{min-width:3rem;font-variant-numeric:tabular-nums;font-weight:600}
.plan .own:not(.soft),.places li>:first-child{font-weight:600;font-size:1.0625rem}
.booking{padding:1.25rem 0;border-bottom:1px dashed var(--soft)}
.booking .title{margin:0;font-size:1.1875rem}
.booking p:has(+.number){margin-top:.5rem}
.number{margin-bottom:.5rem;font-size:1.5rem;font-weight:600;letter-spacing:.03em;line-height:1.4;user-select:all}
.ticket{display:block;width:calc(100% + 2rem);height:auto;margin:1rem -1rem 0;padding:1rem;background:#fff}
.packing li{border-bottom:1px solid var(--rule)}
.box{flex:none;width:1.25rem;height:1.25rem;margin-top:.2rem;border:2px solid var(--soft);border-radius:.25rem}
.packed .box{border-color:var(--ink);background:var(--ink)}
.packed .box::after{content:"";display:block;width:.375rem;height:.6875rem;margin:.0625rem auto;border:solid var(--paper);border-width:0 2px 2px 0;transform:rotate(45deg)}
.packed .name{color:var(--soft)}
.places li{padding:.5rem 0}
.memory{margin-bottom:2.25rem}
.memory .title{margin:0;font-size:1.1875rem}
.memory h4{margin:1rem 0 0;font-size:.9375rem;color:var(--soft)}
.photos{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(8.5rem,100%),1fr));align-items:start;gap:.5rem;margin-top:.75rem}
.photos img{display:block;width:100%;height:auto;border:4px solid #fbfbf7;outline:1px solid var(--rule)}
`;

/** Nothing may run, nothing may be loaded and nothing may be sent. The pictures are part of the page, and the
 *  only style is the one above: https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP */
export const PAGE_POLICY = [
  "default-src 'none'",
  "img-src data:",
  `style-src 'sha256-${createHash("sha256").update(PAGE_STYLE).digest("base64")}'`,
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join("; ");
