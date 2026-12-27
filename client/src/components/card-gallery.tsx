"use client";
import {useEffect,useRef,useState,type ReactNode} from "react";

/** Only visible covers get one speculative request. Further frames load on demand. */
export function CardGallery({photos,children}:{photos:string[];children:(active?:string)=>ReactNode}) {
  const root=useRef<HTMLDivElement>(null);
  const [active,setActive]=useState<string>();
  const sources=JSON.stringify(photos);
  useEffect(()=>{
    const el=root.current;
    if (!el) return;
    const urls:string[]=JSON.parse(sources);
    const article=el.closest("article") ?? el;
    const link=el.closest("a");
    let timer=0, index=0, version=0, hovering=false, suppress=false;
    let start:{x:number;y:number}|null=null;
    const cache=new Map<string,Promise<boolean>>();
    function load(url:string){
      let promise=cache.get(url);
      if (!promise) {
        const image=new Image();
        image.fetchPriority="low";
        image.decoding="async";
        image.src=url;
        promise=image.decode().then(()=>true,()=>false);
        cache.set(url,promise);
      }
      return promise;
    }
    function reset(){
      window.clearTimeout(timer);
      hovering=false;
      version++;
      index=0;
      setActive(undefined);
    }
    async function step(dir:number){
      const current=++version;
      for(let i=0;i<=urls.length;i++){
        index=(index+dir+urls.length+1)%(urls.length+1);
        const url=urls[index-1];
        const ok=!url || await load(url);
        if (version!==current) return;
        if (!ok) continue;
        el?.style.setProperty("--slide-in",dir===1?"6%":"-6%");
        // Keep the outgoing frame in place until the next frame has faded in.
        const previous=el?.querySelector<HTMLElement>(".card-preview");
        if(previous && !matchMedia("(prefers-reduced-motion: reduce)").matches){
          const ghost=previous.cloneNode(true) as HTMLElement;
          ghost.className="pointer-events-none absolute inset-0 bg-skeleton";
          previous.before(ghost);
          const fade=ghost.animate([{opacity:1},{opacity:0}],{duration:330,easing:"ease-out"});
          fade.finished.then(()=>ghost.remove(),()=>ghost.remove());
        }
        setActive(url);
        break;
      }
      if (hovering) timer=window.setTimeout(()=>void step(1),2400);
    }
    const controller=new AbortController();
    const signal=controller.signal;
    const observer=new IntersectionObserver(([entry])=>{
      if (!entry.isIntersecting){reset();return;}
      const net=(navigator as Navigator & {connection?:{saveData?:boolean;effectiveType?:string}}).connection;
      if (net?.saveData || net?.effectiveType?.includes("2g")) return;
      const cover=el.querySelector("img[alt]:not([alt=''])");
      const warm=()=>{if(el.isConnected && el.getBoundingClientRect().top<innerHeight && el.getBoundingClientRect().bottom>0) void load(urls[0]);};
      if(cover instanceof HTMLImageElement && !cover.complete)cover.addEventListener("load",warm,{once:true,signal});
      else warm();
    });
    observer.observe(el);
    function enter(e:PointerEvent){
      if(e.pointerType!=="mouse" || !matchMedia("(min-width: 768px) and (hover: hover) and (prefers-reduced-motion: no-preference)").matches)return;
      hovering=true;
      timer=window.setTimeout(()=>void step(1),3500);
    }
    function leave(){if(hovering)reset();}
    function down(e:TouchEvent){
      if(hovering)reset();
      suppress=false;
      const point=e.touches[0];
      start=e.touches.length===1?{x:point.clientX,y:point.clientY}:null;
    }
    function move(e:TouchEvent){
      if(!start || e.touches.length!==1){start=null;return;}
      const dx=Math.abs(e.touches[0].clientX-start.x),dy=Math.abs(e.touches[0].clientY-start.y);
      if(dy>10 && dy>dx){start=null;return;}
      if(dx>10 && dx>dy*1.25){
        suppress=true;
        if(e.cancelable)e.preventDefault();
      }
    }
    function end(e:TouchEvent){
      if(!start)return;
      const dx=e.changedTouches[0].clientX-start.x,dy=e.changedTouches[0].clientY-start.y;
      start=null;
      if(Math.abs(dx)>30 && Math.abs(dx)>Math.abs(dy)*1.25){
        if(e.cancelable)e.preventDefault();
        suppress=true;
        void step(dx<0?1:-1);
      }
    }
    function cancel(){start=null;}
    function click(e:MouseEvent){
      if(suppress && e.detail){e.stopPropagation();e.preventDefault();suppress=false;}
    }
    article.addEventListener("pointerenter",enter,{signal});
    article.addEventListener("pointerleave",leave,{signal});
    document.addEventListener("visibilitychange",leave,{signal});
    // A sideways gesture in a product rail belongs to the rail alone.
    if (!el.closest("[data-embla-drag]")) {
      link?.addEventListener("click",click,{capture:true,signal});
      el.addEventListener("touchstart",down,{passive:true,signal});
      el.addEventListener("touchmove",move,{passive:false,signal});
      el.addEventListener("touchend",end,{passive:false,signal});
      el.addEventListener("touchcancel",cancel,{signal});
    }
    return ()=>{controller.abort();observer.disconnect();version++;window.clearTimeout(timer);};
  },[sources]);
  return <div ref={root} className="touch-pan-y">{children(active)}</div>;
}
