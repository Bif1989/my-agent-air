export const stages = {new:"Новая",contacted:"Связались",qualified:"Подбор тура",quoted:"Предложение",won:"Продано",lost:"Отказ"};
export const sources=["Телефон","Telegram","Instagram","WhatsApp","Офис","Другое"];
export const products=["Турпакет","Авиабилет","Отель","Виза","Трансфер","Внутренний тур"];
const text=(v,max=200)=>String(v??"").trim().slice(0,max);
export function normalizePhone(phone) {
  let p=text(phone).replace(/[\s()+.-]/g,"");
  if(/^\d{9}$/.test(p)) p="998"+p;
  if(!/^\d{7,15}$/.test(p)) throw Error("Введите корректный телефон");
  return "+"+p;
}
export function validateDeal(d) {
  const name=text(d.name), destination=text(d.destination), phone=normalizePhone(d.phone);
  const amount=Number(d.amount), pax=Number(d.pax);
  if(!name||!destination) throw Error("Укажите имя и направление");
  if(!Object.hasOwn(stages,d.stage)||!sources.includes(d.source)||!products.includes(d.product)) throw Error("Недопустимое значение");
  if(!Number.isInteger(pax)||pax<1||pax>120||!Number.isFinite(amount)||amount<0||amount>1e12) throw Error("Проверьте сумму и число туристов");
  if(!["USD","UZS"].includes(d.currency)) throw Error("Выберите валюту");
  return {name,destination,phone,amount,pax,stage:d.stage,source:d.source,product:d.product,currency:d.currency,notes:text(d.notes,2000)};
}
export function stats(deals,tasks,today) {
  const open=deals.filter(d=>!["won","lost"].includes(d.stage));
  const totals={USD:0,UZS:0}; for(const d of deals.filter(d=>d.stage==="won")) totals[d.currency]+=d.amount;
  return {open:open.length,new:deals.filter(d=>d.stage==="new").length,won:deals.filter(d=>d.stage==="won").length,totals,overdue:tasks.filter(t=>!t.done&&t.due<today).length};
}
export function proposals(deals,tasks,today) {
  return deals.filter(d=>["new","quoted"].includes(d.stage)&&!tasks.some(t=>t.deal_id===d.id&&!t.done))
    .map(d=>({deal_id:d.id,title:d.stage==="new"?"Связаться с клиентом":"Уточнить решение по предложению",due:today,done:false}));
}
export function rfqDraft(d) {
  return {service:d.product, destination:d.destination, pax:d.pax, notes:"Уточнить даты, бюджет и условия. RFQ не опубликован."};
}
