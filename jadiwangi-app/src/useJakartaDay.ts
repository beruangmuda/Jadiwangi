import {useEffect,useState} from 'react';
import {AppState} from 'react-native';
import {jakartaDate} from './finance';
const DAY=86400000,OFFSET=7*3600000;
export function msUntilJakartaMidnight(now=Date.now()){return DAY-(now+OFFSET)%DAY+20;}
export function useJakartaDay(){
 const [day,setDay]=useState(()=>jakartaDate());
 useEffect(()=>{let timer:ReturnType<typeof setTimeout>|undefined;const tick=()=>{setDay(jakartaDate());if(timer)clearTimeout(timer);timer=setTimeout(tick,msUntilJakartaMidnight())};tick();const sub=AppState.addEventListener('change',s=>{if(s==='active')tick()});return()=>{if(timer)clearTimeout(timer);sub.remove()}},[]);
 return day;
}
