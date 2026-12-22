/* Lee una pestaña de "Calculo Semanal" (A1:AP40) */
(function(root){"use strict";
const M=typeof module!=="undefined"?require("./motor.js"):root.Motor;
function leerCalculo(v){
  const lab={},c=(r,j)=>{const x=v[r]&&v[r][j];return x==null?"":String(x).trim();};
  for(let r=4;r<v.length;r++){const k=M.low(c(r,0));if(k&&!/^\d/.test(k)&&!(k in lab))lab[k]=r;}
  const g=(k,j)=>k in lab?M.num(c(lab[k],j)):null;
  const o={dolares:g("dolares",1),pesosUsd:g("pesos",1),cot:g("pesos",2),eurosUsd:g("euros",1),cotEur:g("euros",2),pol09:g("poligono 09",1)||0,alma:g("almafuerte",1)||0,
    deuda:g("deuda",1)||0,usdtManual:g("usdt",1)||0,egresos:g("egresos",1)||0,ingresos:g("ingresos",1)||0,neto:g("neto",1),bruto:g("bruto",1),ganNeta:g("ganancia neta",1),ganBruta:g("ganancia bruta",1),
    volumen:g("volumen prom",1)||g("promedio",1),operaciones:g("operaciones",1)};
  o.manual=o.pol09+o.alma+o.deuda+o.usdtManual+o.ingresos;
  // caja propia por columna: la ultima fila con numeros entre la 3 y la 5
  let fila=-1;for(const r of [4,3])if(fila<0&&(v[r]||[]).filter(x=>M.num(x)!=null).length>5)fila=r;
  o.cajas={};if(fila>=0){let prev="";(v[0]||[]).forEach((h,j)=>{let k=String(h||"").trim().toUpperCase();if(!k&&prev==="ALMAFUERTE")k="POLIGONO 20+13";prev=k||prev;if(k)o.cajas[k]=(o.cajas[k]||0)+(M.num(v[fila][j])||0);});}
  if(!o.cot&&o.pesosUsd){let a=0;for(const k in o.cajas)if(M.GRUPO[k]==="ARS")a+=o.cajas[k];const x=a/o.pesosUsd;if(x>=M.CFG.rangoArs[0]&&x<=M.CFG.rangoArs[1])o.cot=x;}
  return o;
}
if(typeof module!=="undefined")module.exports=leerCalculo;else root.leerCalculo=leerCalculo;
})(typeof window!=="undefined"?window:globalThis);
