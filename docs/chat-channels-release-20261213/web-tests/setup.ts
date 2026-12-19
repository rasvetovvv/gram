import { JSDOM } from 'jsdom'
const dom = new JSDOM('<!doctype html><html><body></body></html>',{url:'https://imlarp.xyz/chats', pretendToBeVisual:true})
const win = dom.window
win.matchMedia = (query) => ({ matches:true, media:query, addEventListener(){}, removeEventListener(){}, addListener(){},removeListener(){} })
for (const key of 'window document navigator HTMLElement Element HTMLInputElement MutationObserver Node NodeFilter getComputedStyle requestAnimationFrame cancelAnimationFrame Event CustomEvent MouseEvent KeyboardEvent FocusEvent SVGElement Document DocumentFragment HTMLTextAreaElement HTMLButtonElement HTMLSelectElement HTMLFormElement HTMLFieldSetElement HTMLDivElement File'.split(' ')) {
  Object.defineProperty(globalThis, key,{configurable:true, writable:true,value:win[key]})
}
globalThis.IS_REACT_ACT_ENVIRONMENT=true

win.HTMLElement.prototype.scrollTo = function(opts) { this.scrollTop = opts?.top ?? 0 }
