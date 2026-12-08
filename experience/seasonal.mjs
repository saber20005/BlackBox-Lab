import {seasonalChoice} from './policy.mjs';
const KEY='blackbox-seasonal-v1';
export function readSeasonal(){try{return localStorage.getItem(KEY)==='auto';}catch{return false;}}
export function writeSeasonal(enabled){try{localStorage.setItem(KEY,enabled?'auto':'off');return true;}catch{return false;}}
export function applySeasonal(value=seasonalChoice(readSeasonal())){
  if(!['none','ramadan','eid','awareness'].includes(value))return;
  document.documentElement.dataset.experienceSeason=value;
  document.querySelector('link[data-experience-season]')?.remove();
  if(value==='none')return;
  const link=document.createElement('link');link.rel='icon';link.type='image/svg+xml';link.href='/experience/season-'+value+'.svg';link.dataset.experienceSeason='';document.head.append(link);
}
applySeasonal();
