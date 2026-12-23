'use client';

import { useMemo, useState } from 'react';
import { Bot, MessageCircle, Send, X, ChevronRight, BookOpen, RotateCcw } from 'lucide-react';
import { WMS_HELP_ENTRIES } from '@/lib/wms-help-knowledge';

type Message = { role: 'assistant' | 'user'; text: string; module?: string };

const moduleLabels: Record<string,string> = {
 dashboard:'Panel general', inventory:'Maestro de inventario', products:'Maestro de artículos',
 locations:'Maestros y ubicaciones', receipts:'Recepción', movements:'Movimientos y transferencias',
 counts:'Conteo cíclico', orders:'Pedidos / Picking', dispatches:'Despachos y guías',
 logistic_units:'Unidades logísticas / SSCC', labels:'Etiquetas', scanner:'Pistoleo / lector',
 import_excel:'Importar Excel', users:'Usuarios y permisos', audit:'Informes y auditoría',
 warehouse_3d:'Bodega 3D'
};

function normalize(value:string) {
 return value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9\s]/g,' ').trim();
}

function findAnswer(question:string, currentModule:string) {
 const q=normalize(question);
 const tokens=q.split(/\s+/).filter(token=>token.length>2);
 const ranked=WMS_HELP_ENTRIES.map(entry=>{
  const haystack=normalize([entry.title,entry.module,...entry.keywords,entry.answer].join(' '));
  let score=entry.keywords.reduce((sum,keyword)=>sum+(q.includes(normalize(keyword))?3:0),0);
  score+=tokens.reduce((sum,token)=>sum+(haystack.includes(token)?1:0),0);
  if(entry.module===currentModule) score+=2;
  if(q.includes('como')||q.includes('paso')) score+=1;
  return {entry,score};
 }).sort((a,b)=>b.score-a.score);
 return ranked[0]?.score>=3?ranked[0].entry:WMS_HELP_ENTRIES.find(x=>x.id==='unknown')!;
}

export default function WmsHelpChat({ currentModule, onNavigate, allowedModules }: { currentModule:string; onNavigate:(module:string)=>void; allowedModules:string[] }) {
 const [open,setOpen]=useState(false);
 const [input,setInput]=useState('');
 const [messages,setMessages]=useState<Message[]>([{role:'assistant',text:'¡Hola! Soy la ayuda de WMS Ranchillo. Puedo explicarte los módulos, procedimientos, campos, reglas y errores habituales. ¿Qué necesitas saber?'}]);
 const [lastModule,setLastModule]=useState<string|undefined>();
 const currentLabel=moduleLabels[currentModule]||currentModule;
 const suggestions=useMemo(()=>currentModule==='dashboard'?['¿Qué puedo hacer en WMS Ranchillo?','¿Cómo consulto el stock disponible?','¿Cómo registro una recepción?']:currentModule==='inventory'?['¿Cómo busco un lote o SSCC?','¿Qué significa disponible y reservado?','¿Cómo exporto el inventario a Excel?']:currentModule==='receipts'?['¿Qué datos necesito para recibir?','¿Cómo se registra el lote y vencimiento?']:currentModule==='orders'?['¿Cómo reservo stock por lote?','¿Cómo funciona el picking?']:['¿Para qué sirve este módulo?','¿Qué campos debo completar?','¿Qué hago si aparece un error?'],[currentModule]);
 function answer(question:string) {
  const entry=findAnswer(question,currentModule);
  const response=entry.id==='unknown'?entry.answer:entry.answer;
  setMessages(old=>[...old,{role:'user',text:question},{role:'assistant',text:response,module:entry.module}]);
  setLastModule(entry.module);
  setInput('');
 }
 function submit(e:React.FormEvent) { e.preventDefault(); const q=input.trim(); if(q)answer(q); }
 function reset(){setMessages([{role:'assistant',text:'Conversación reiniciada. Pregúntame por cualquier módulo o procedimiento del WMS.'}]);setLastModule(undefined);}
 return <div className="wms-help-root">
  {open&&<section className="wms-help-panel" aria-label="Chatbot de ayuda WMS">
   <header className="wms-help-header"><div className="wms-help-avatar"><Bot size={19}/></div><div><strong>Ayuda WMS Ranchillo</strong><small><span/> Base de conocimiento · Consulta</small></div><button type="button" onClick={reset} title="Reiniciar conversación" aria-label="Reiniciar conversación"><RotateCcw size={16}/></button><button type="button" onClick={()=>setOpen(false)} title="Cerrar" aria-label="Cerrar chatbot"><X size={19}/></button></header>
   <div className="wms-help-context"><BookOpen size={14}/> Sección actual: <b>{currentLabel}</b></div>
   <div className="wms-help-messages" aria-live="polite">{messages.map((m,i)=><div key={i} className={'wms-help-message '+m.role}><div>{m.text}</div>{m.role==='assistant'&&m.module&&m.module!=='dashboard'&&moduleLabels[m.module]&&allowedModules.includes(m.module)&&<button type="button" onClick={()=>{onNavigate(m.module!);setOpen(false);}}>Abrir {moduleLabels[m.module]} <ChevronRight size={14}/></button>}</div>)}</div>
   {messages.length===1&&<div className="wms-help-suggestions">{suggestions.map(s=><button type="button" key={s} onClick={()=>answer(s)}>{s}</button>)}</div>}
   <form className="wms-help-compose" onSubmit={submit}><input value={input} onChange={e=>setInput(e.target.value)} placeholder="Pregunta sobre el WMS…" aria-label="Escribe tu pregunta"/><button type="submit" disabled={!input.trim()} aria-label="Enviar pregunta"><Send size={17}/></button></form>
   <p className="wms-help-disclaimer">Ayuda documental. No ejecuta ni modifica operaciones.</p>
  </section>}
  <button type="button" className="wms-help-launcher" onClick={()=>setOpen(v=>!v)} aria-label={open?'Cerrar ayuda WMS':'Abrir ayuda WMS'}><span>{open?<X size={21}/>:<MessageCircle size={21}/>}</span><b>Ayuda WMS</b></button>
 </div>;
}
