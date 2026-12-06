import '@fontsource-variable/plus-jakarta-sans/wght.css';
import './style.css';
import {catalogSuggestions,equivalentRequestNames,requestSearchKey} from './catalog-search.js';
import {requestedQuantity,suggestRequestLinks} from './receipt-links.js';
import {enhanceMoneyFields} from './money-input.js';
import {purchasePrices,latestCatalogPrice,discountPerUnit,priceSeries,sectorChanges,latestByMarket,matchingPriceSeries,hasPackageSize,searchPriceSeries,priceChartTimeline,filterAndSortPrices} from './price-analysis.js';
import {suggestReceiptNames,marketName,marketAliasKey,originalMarket,barcodeAliasKey} from './receipt-names.js';
import {appURL,invitationURL,pendingInvitation,clearInvitation,authMessage,changePassword} from './account.js';
import {createIcons,icons} from 'lucide';
import {normalize,money,number,suggestSector,purchaseItem,finishPurchase,unitPrice,parseReceipt,receiptFingerprint,originalPrice,comparePackages,isAdHocRequest} from './domain.js';
import {state,session,supabase,records,get,put,remove,sectors,setSectors,onChange,initialize,createHouse,joinHouse,logout,sync,batch,resolveConflict,listHouses,connectHousehold,manageHouse,saveDisplayName} from './store.js';
import {currentShoppingTrip,otherShoppingTrips,startShoppingTrip,stopShoppingTrip,freshRequest,isShoppingRequestNew,canEnableShoppingNotifications,enableShoppingNotifications,showShoppingNotifications} from './shopping-trip.js';
import {readImage,readQR,readReceiptFiles,importFiscalURL} from './receipt.js';
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icon=(name,cls='')=>`<i data-lucide="${name}" class="${cls}"></i>`;
// The app behaves like a native app: right-click and long-press menus only open inside
// fields people type in (search, prices, names), where copy and paste are useful.
const typedField='textarea,[contenteditable]:not([contenteditable=false]),input:not([type=checkbox],[type=radio],[type=button],[type=submit],[type=reset],[type=file],[type=range],[type=color],[type=image],[type=hidden])';
document.addEventListener('contextmenu',event=>{
 if(!(event.target instanceof Element&&event.target.closest(typedField)))event.preventDefault();
});
function rememberName(key,name){
 if(!key||!name)return;
 const existing=records('alias').find(row=>row.key===key);
 if(existing?.name!==name)put('alias',{...existing,key,name});
}
const priceLabel=price=>price==null?'Sem preço':money(price);
const today=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
const dateLabel=s=>new Date(s+'T12:00:00').toLocaleDateString('pt-BR',{day:'2-digit',month:'short',year:'numeric'});
let page='list',filter='all',search='',modalCleanup=null,receiptDraft=null,installPrompt=null,undoAction=null,modalBusy=false;
const nav=[['list','shopping-basket','Lista de compras'],['products','package','Meus produtos'],['compare','scale','Comparar'],['prices','chart-no-axes-combined','Preços'],['history','receipt-text','Importações'],['settings','settings-2','Configurações']];
function toast(message,undo){$('#toast').innerHTML=`<span>${esc(message)}</span>${undo?'<button id="undo">Desfazer</button>':''}`;$('#toast').classList.add('show');undoAction=undo;if(undo)$('#undo').onclick=()=>{undoAction?.();$('#toast').classList.remove('show');};clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('#toast').classList.remove('show'),6500);}
function showModal(title,content,wide=false){closeModal();$('#modal-root').innerHTML=`<div class="overlay"><section role="dialog" aria-modal="true" aria-labelledby="dialog-title" class="modal ${wide?'wide':''}"><div class="modal-heading"><h2 id="dialog-title">${esc(title)}</h2><button class="icon-btn" data-close aria-label="Fechar">${icon('x')}</button></div>${content}</section></div>`;enhanceMoneyFields($('#modal-root'));renderIcons();$('[data-close]').onclick=()=>{if(!modalBusy)closeModal();};const overlay=$('.overlay');let backdropPressed=false;overlay.addEventListener('pointerdown',event=>{backdropPressed=event.target===overlay;});overlay.addEventListener('pointercancel',()=>{backdropPressed=false;});overlay.addEventListener('click',event=>{const dismiss=backdropPressed&&event.target===overlay;backdropPressed=false;if(dismiss&&!modalBusy)closeModal();});requestAnimationFrame(()=>$('.modal input:not([type=file]),.modal button')?.focus());}
function closeModal(){modalCleanup?.();modalCleanup=null;$('#modal-root').innerHTML='';}
function renderIcons(){createIcons({icons,attrs:{'stroke-width':1.8}});}
const themeKey='groceries-theme';
const darkQuery=window.matchMedia?.('(prefers-color-scheme: dark)');
function savedTheme(){try{return localStorage.getItem(themeKey);}catch{return null;}}
function currentTheme(){return document.documentElement.dataset.theme==='dark'?'dark':'light';}
function applyTheme(theme){
 document.documentElement.dataset.theme=theme;
 document.querySelector('meta[name=theme-color]')?.setAttribute('content',theme==='dark'?'#0e1613':'#f5f3ec');
}
function themeButton(){
 const dark=currentTheme()==='dark';
 return `<button class="avatar theme-toggle" data-action="theme" aria-label="${dark?'Ativar modo claro':'Ativar modo noturno'}" title="${dark?'Modo claro':'Modo noturno'}">${icon(dark?'sun':'moon')}</button>`;
}
function refreshThemeButtons(){
 const dark=currentTheme()==='dark';
 document.querySelectorAll('.theme-toggle').forEach(node=>{
  node.setAttribute('aria-label',dark?'Ativar modo claro':'Ativar modo noturno');
  node.title=dark?'Modo claro':'Modo noturno';
  node.innerHTML=icon(dark?'sun':'moon');
 });
 renderIcons();
}
function toggleTheme(){
 const theme=currentTheme()==='dark'?'light':'dark';
 try{localStorage.setItem(themeKey,theme);}catch{}
 applyTheme(theme);
 refreshThemeButtons();
}
applyTheme(savedTheme()||(darkQuery?.matches?'dark':'light'));
darkQuery?.addEventListener?.('change',event=>{if(!savedTheme()){applyTheme(event.matches?'dark':'light');refreshThemeButtons();}});
function button(text,action,ic,cls='primary'){return `<button class="${cls}" data-action="${action}">${ic?icon(ic):''}${text}</button>`;}
function empty(title,text,action){return `<div class="empty">${icon('shopping-basket')}<h3>${title}</h3><p>${text}</p>${action||''}</div>`;}
let renderedPage,renderedSearch;
function app(){
 const keepScroll=renderedPage===page&&renderedSearch===search;
 const previousScroll=keepScroll?['.price-analysis-scroll','.price-history-scroll','.catalog-filters'].map(selector=>[selector,$(selector)?.scrollTop||0,$(selector)?.scrollLeft||0]):[];
 renderedPage=page;renderedSearch=search;
 const field=document.activeElement?.id==='search'?document.activeElement:null;
 const selection=field?[field.selectionStart,field.selectionEnd,field.selectionDirection]:null;
 const active=nav.find(n=>n[0]===page);const items=records('item'),pending=items.filter(i=>i.bought<i.quantity),bought=items.filter(i=>i.bought>0);
 const status=!navigator.onLine?'Sem internet':state.household?(session.status==='syncing'?'Sincronizando':session.status==='error'?'Sincronização pendente':state.queue.length?'Alterações pendentes':'Casa conectada'):'Neste aparelho';
 $('#app').innerHTML=`<aside class="sidebar"><a class="brand" href="#" aria-label="Groceries, início"><span class="brand-icon">${icon('shopping-basket')}</span><span>Groceries</span></a><div class="sidebar-caption">MENOS ESQUECIMENTO. MAIS TEMPO.</div><nav>${nav.filter(([key])=>key!=='compare').map(([key,ic,title])=>`<button data-page="${key}" class="nav-item ${page===key?'active':''}">${icon(ic)}<span>${title}</span>${key==='list'?`<b>${pending.length}</b>`:''}</button>`).join('')}</nav><div class="sidebar-bottom"><button type="button" class="nav-item comparison-launch" data-action="comparison-dock" aria-haspopup="dialog" aria-expanded="${Boolean($('#comparison-dock'))}" aria-controls="comparison-dock">${icon('scale')}<span>Comparar</span></button><div class="little-illustration">${icon('sprout')}<strong>Uma casa, uma lista.</strong><p>Todo mundo pede.<br>Você compra com tranquilidade.</p></div></div></aside><main><header class="topbar"><span class="breadcrumb">Minha casa <span>/</span> ${active[2]}</span><a class="mobile-brand" href="#" aria-label="Groceries, início"><img src="${import.meta.env.BASE_URL}icon.svg" alt="" width="34" height="34"><span>Groceries</span></a><div class="top-actions"><button class="sync-pill ${session.status==='error'?'warn':''}" data-action="sync">${icon(!navigator.onLine?'wifi-off':state.household?'cloud-check':'hard-drive')}<span>${status}</span></button>${themeButton()}<button class="avatar" data-action="account" aria-label="Minha conta">${icon('user-round')}</button></div></header><div class="content"><div class="page-heading"><div><div class="eyebrow">${page==='list'?'DO PEDIDO AO CARRINHO':'GROCERIES'}</div><h1>${page==='list'?'O que a casa precisa?':active[2]}</h1><p>${({list:'A lista da casa, os preços e as compras em um só lugar.',products:'Seus produtos de sempre, prontos para a próxima compra.',compare:'Compare o custo por quilo, litro ou unidade.',history:'Cada ida ao mercado, guardada em um só lugar.',prices:'Saiba quanto pagou. Compare com mais clareza.',settings:'Deixe o Groceries do seu jeito.'})[page]}</p></div><div class="heading-actions ${page==='list'?'list-heading-actions':''}">${page==='list'?button(currentShoppingTrip()?'Cancelar ida':'Começar ida','shopping','shopping-cart','secondary')+button('Adicionar item','add','plus'):page==='products'?button(catalogSelecting?'Cancelar seleção':'Selecionar','catalog-select','list-checks','secondary')+button('Novo produto','product','plus'):page==='history'?button('Importar cupom','receipt','scan-line')+button('Importar cupom avulso','receipt-standalone','receipt','secondary'):''}</div></div>${session.error?`<div class="notice">${icon('cloud-off')}<span>${esc(session.error)}</span><button data-page="settings">Ver configuração</button></div>`:''}${state.conflicts.length?`<div class="notice">${icon('git-compare-arrows')}<span>${state.conflicts.length} alteração(ões) precisam de revisão porque outra pessoa editou o mesmo item.</span><button data-action="conflicts">Revisar</button></div>`:''}${({list:renderList,products:renderProducts,compare:renderCompare,history:renderHistory,prices:renderPrices,settings:renderSettings})[page]()}</div><footer>Groceries <span>Uma rotina mais leve começa aqui.</span></footer></main><nav class="mobile-nav">${nav.map(([key,ic,title])=>`<button data-page="${key}" class="${page===key?'active':''}" aria-label="${title}">${icon(ic)}<span>${({list:'Lista',products:'Produtos',history:'Cupons',settings:'Ajustes'})[key]||title}</span></button>`).join('')}</nav>`;
 enhanceMoneyFields($('#app'));renderIcons();bind();if(page==='prices')bindPriceAnalysis();if(page==='compare')bindComparison();
 for(const [selector,top,left] of previousScroll){const list=$(selector);if(list){list.scrollTop=top;list.scrollLeft=left;}}
 if(selection&&$('#search')){const searchInput=$('#search');searchInput.focus({preventScroll:true});searchInput.setSelectionRange(...selection);}
}
const comparisonInputs={A:{price:'',quantity:'',unit:'g'},B:{price:'',quantity:'',unit:'g'}};
const comparisonUnits=[['g','Gramas (g)'],['kg','Quilos (kg)'],['ml','Mililitros (mL)'],['L','Litros (L)'],['un','Unidades']];
function renderCompare(prefix='compare'){
 return `<div class="panel comparison-panel"><form id="${prefix}-form" class="comparison-form">${Object.entries(comparisonInputs).map(([key,values])=>`<fieldset><legend>Embalagem ${key}</legend><label>Preço da embalagem (R$)<input type="number" name="price${key}" min="0" step="0.01" inputmode="decimal" value="${esc(values.price)}" placeholder="0,00"></label><div class="form-row"><label>Quantidade<input type="number" name="quantity${key}" min="0.001" step="any" inputmode="decimal" value="${esc(values.quantity)}" placeholder="Ex.: 400"></label><label>Unidade<select name="unit${key}">${comparisonUnits.map(([value,label])=>`<option value="${value}" ${value===values.unit?'selected':''}>${label}</option>`).join('')}</select></label></div></fieldset>`).join('')}</form><div id="${prefix==='compare'?'comparison':prefix}-result" class="comparison-result" role="status"></div></div>`;
}
function bindComparison(prefix='compare'){
 const form=$('#'+prefix+'-form');
 if(!form)return;
 const result=$('#'+(prefix==='compare'?'comparison':prefix)+'-result');
 const unitMoney=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL',minimumFractionDigits:2,maximumFractionDigits:4});
 const update=()=>{
  const read=key=>{
   const price=form.elements['price'+key],quantity=form.elements['quantity'+key],unit=form.elements['unit'+key].value;
   comparisonInputs[key]={price:price.value,quantity:quantity.value,unit};
   return {price:price.value===''?NaN:Number(price.value),quantity:quantity.valueAsNumber,unit};
  };
  const comparison=comparePackages(read('A'),read('B'));
  if(comparison.status==='incomplete'){result.textContent='Informe o preço e a quantidade das duas embalagens.';return;}
  if(comparison.status==='incompatible'){result.textContent='Compare dois pesos, dois volumes ou duas quantidades em unidades.';return;}
  const {first,second,winner,savings}=comparison;
  const formattedSavings=savings<.1?'menos de 0,1%':savings.toLocaleString('pt-BR',{maximumFractionDigits:1})+'%';
  result.innerHTML=`<div class="comparison-costs"><div><span>Embalagem A</span><strong>${unitMoney.format(first.value)} / ${first.unit}</strong></div><div><span>Embalagem B</span><strong>${unitMoney.format(second.value)} / ${second.unit}</strong></div></div><p><strong>${winner?'A embalagem '+winner+' sai mais barata.':'As duas têm o mesmo preço por '+first.unit+'.'}</strong>${winner?' Ela custa '+formattedSavings+' a menos por '+first.unit+'.':''}</p>`;
 };
 form.oninput=update;
 form.onsubmit=event=>event.preventDefault();
 update();
}

function openComparisonDock(){
 const existing=$('#comparison-dock');
 if(existing){existing.querySelector('input')?.focus();return;}
 const dock=document.createElement('section');
 dock.id='comparison-dock';
 dock.setAttribute('role','dialog');
 dock.setAttribute('aria-modal','false');
 dock.setAttribute('aria-labelledby','comparison-dock-title');
 dock.innerHTML=`<div class="comparison-dock-header"><h2 id="comparison-dock-title">Comparar embalagens</h2><button class="icon-btn" type="button" aria-label="Fechar comparação" title="Fechar comparação">${icon('x')}</button></div>${renderCompare('compare-dock')}`;
 document.body.append(dock);
 $('[data-action=comparison-dock]')?.setAttribute('aria-expanded','true');
 dock.querySelector('.comparison-dock-header button').onclick=()=>{
  dock.remove();
  const button=$('[data-action=comparison-dock]');
  button?.setAttribute('aria-expanded','false');
  button?.focus();
 };
 enhanceMoneyFields(dock);
 bindComparison('compare-dock');
 renderIcons();
 dock.querySelector('input')?.focus();
}

function renderList(){
 const trip=currentShoppingTrip();
 const all=records('item');const comparisons=priceSeries(priceEntries(),records('product'),sectors());const count=all.length,bought=all.filter(i=>i.bought>=i.quantity).length;
 const est=all.reduce((sum,i)=>sum+i.quantity*(i.price||0),0),real=all.reduce((sum,i)=>sum+(i.bought||0)*(i.paidPrice??0),0);
 let shown=all.filter(i=>(filter==='pending'?i.bought<i.quantity:filter==='bought'?i.bought>0:true)&&normalize(i.name+' '+i.note).includes(normalize(search)));
 const groups=[...new Set([...sectors(),...shown.map(i=>i.sector)])];
 return `${renderShoppingStatus()}<div class="stats"><div class="stat"><span class="stat-icon green">${icon('list-checks')}</span><div><span>Na lista</span><strong>${count} <small>${count===1?'produto':'produtos'}</small></strong></div></div><div class="stat"><span class="stat-icon amber">${icon('shopping-cart')}</span><div><span>No carrinho</span><strong>${bought} <small>de ${count} completos</small></strong></div></div><div class="stat"><span class="stat-icon blue">${icon('wallet')}</span><div><span>Total estimado</span><strong>${money(est)}</strong><small class="${all.some(i=>i.price==null)?'':'estimate-complete'}">${all.some(i=>i.price==null)?'Estimativa incompleta':'Com os preços disponíveis'}</small></div></div></div><div class="list-layout"><section class="panel list-panel"><div class="list-toolbar"><div class="tabs">${[['all','Todos',all.length],['pending','Pendentes',all.filter(i=>i.bought<i.quantity).length],['bought','No carrinho',all.filter(i=>i.bought>0).length]].map(([key,label,n])=>`<button data-filter="${key}" class="${filter===key?'selected':''}">${label}<span>${n}</span></button>`).join('')}</div><label class="search">${icon('search')}<input id="search" type="text" inputmode="search" role="searchbox" placeholder="Buscar na lista" value="${esc(search)}" aria-label="Buscar na lista"></label></div>${shown.length?groups.filter(s=>shown.some(i=>i.sector===s)).map(s=>`<div class="sector-heading"><span>${icon(sectorIcon(s))}${esc(s)}</span><small>${shown.filter(i=>i.sector===s).length===1?'1 item':shown.filter(i=>i.sector===s).length+' itens'}</small></div><div>${shown.filter(i=>i.sector===s).sort((a,b)=>(a.bought>=a.quantity)-(b.bought>=b.quantity)) .map(item=>renderItem(item,matchingPriceSeries(item,comparisons),trip)).join('')}</div>`).join(''):empty(all.length?'Nenhum item por aqui':'Sua próxima compra começa aqui',all.length?'Tente outra busca ou filtro.':'Adicione o que está faltando. Quem mora com você também pode ajudar.',!all.length?button('Adicionar primeiro item','add','plus'):'')}<button class="add-row" data-action="add">${icon('plus')}Adicionar produto à lista</button></section><aside class="right-column"><div class="summary-card"><div class="summary-title">${icon('shopping-bag')}Sua compra</div><div class="progress-label"><span>Lista concluída</span><strong>${count?Math.round(bought/count*100):0}%</strong></div><div class="progress"><div style="width:${count?bought/count*100:0}%"></div></div><div class="summary-row"><span>Já no carrinho</span><strong>${money(real)}</strong></div><div class="summary-row muted"><span>Ainda na lista</span><span>${money(Math.max(0,est-real))}</span></div><div class="summary-total"><span>Total estimado</span><strong>${money(est)}</strong></div><button class="primary full" data-action="finish" ${!all.some(i=>i.bought>0)?'disabled':''}>${icon('check')}Finalizar compra</button><p class="micro">Os itens não comprados continuam na lista para a próxima vez.</p></div><div class="tip-card"><span class="tip-icon">${icon('lightbulb')}</span><h3>Faltou no mercado?</h3><p>Deixe o produto pendente. Ele continua aqui, sem precisar adicionar de novo.</p></div></aside></div>`;
}
function sectorIcon(s){return ({Hortifruti:'carrot',Padaria:'croissant',Laticínios:'milk','Carnes e ovos':'egg',Mercearia:'wheat',Bebidas:'cup-soda',Limpeza:'spray-can',Higiene:'bath',Tecnologia:'cpu',Salgadinhos:'popcorn'})[s]||'package';}
function renderItem(i,comparisons,trip){const done=i.bought>=i.quantity;return `<article class="item ${done?'done':''}" data-item-row="${i.id}"><button class="check-item ${done?'checked':i.bought>0?'partial':''}" data-check="${i.id}" aria-label="${done?'Desmarcar':'Marcar compra de'} ${esc(i.name)}">${i.bought>0?icon(done?'check':'minus'):''}</button><div class="item-main"><strong class="item-name">${esc(i.name)}</strong> <span class="item-quantity">${i.quantity} ${esc(i.unit||'un')}</span>${isShoppingRequestNew(i,trip)?'<span class="new-tag">Novo</span>':''}<div class="item-meta">${i.bought>0&&!done?`<span>${i.bought} no carrinho</span>`:''}${i.note||i.quickNote?`<span class="note">${esc([i.note,i.quickNote].filter(Boolean).join(' · '))}</span>`:''}<span class="requester">${esc(i.requester||'Você')}</span></div></div><div class="item-price">${i.price!=null?money(i.price):'<span>Sem preço</span>'}<small>${i.price!=null?'por '+esc(i.unit||'un'):''}</small></div><div class="item-actions">${comparisons.length?`<button class="icon-btn" data-shopping-market="${i.id}" aria-label="Ver onde ${esc(i.name)} está mais barato" title="Ver mercado mais barato">${icon('store')}</button>`:''}<button class="icon-btn more" data-edit="${i.id}" aria-label="Editar ${esc(i.name)}">${icon('pencil')}</button><button class="icon-btn item-trash" data-remove-item="${i.id}" aria-label="Remover ${esc(i.name)}" title="Remover da lista">${icon('trash-2')}</button></div></article>`;}
const catalogDrafts=new Map();
let catalogSelecting=false,catalogSector=null;
const catalogSelected=new Set();
function selectCatalogMode(){
 catalogSelecting=!catalogSelecting;
 catalogSelected.clear();
 app();
}
function changeSelectedSector(){
 const selected=records('product').filter(product=>catalogSelected.has(product.id));
 if(!selected.length)return;
 showModal('Alterar setor',`<form id="catalog-sector-form"><label>Setor para ${selected.length} produto(s)<select name="sector">${sectorOptions(selected[0].sector||'Sem setor')}</select></label><button class="primary">Aplicar setor</button></form>`);
 $('#catalog-sector-form').onsubmit=event=>{
  event.preventDefault();
  const sector=new FormData(event.currentTarget).get('sector');
  if(!sectors().includes(sector))return toast('Esse setor não está mais disponível.');
  const selectedIds=new Set(selected.map(product=>product.id));
  batch(()=>{
   for(const product of records('product')){
    if(selectedIds.has(product.id)&&product.sector!==sector)put('product',{...product,sector});
   }
   for(const item of records('item')){
    if(selectedIds.has(item.productId)&&item.sector!==sector)put('item',{...item,sector});
   }
  });
  catalogSelecting=false;
  catalogSelected.clear();
  closeModal();
  app();
  toast('Setor atualizado para os produtos selecionados.');
 };
}

function mergeCatalogProducts(){
 const selected=records('product').filter(product=>catalogSelected.has(product.id));
 if(selected.length<2)return;
 showModal('Unificar produtos',`<form id="merge-products"><label>Produto que ficará no catálogo<select name="target">${selected.map(product=>`<option value="${product.id}">${esc(product.name)}</option>`).join('')}</select></label><p class="micro">Use para nomes diferentes do mesmo produto. Os preços e as embalagens das compras anteriores serão preservados.</p><button class="primary">Confirmar unificação</button></form>`);
 $('#merge-products').onsubmit=event=>{
  event.preventDefault();
  const target=get(new FormData(event.currentTarget).get('target'));
  if(!target)return toast('O produto escolhido não está mais disponível.');
  const removed=new Set(selected.map(product=>product.id).filter(id=>id!==target.id));
  const aliases=new Set(selected.filter(product=>removed.has(product.id)).map(product=>normalize(product.name)));
  batch(()=>{
   for(const key of aliases)rememberName(key,target.name);
   for(const alias of records('alias')){
    if(!alias.key.startsWith('market:')&&aliases.has(normalize(alias.name)))rememberName(alias.key,target.name);
   }
   for(const item of records('item')){
    if(removed.has(item.productId)||(!item.productId&&aliases.has(normalize(item.name)))){
     put('item',{...item,productId:target.id,name:target.name,sector:target.sector||item.sector});
    }
   }
   for(const purchase of records('purchase')){
    let changed=false;
    const lines=purchase.lines.map(line=>{
     if(!removed.has(line.productId)&&(line.productId||!aliases.has(normalize(line.name))))return line;
     changed=true;
     if(line.sourceName)rememberName(normalize(line.sourceName),target.name);
     return {...line,productId:target.id};
    });
    if(changed)put('purchase',{...purchase,lines});
   }
   for(const id of removed)remove(id);
  });
  catalogSelecting=false;
  catalogSelected.clear();
  closeModal();
  app();
  toast('Produtos unificados.');
 };
}

function renderProducts(){
 const catalog=records('product'),prices=priceEntries();
 if(catalogSector&&!sectors().includes(catalogSector))catalogSector=null;
 const products=catalog.filter(product=>(!catalogSector||(product.sector||'Sem setor')===catalogSector)&&normalize(product.name+' '+product.sector).includes(normalize(search)))
  .sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
 return `<div class="panel"><div class="panel-toolbar"><h2>Seu catálogo <span class="badge">${catalog.length}</span></h2><label class="search">${icon('search')}<input id="search" type="text" inputmode="search" role="searchbox" value="${esc(search)}" placeholder="Buscar produto" aria-label="Buscar produto"></label></div><div class="catalog-filters" role="group" aria-label="Filtrar produtos por setor"><button class="secondary" data-sector-filter="" aria-pressed="${catalogSector===null}">Todos</button>${sectors().map(sector=>`<button class="secondary" data-sector-filter="${esc(sector)}" aria-pressed="${catalogSector===sector}">${esc(sector)}</button>`).join('')}</div>${catalogSelecting?`<div class="catalog-selection"><span>${catalogSelected.size} selecionado(s)</span><div class="catalog-selection-actions"><button class="secondary" data-action="catalog-sector" ${catalogSelected.size===0?'disabled':''}>Alterar setor</button><button class="primary" data-action="catalog-merge" ${catalogSelected.size<2?'disabled':''}>Unificar produtos</button></div></div>`:''}${products.length?`<ul class="catalog-list">${products.map(product=>{const latest=latestCatalogPrice(product,prices);return `<li class="catalog-row ${catalogSelecting?'catalog-selecting':''}">${catalogSelecting?`<input type="checkbox" data-catalog-choice="${product.id}" aria-label="Selecionar ${esc(product.name)}" ${catalogSelected.has(product.id)?'checked':''}>`:`<span class="catalog-icon" aria-hidden="true">${icon(sectorIcon(product.sector))}</span>`}<div class="catalog-name"><strong>${esc(product.name)}</strong><small>${esc(product.sector||'Sem setor')}</small></div><div class="catalog-price"><strong>${priceLabel(latest?.price??product.lastPrice)}</strong>${latest?`<small>${discountPerUnit(latest)>0?'Desconto '+money(discountPerUnit(latest)):'Sem desconto'}</small>${priceLabel(originalPrice(latest))!==priceLabel(latest.price)?`<small>Original ${priceLabel(originalPrice(latest))}</small>`:''}<small>${esc(latest.market)}</small>`:''}</div>${catalogSelecting?'':`<form class="catalog-add" data-catalog-add="${product.id}"><div class="catalog-quantity"><button type="button" class="icon-btn" data-qty="-1" aria-label="Diminuir quantidade de ${esc(product.name)}">${icon('minus')}</button><input name="quantity" type="number" min=".001" max="100000" step="any" inputmode="decimal" required value="${esc(catalogDrafts.get(product.id)?.quantity??1)}" aria-label="Quantidade de ${esc(product.name)}"><button type="button" class="icon-btn" data-qty="1" aria-label="Aumentar quantidade de ${esc(product.name)}">${icon('plus')}</button></div><input name="note" class="catalog-note" value="${esc(catalogDrafts.get(product.id)?.note)}" placeholder="Observação" maxlength="300" aria-label="Observação para ${esc(product.name)}"><button class="primary catalog-submit" type="submit" aria-label="Adicionar ${esc(product.name)} à lista">${icon('plus')}<span>À lista</span></button></form><button class="icon-btn catalog-edit" data-product-edit="${product.id}" aria-label="Editar ${esc(product.name)}" title="Editar produto">${icon('pencil')}</button>`}</li>`;}).join('')}</ul>`:catalog.length?empty('Nenhum produto encontrado','Tente buscar por outro nome ou setor.'):empty('Seu catálogo está vazio','Adicione um produto para reutilizá-lo nas próximas compras.',button('Cadastrar produto','product','plus'))}</div>`;
}
function renderHistory(){const purchases=records('purchase').sort((a,b)=>b.date.localeCompare(a.date));return `<div class="panel"><div class="panel-toolbar"><h2>Compras finalizadas <span class="badge">${purchases.length}</span></h2><span class="muted">Total registrado: ${money(purchases.reduce((s,p)=>s+p.total,0))}</span></div>${purchases.length?purchases.map(p=>`<button class="purchase-row" data-purchase="${p.id}"><span class="purchase-icon">${icon('store')}</span><span class="purchase-info"><strong>${esc(p.market)}</strong><small>${dateLabel(p.date)} · ${p.lines.length} produtos${p.controlAIEligible===true?' <span class="controlai-tag">ControlAI</span>':''}</small></span><strong>${money(p.total)}</strong>${icon('chevron-right')}</button>`).join(''):empty('Cada compra tem sua história','Finalize uma compra ou importe um cupom para começar seu histórico.',button('Ler cupom','receipt','scan-line'))}</div>`;}
function priceEntries(){return purchasePrices(records('purchase'));}
let priceHistoryOpen=false,priceTrend='all';
let priceSort={key:'product',direction:'ascending'};
const priceSortOptions=[['product','Produto'],['latest','Último preço pago'],['change','Variação'],['market','Melhor mercado']];
function mobilePriceSort(){
 return `<div class="price-sort-mobile"><label>Ordenar por <select id="price-sort-mobile">${priceSortOptions.map(([key,label])=>`<option value="${key}" ${priceSort.key===key?'selected':''}>${label}</option>`).join('')}</select></label><button class="secondary" id="price-sort-direction">${icon(priceSort.direction==='ascending'?'arrow-up':'arrow-down')}${priceSort.direction==='ascending'?'Crescente':'Decrescente'}</button></div>`;
}
function sortHeading(key,label){
 const active=priceSort.key===key;
 const direction=active?priceSort.direction:'none';
 const glyph=active?(direction==='ascending'?'arrow-up':'arrow-down'):'arrow-up-down';
 return '<th aria-sort="'+direction+'"><button type="button" class="price-sort" data-price-sort="'+key+'">'+label+icon(glyph)+'</button></th>';
}
function resetPriceTableScroll(){
 const table=$('.price-analysis-scroll');
 if(table)table.scrollTop=0;
}
const percent=value=>new Intl.NumberFormat('pt-BR',{style:'percent',maximumFractionDigits:1,signDisplay:'exceptZero'}).format(value/100);
const trendClass=value=>value>0?'trend-up':value<0?'trend-down':'muted';
function presentationOf(line){
 return [line.presentation,hasPackageSize(line)?line.size+' '+(line.packUnit||'un'):''].filter(Boolean).join(' · ');
}
function visiblePriceSeries(){return searchPriceSeries(priceSeries(priceEntries(),records('product'),sectors()),search);}
function renderPrices(){
 const lines=priceEntries().filter(line=>normalize(line.name+' '+line.market).includes(normalize(search)));
 const available=visiblePriceSeries();
 const series=filterAndSortPrices(available,priceTrend,priceSort);
 const changes=sectorChanges(available,sectors());
 return `<section class="panel price-analysis"><div class="panel-toolbar"><h2>Análise de preços</h2><label class="search">${icon('search')}<input id="search" type="text" inputmode="search" role="searchbox" value="${esc(search)}" placeholder="Produto ou mercado" aria-label="Buscar preços"></label></div><p class="price-explainer">A variação compara a primeira e a última compra de cada apresentação desde o primeiro registro. Se houver preços diferentes no mesmo cupom, o gráfico usa a média.</p>${available.length?`<div class="price-overview"><button class="secondary trend-filter" data-price-trend="all" aria-pressed="${priceTrend==='all'}"><strong>${available.length}</strong> Todas</button><button class="secondary trend-filter" data-price-trend="up" aria-pressed="${priceTrend==='up'}"><strong>${available.filter(item=>item.change>0).length}</strong> Subiram</button><button class="secondary trend-filter" data-price-trend="down" aria-pressed="${priceTrend==='down'}"><strong>${available.filter(item=>item.change<0).length}</strong> Caíram</button><button class="secondary" id="sector-chart" ${changes.length?'':'disabled'}>${icon('chart-bar')}Gráfico por setor</button></div>${mobilePriceSort()}<div class="table-scroll price-analysis-scroll"><table><thead><tr>${sortHeading('product','Produto')}${sortHeading('latest','Último preço pago')}${sortHeading('change','Variação')}${sortHeading('market','Melhor mercado')}<th>Gráfico</th></tr></thead><tbody>${series.map((item,index)=>{const markets=latestByMarket(item),best=markets[0];return `<tr><td><strong>${esc(item.name)}</strong><small>${esc([presentationOf(item),item.sector].filter(Boolean).join(' · '))}</small></td><td>${priceLabel(item.latest.price)} / ${esc(item.unit)}<small>${esc(item.latest.market)} · ${dateLabel(item.latest.date)}</small></td><td>${item.change==null?'<span class="muted">Sem comparação</span>':`<strong class="${trendClass(item.change)}">${percent(item.change)}</strong><small>Desde ${dateLabel(item.first.date)}</small>`}</td><td><button class="text-btn best-market" data-market-compare="${index}">${esc(best.market)}<small>${money(best.price)}${markets.length===1?' · 1 mercado':''}</small></button></td><td><button class="icon-btn" data-price-chart="${index}" aria-label="Ver gráfico de ${esc(item.name)}" title="Ver gráfico">${icon('chart-no-axes-combined')}</button></td></tr>`;}).join('')}</tbody></table></div>${series.length?'':'<p class="price-explainer">Nenhum produto neste filtro.</p>'}`:empty('Nenhum preço para analisar','Registre uma compra com preços ou ajuste a busca.')}</section><details class="panel price-history" ${priceHistoryOpen?'open':''}><summary>Histórico de preços <span>${lines.length} registros</span></summary>${lines.length?`<div class="table-scroll price-history-scroll"><table><thead><tr><th>Produto</th><th>Mercado</th><th>Data</th><th>Original</th><th>Pago</th><th>Preço base</th></tr></thead><tbody>${lines.map(line=>{
  const base=hasPackageSize(line)?unitPrice(line.price,line.size,line.packUnit||'un'):unitPrice(line.price,1,line.unit||'un');
  return `<tr><td><strong>${esc(line.name)}</strong><small>${esc(presentationOf(line))}</small></td><td>${esc(line.market)}</td><td>${dateLabel(line.date)}</td><td>${priceLabel(originalPrice(line))}</td><td>${priceLabel(line.price)}${line.allocatedDiscount>0?'<small>Desconto geral rateado</small>':''}</td><td>${base?money(base.value)+' / '+base.unit:'—'}</td></tr>`;
 }).join('')}</tbody></table></div>`:empty('Nenhum preço registrado','Os preços aparecem aqui depois de finalizar compras com valores informados.')}</details>`;
}
function bindPriceAnalysis(){
 const history=$('.price-history');
 if(history)history.ontoggle=()=>{priceHistoryOpen=history.open;};
 const available=visiblePriceSeries();
 const series=filterAndSortPrices(available,priceTrend,priceSort);
 for(const button of document.querySelectorAll('[data-price-trend]')){
  button.onclick=()=>{priceTrend=button.dataset.priceTrend;resetPriceTableScroll();app();};
 }
 for(const button of document.querySelectorAll('[data-price-sort]')){
  button.onclick=()=>{
   const key=button.dataset.priceSort;
   priceSort={key,direction:priceSort.key===key&&priceSort.direction==='ascending'?'descending':'ascending'};
   resetPriceTableScroll();
   app();
  };
 }
 $('#price-sort-mobile')?.addEventListener('change',event=>{
  priceSort={key:event.currentTarget.value,direction:'ascending'};
  resetPriceTableScroll();app();
 });
 $('#price-sort-direction')?.addEventListener('click',()=>{
  priceSort={...priceSort,direction:priceSort.direction==='ascending'?'descending':'ascending'};
  resetPriceTableScroll();app();
 });
 for(const button of document.querySelectorAll('[data-price-chart]')){
  button.onclick=()=>productPriceChart(series[Number(button.dataset.priceChart)]);
 }
 for(const button of document.querySelectorAll('[data-market-compare]')){
  button.onclick=()=>{const item=series[Number(button.dataset.marketCompare)];showMarketComparison(item.name,[item]);};
 }
 $('#sector-chart')?.addEventListener('click',()=>sectorPriceChart(sectorChanges(available,sectors())));
}
function showMarketComparison(name,series){
 const blocks=series.map(item=>{
  const markets=latestByMarket(item);
  return `<section class="market-comparison"><h3>${esc(presentationOf(item)||'Por '+item.unit)}</h3><ul>${markets.map((point,index)=>`<li><div><strong>${esc(point.market)}</strong><small>${dateLabel(point.date)}${index===0&&markets.length>1?' · menor preço registrado':''}</small></div><strong>${money(point.price)} / ${esc(item.unit)}</strong></li>`).join('')}</ul></section>`;
 }).join('');
 showModal(name,`<p class="muted">Último preço pago em cada mercado, do menor ao maior.</p>${blocks}`);
}

function drawPriceTimeline(canvas,points){
 const width=canvas.clientWidth,height=canvas.clientHeight;
 if(!width||!height)return;
 const density=window.devicePixelRatio||1;
 canvas.width=Math.round(width*density);
 canvas.height=Math.round(height*density);
 const ctx=canvas.getContext('2d');
 if(!ctx)return;
 ctx.scale(density,density);
 const left=75,right=width-16,top=15,bottom=height-36;
 const prices=points.map(point=>point.price);
 const min=Math.min(...prices),max=Math.max(...prices);
 const padding=Math.max((max-min)*.12,max*.07,.05);
 const low=Math.max(0,min-padding),high=max+padding;
 const earliest=Date.parse(points[0].date),latest=Date.parse(points.at(-1).date);
 const x=(point,index)=>earliest!==latest?left+(Date.parse(point.date)-earliest)/(latest-earliest)*(right-left):
  points.length===1?left:left+index/(points.length-1)*(right-left);
 const y=price=>bottom-(price-low)/(high-low)*(bottom-top);
 ctx.font="600 12px 'Plus Jakarta Sans Variable', system-ui, sans-serif";
 const css=getComputedStyle(document.documentElement),color=(name,fallback)=>css.getPropertyValue(name).trim()||fallback;
 const gridColor=color('--border','#ece8de'),textColor=color('--muted','#5d6d64'),dashColor=color('--border-hover','#a9b6ad'),lineColor=color('--jade','#17503f'),pointFill=color('--surface','#ffffff');
 ctx.textBaseline='middle';
 ctx.textAlign='right';
 for(let step=0;step<=4;step++){
  const price=low+(high-low)*step/4,pos=y(price);
  ctx.strokeStyle=gridColor;ctx.lineWidth=1;
  ctx.beginPath();ctx.moveTo(left,pos);ctx.lineTo(right,pos);ctx.stroke();
  ctx.fillStyle=textColor;ctx.fillText(money(price),left-8,pos,66);
 }
 ctx.strokeStyle=dashColor;ctx.setLineDash([5,4]);
 ctx.beginPath();ctx.moveTo(left,y(points[0].price));ctx.lineTo(right,y(points[0].price));ctx.stroke();
 ctx.setLineDash([]);ctx.strokeStyle=lineColor;ctx.lineWidth=3;ctx.lineCap='round';ctx.lineJoin='round';
 ctx.beginPath();
 points.forEach((point,index)=>index===0?ctx.moveTo(x(point,index),y(point.price)):ctx.lineTo(x(point,index),y(point.price)));
 ctx.stroke();
 points.forEach((point,index)=>{
  ctx.fillStyle=pointFill;ctx.strokeStyle=lineColor;ctx.lineWidth=2.5;ctx.beginPath();ctx.arc(x(point,index),y(point.price),index===0?5.5:4,0,Math.PI*2);ctx.fill();ctx.stroke();
 });
 ctx.fillStyle=textColor;ctx.textAlign='left';
 ctx.fillText(dateLabel(points[0].date),left,bottom+22);
 if(earliest!==latest){ctx.textAlign='right';ctx.fillText(dateLabel(points.at(-1).date),right,bottom+22);}
 return points.map((point,index)=>({point,x:x(point,index),y:y(point.price)}));
}
function productPriceChart(series){
 const points=priceChartTimeline(series),first=points[0];
 showModal(series.name,`<p class="muted">${esc(presentationOf(series)||series.sector)} · preço pago por ${esc(series.unit)}</p><p class="chart-reference"><strong>Preço inicial: ${money(first.price)}</strong> · ${dateLabel(first.date)} · ${esc(first.market)}</p><div class="price-chart-wrap"><canvas class="price-timeline" role="img" aria-label="Evolução do preço desde ${dateLabel(first.date)}, começando em ${money(first.price)}. Os valores estão disponíveis logo abaixo."></canvas><div class="chart-tooltip" role="status" hidden></div></div><details class="chart-values"><summary>Ver valores do gráfico</summary><ol class="price-bars">${points.map(point=>`<li><div><span>${dateLabel(point.date)} · ${esc(point.market)}</span><strong>${money(point.price)}</strong></div></li>`).join('')}</ol></details>`);
 const canvas=$('.price-timeline'),tooltip=$('.chart-tooltip');
 let hits=[];
 const draw=()=>{hits=drawPriceTimeline(canvas,points)||[];tooltip.hidden=true;};
 const showPrice=event=>{
  const bounds=canvas.getBoundingClientRect();
  const mouseX=event.clientX-bounds.left,mouseY=event.clientY-bounds.top;
  let closest=null,distance=16;
  for(const hit of hits){
   const next=Math.hypot(hit.x-mouseX,hit.y-mouseY);
   if(next<=distance){closest=hit;distance=next;}
  }
  tooltip.hidden=!closest;
  if(!closest)return;
  tooltip.textContent=money(closest.point.price)+' · '+dateLabel(closest.point.date)+' · '+closest.point.market;
  const half=tooltip.offsetWidth/2;
  tooltip.style.left=Math.max(half,Math.min(bounds.width-half,closest.x))+'px';
  tooltip.style.top=Math.max(8,closest.y-tooltip.offsetHeight-8)+'px';
 };
 canvas.onpointermove=showPrice;
 canvas.onpointerdown=showPrice;
 canvas.onpointerleave=()=>{tooltip.hidden=true;};
 if('ResizeObserver' in window){
  const observer=new ResizeObserver(draw);
  observer.observe(canvas);
  modalCleanup=()=>observer.disconnect();
 }
 draw();
}

function sectorPriceChart(rows){
 const max=Math.max(1,...rows.map(row=>Math.abs(row.change)));
 showModal('Variação por setor',`<p class="muted">Média das variações das apresentações com pelo menos dois preços comparáveis. Cada apresentação tem o mesmo peso.</p><ol class="price-bars">${rows.map(row=>`<li><div><span>${esc(row.sector)} · ${row.count} ${row.count===1?'apresentação':'apresentações'}</span><strong class="${trendClass(row.change)}">${percent(row.change)}</strong></div><div class="price-bar-track ${trendClass(row.change)}" aria-hidden="true"><i style="--bar:${Math.abs(row.change)/max*100}%"></i></div></li>`).join('')}</ol>`);
}
function renderSettings(){return `<div class="settings-grid"><section class="panel settings-card"><div class="section-icon">${icon('user-round')}</div><h2>Você e sua casa</h2><p>Seu nome identifica quem pediu cada produto.</p><form id="name-form"><label>Seu nome<input name="name" maxlength="60" value="${esc(state.name)}" required placeholder="Como você quer aparecer?"></label><button class="secondary" type="submit">Salvar nome</button></form><hr><h3>${esc(state.household?.name||'Compartilhe a lista')}</h3><p>${state.household?'Pessoas com o código podem entrar na casa e participar das compras.':'Entre na sua conta para criar uma casa ou participar da lista de outra pessoa.'}</p>${button(state.household?'Gerenciar casa':'Configurar compartilhamento','house','users','secondary')}${button(session.user?'Minha conta':'Entrar ou criar conta','account','log-in','text-btn')}</section><section class="panel settings-card"><div class="section-icon">${icon('layout-list')}</div><h2>Setores do mercado</h2><p>Organize na mesma ordem do seu percurso. Arrume os setores com as setas.</p><div class="sector-settings">${sectors().map((s,i)=>`<div><span>${icon(sectorIcon(s))}${esc(s)}</span><div><button class="icon-btn" data-sector-up="${i}" aria-label="Mover ${esc(s)} para cima" ${i===0?'disabled':''}>${icon('arrow-up')}</button><button class="icon-btn" data-sector-edit="${i}" aria-label="Renomear ${esc(s)}">${icon('pencil')}</button><button class="icon-btn" data-sector-remove="${i}" aria-label="Remover ${esc(s)}">${icon('x')}</button></div></div>`).join('')}</div>${button('Criar setor','sector','plus','secondary')}</section><section class="panel settings-card"><div class="section-icon">${icon('smartphone')}</div><h2>Seu aplicativo, sempre à mão</h2><p>Instale pelo navegador para abrir como aplicativo. Sua lista fica disponível mesmo sem internet após o primeiro acesso.</p>${button('Como instalar','install','download','secondary')}<hr><h3>Seus dados</h3><p>Exporte um backup para guardar suas listas, produtos e histórico.</p>${button('Exportar backup','export','download','secondary')}<label class="file-label secondary">${icon('upload')}Restaurar backup<input id="backup-file" type="file" accept="application/json,.json" hidden></label><p class="micro">A restauração adiciona registros ausentes. Dados existentes com o mesmo identificador são preservados.</p></section></div>`;}
function bind(){
 document.querySelectorAll('[data-page]').forEach(el=>el.onclick=()=>{page=el.dataset.page;search='';app();window.scrollTo(0,0);});
 document.querySelectorAll('.brand,.mobile-brand').forEach(link=>link.onclick=e=>{e.preventDefault();page='list';search='';app();window.scrollTo(0,0);});
 document.querySelectorAll('[data-action]').forEach(el=>el.onclick=()=>actions[el.dataset.action]?.());
 document.querySelectorAll('[data-filter]').forEach(el=>el.onclick=()=>{filter=el.dataset.filter;app();});
 const searchInput=$('#search');
 if(searchInput){
  const updateSearch=event=>{
   if(event.isComposing||search===searchInput.value)return;
   search=searchInput.value;
   app();
  };
  searchInput.oninput=updateSearch;
  searchInput.oncompositionend=updateSearch;
 }
 document.querySelectorAll('[data-item-row]').forEach(row=>row.onclick=event=>{
  if(event.target.closest('.item-actions'))return;
  const item=get(row.dataset.itemRow);
  if(!item)return;
  const checked=item.bought>0;
  put('item',checked?{...item,bought:0,paidPrice:undefined}:purchaseItem(item,item.quantity,null));
  toast(checked?'Produto desmarcado.':'Produto no carrinho.',()=>put('item',item));
 });
 for(const button of document.querySelectorAll('[data-shopping-market]')){
  button.onclick=()=>{
   const item=get(button.dataset.shoppingMarket);
   if(!item)return;
   const comparisons=matchingPriceSeries(item,priceSeries(priceEntries(),records('product'),sectors()));
   if(comparisons.length)showMarketComparison(item.name,comparisons);
  };
 }
 document.querySelectorAll('[data-edit]').forEach(el=>el.onclick=()=>itemDialog(get(el.dataset.edit)));
 bindCatalogForms();
 for(const button of document.querySelectorAll('[data-remove-item]'))button.onclick=()=>confirmRemoveItem(button.dataset.removeItem);
 for(const button of document.querySelectorAll('[data-sector-filter]'))button.onclick=()=>{catalogSector=button.dataset.sectorFilter||null;app();};
 for(const control of document.querySelectorAll('[data-catalog-choice]')){
  control.onchange=()=>{
   if(control.checked)catalogSelected.add(control.dataset.catalogChoice);
   else catalogSelected.delete(control.dataset.catalogChoice);
   const status=$('.catalog-selection span'),merge=$('[data-action="catalog-merge"]');
   status.textContent=catalogSelected.size+' selecionado(s)';
   merge.disabled=catalogSelected.size<2;
   $('[data-action="catalog-sector"]').disabled=catalogSelected.size===0;
  };
  const row=control.closest('.catalog-row');
  if(row)row.onclick=event=>{
   if(event.target===control)return;
   control.checked=!control.checked;
   control.dispatchEvent(new Event('change'));
  };
 }
 document.querySelectorAll('[data-product-edit]').forEach(el=>el.onclick=()=>productDialog(get(el.dataset.productEdit)));
 document.querySelectorAll('[data-purchase]').forEach(el=>el.onclick=()=>purchaseDialog(get(el.dataset.purchase)));
 $('#name-form')?.addEventListener('submit',async event=>{
  event.preventDefault();
  const form=event.currentTarget,button=form.querySelector('button');
  button.disabled=true;
  try{await saveDisplayName(form.elements.name.value);toast('Nome atualizado.');}
  catch(error){toast(error.message);}
  finally{button.disabled=false;}
 });
 document.querySelectorAll('[data-sector-up]').forEach(el=>el.onclick=()=>{let list=[...sectors()],i=+el.dataset.sectorUp;[list[i-1],list[i]]=[list[i],list[i-1]];setSectors(list);});
 document.querySelectorAll('[data-sector-edit]').forEach(el=>el.onclick=()=>sectorDialog(+el.dataset.sectorEdit));
 document.querySelectorAll('[data-sector-remove]').forEach(el=>el.onclick=()=>{const name=sectors()[+el.dataset.sectorRemove];if(name==='Sem setor')return toast('O setor padrão precisa permanecer.');confirmDialog('Remover setor?',`Os produtos de “${name}” passam para Sem setor.`,()=>{for(const kind of ['item','product'])for(const r of records(kind).filter(r=>r.sector===name))put(kind,{...r,sector:'Sem setor'});setSectors(sectors().filter(s=>s!==name));});});
 $('#backup-file')?.addEventListener('change',restoreBackup);
}
function renderShoppingStatus(){
 const trips=otherShoppingTrips();
 const prompt=canEnableShoppingNotifications()?button('Ativar notificações','shopping-notifications','bell','secondary'):'';
 if(!trips.length&&!prompt)return '';
 return `<div class="shopping-status">${trips.map(trip=>`<p><strong>${esc(trip.name)}</strong> está no mercado agora. Adicione à lista o que estiver faltando.</p>`).join('')}${prompt}</div>`;
}
function shoppingTripDialog(){
 if(currentShoppingTrip()){stopShoppingTrip();app();return;}
 showModal('Começar ida','<p>Você está indo para o mercado agora?</p><div class="modal-actions"><button class="secondary" id="trip-no">Não</button><button class="primary" id="trip-yes">Sim</button></div>');
 $('#trip-no').onclick=closeModal;
 $('#trip-yes').onclick=()=>{
  closeModal();
  startShoppingTrip(requesterName());
  app();
  void enableShoppingNotifications().then(app).catch(()=>{});
 };
}
const actions={theme:toggleTheme,'comparison-dock':openComparisonDock,'catalog-select':selectCatalogMode,'catalog-merge':mergeCatalogProducts,'catalog-sector':changeSelectedSector,shopping:shoppingTripDialog,'shopping-notifications':async()=>{await enableShoppingNotifications().catch(()=>{});app();},add:()=>itemDialog(),product:()=>productDialog(),receipt:()=>receiptDialog(),'receipt-standalone':()=>receiptDialog(undefined,true),finish:()=>finishDialog(),account:()=>accountDialog(),house:()=>houseDialog(),sync:()=>{if(state.household){void sync();toast('Tentando sincronizar…');}else toast('Lista salva neste aparelho. Entre na sua conta para compartilhar.');},sector:()=>sectorDialog(),install:()=>install(),export:()=>exportBackup(),conflicts:()=>conflictDialog()};
function bindCatalogForms(){
 document.querySelectorAll('[data-catalog-add]').forEach(form=>{
  const id=form.dataset.catalogAdd;
  const quantity=form.elements.quantity,note=form.elements.note;
  const remember=()=>catalogDrafts.set(id,{quantity:quantity.value,note:note.value});
  form.oninput=remember;
  for(const button of form.querySelectorAll('[data-qty]')){
   button.onclick=()=>{
    const current=quantity.valueAsNumber;
    const next=(Number.isFinite(current)?current:1)+Number(button.dataset.qty);
    quantity.value=Math.min(100000,Math.max(Number.isInteger(current)?1:.001,Math.round(next*1000)/1000));
    remember();
   };
  }
  form.onsubmit=event=>{
   event.preventDefault();
   const product=get(id),qty=number(quantity.value),observation=note.value.trim();
   if(!product||!(qty>0&&qty<=100000))return;
   const unit=product.unit||'un',latest=latestCatalogPrice(product,priceEntries());
   const existing=records('item').find(item=>item.unit===unit&&normalize(item.name)===normalize(product.name));
   const newQuantity=Math.round(((existing?.quantity||0)+qty)*1000)/1000;
   if(newQuantity>100000){toast('A quantidade total deve ser de até 100.000.');return;}
   catalogDrafts.delete(id);
   let itemId;
   if(existing){
    const notes=[...new Set([existing.quickNote,observation].filter(Boolean))];
    itemId=put('item',{...existing,quantity:newQuantity,quickNote:notes.join(' · '),lastRequest:freshRequest(requesterName())});
   }else{
    itemId=put('item',{productId:id,name:product.name,quantity:newQuantity,bought:0,unit,sector:product.sector||'Sem setor',price:latest?.price??product.lastPrice??null,size:product.size||1,packUnit:product.packUnit||unit,presentation:product.presentation||'',quickNote:observation,createdAt:Date.now(),requester:requesterName(),lastRequest:freshRequest(requesterName())});
   }
   toast(existing?'Quantidade atualizada na lista.':'Produto adicionado à lista.',()=>existing?put('item',existing):remove(itemId));
  };
 });
}
function sectorOptions(selected){return [...new Set([...sectors(),selected].filter(Boolean))].map(s=>`<option ${s===selected?'selected':''}>${esc(s)}</option>`).join('');}
function units(selected='un'){return ['un','kg','g','L','ml','pacote','caixa'].map(s=>`<option ${s===selected?'selected':''}>${s}</option>`).join('');}
function requestDetails(name,product,item){
 const unchanged=item&&normalize(item.name)===normalize(name);
 const normalized=normalize(name);
 const measure=/(?:^| )\d+ (kg|g|ml|l)$/.test(normalized)?null:normalized.match(/(?:^| )(kg|g|ml|l)$/)?.[1];
 const unit=(unchanged?item.unit:null)||product?.unit||(measure==='l'?'L':measure)||'un';
 const latest=product?latestCatalogPrice(product,priceEntries()):null;
 return {
  sector:(unchanged?item.sector:null)||product?.sector||suggestSector(name,sectors()),
  unit,
  price:(unchanged?item.price:null)??latest?.price??product?.lastPrice??null,
  size:(unchanged?item.size:null)||product?.size||1,
  packUnit:(unchanged?item.packUnit:null)||product?.packUnit||unit,
  presentation:(unchanged?item.presentation:null)||product?.presentation||''
 };
}
function requesterName(){
 return state.name||session.user?.user_metadata?.groceries_display_name||session.user?.user_metadata?.full_name||'Você';
}
function confirmRemoveItem(id){
 const item=get(id);
 if(!item)return;
 confirmDialog('Remover da lista?',`Remover “${item.name}” da lista de compras?`,()=>{
  const current=get(id);
  if(!current)return;
  remove(id);
  toast('Item removido.',()=>put('item',current));
 });
}

function fitItemDialog(){
 const overlay=$('.overlay');
 const dialog=overlay.querySelector('.modal');
 overlay.classList.add('item-overlay');
 dialog.classList.add('item-modal');
 const viewport=window.visualViewport;
 if(!viewport)return;
 const resize=()=>{
  overlay.style.setProperty('--item-viewport-height',viewport.height+'px');
  overlay.style.setProperty('--item-viewport-top',viewport.offsetTop+'px');
 };
 resize();
 viewport.addEventListener('resize',resize);
 viewport.addEventListener('scroll',resize);
 modalCleanup=()=>{
  viewport.removeEventListener('resize',resize);
  viewport.removeEventListener('scroll',resize);
 };
}

function itemDialog(item=null,product=null){
 const p=product|| (item?.productId?get(item.productId):null);const value=item||{name:p?.name||'',quantity:1,unit:p?.unit||'un',sector:p?.sector||'Sem setor',price:p?.lastPrice??null,size:p?.size||1,packUnit:p?.packUnit||'un',presentation:p?.presentation||''};
 showModal(item?'Editar item':'Adicionar à lista',`<form id="item-form"><div class="item-form-body"><label>Produto<input name="name" id="product-name" value="${esc(value.name)}" placeholder="Ex.: leite integral" maxlength="120" required autocomplete="off"></label><div id="duplicate-hint" class="field-hint"></div><div id="catalog-matches" class="catalog-matches"></div><div class="item-quantity-and-facts"><div class="item-quantity-field"><label for="item-quantity">Quantidade</label><div class="catalog-quantity item-quantity-stepper"><button type="button" class="icon-btn" data-item-qty="-1" aria-label="Diminuir uma unidade">${icon('minus')}</button><input id="item-quantity" name="quantity" type="number" min="0.001" max="100000" step="0.001" inputmode="decimal" value="${value.quantity}" required><button type="button" class="icon-btn" data-item-qty="1" aria-label="Aumentar uma unidade">${icon('plus')}</button></div></div><div class="item-unit-field"><label for="item-unit">Unidade</label><select id="item-unit" name="unit">${units(value.unit||'un')}</select></div><dl class="item-facts"><div><dt>Setor</dt><dd id="item-sector"></dd></div><div><dt>Preço por unidade</dt><dd id="item-price"></dd></div></dl></div><label>Observação (opcional) para quem fará as compras<input name="note" value="${esc(value.note)}" maxlength="300" placeholder="Marca preferida, substituição…"></label>${!item?'<label class="item-bought-now"><input type="checkbox" name="boughtNow">Já coloquei no carrinho</label>':''}<p id="form-error" class="form-error" role="alert"></p></div><div class="modal-actions item-form-actions">${item?'<button type="button" class="danger-text" id="remove-item">Remover item</button>':'<button type="button" class="secondary" data-cancel>Cancelar</button>'}<button class="primary" type="submit">${icon('plus')}${item?'Salvar alterações':'Adicionar à lista'}</button></div></form>`);
 fitItemDialog();
 const quantity=$('#item-quantity');
 for(const button of document.querySelectorAll('[data-item-qty]')){
  button.onclick=()=>{
   const current=quantity.valueAsNumber;
   const step=Number(button.dataset.itemQty);
   const next=(Number.isFinite(current)?current:1)+step;
   if(next>0&&next<=100000)quantity.value=Math.round(next*1000)/1000;
  };
 }

 let selectedProductId=p?.id,mergeId='';
 const form=$('#item-form');
 const productInput=$('#product-name');
 // The unit follows the product or the typed name until the person picks one.
 const unitField=$('#item-unit');
 let unitChosen=Boolean(item);
 const withChosenUnit=details=>{
  if(!unitChosen){unitField.value=details.unit;return details;}
  const unit=unitField.value;
  if(unit===details.unit)return details;
  // A price per kg does not apply to "un": drop the estimate instead of showing a wrong one.
  return {...details,unit,price:null,packUnit:details.packUnit===details.unit?unit:details.packUnit};
 };
 const updateProduct=()=>{
  const name=productInput.value,existing=selectedProductId?get(selectedProductId):null;
  const details=withChosenUnit(requestDetails(existing?.name||name,existing,item));
  $('#item-sector').textContent=details.sector;
  $('#item-price').textContent=priceLabel(details.price);
  const pending=records('item').filter(row=>row.id!==item?.id&&row.unit===details.unit);
  const sameProduct=row=>existing?row.productId===existing.id:!row.productId;
  const exact=pending.find(row=>sameProduct(row)&&normalize(row.name)===normalize(existing?.name||name));
  const similar=pending.filter(row=>sameProduct(row)&&row.quantity>(row.bought||0)&&equivalentRequestNames(row.name,name));
  const merge='#catalog-matches';
  const matches=$(merge);
  matches.replaceChildren();
  const createOption=(text,click)=>{
   const button=Object.assign(document.createElement('button'),{type:'button',className:'secondary',textContent:text});
   button.onclick=click;
   return button;
  };
  if(similar.length===1&&!exact&&mergeId!==similar[0].id){
   const [target]=similar;
   matches.append(createOption('Somar ao pedido: '+target.name,()=>{mergeId=target.id;updateProduct();}));
  }
  $('#duplicate-hint').textContent=mergeId?'A quantidade será somada ao pedido escolhido.':
   exact?'Já está na lista. Ao adicionar, as quantidades serão somadas.':
   existing&&existing.name!==name?'Já cadastrado como '+existing.name:'';
  if(existing)return;
  for(const candidate of catalogSuggestions(name,records('product'),records('alias')).slice(0,5)){
   matches.append(createOption(candidate.name,()=>{
    mergeId='';selectedProductId=candidate.id;productInput.value=candidate.name;updateProduct();
   }));
  }
 };
 productInput.oninput=()=>{selectedProductId=undefined;mergeId='';updateProduct();};
 unitField.onchange=()=>{unitChosen=true;mergeId='';updateProduct();};
 updateProduct();
 $('[data-cancel]')?.addEventListener('click',closeModal);
 $('#remove-item')?.addEventListener('click',()=>confirmRemoveItem(item.id));
 form.onsubmit=event=>{
  event.preventDefault();
  const f=Object.fromEntries(new FormData(form));
  const qty=number(f.quantity);
  const typed=f.name.trim();
  if(!typed||!(qty>0&&qty<=100000))return;
  const existing=selectedProductId?get(selectedProductId):null,name=existing?.name||typed;
  const details=withChosenUnit(requestDetails(name,existing,item));
  const sameProduct=row=>existing?row.productId===existing.id:!row.productId;
  const matches=records('item').filter(row=>row.id!==item?.id&&sameProduct(row));
  const dup=matches.find(row=>row.id===mergeId&&row.unit===details.unit&&equivalentRequestNames(row.name,typed))||
   matches.find(row=>normalize(row.name)===normalize(name)&&row.unit===details.unit);
  const otherUnit=matches.some(row=>normalize(row.name)===normalize(name)&&row.unit!==details.unit);
  if(!dup&&otherUnit){$('#form-error').textContent='Este produto já está na lista com outra unidade. Edite o item existente ou diferencie o nome.';return;}
  if(item&&qty<(item.bought||0)){$('#form-error').textContent='A quantidade pedida não pode ser menor que a já comprada.';return;}
  const alreadyBought=Boolean(f.boughtNow);
  batch(()=>{
   const productId=existing?.id;
   if(dup){
    const quantity=Math.round((dup.quantity+qty)*1000)/1000;
    const bought=(dup.bought||0)+(alreadyBought?qty:(item?.bought||0));
    const existingPaid=dup.paidPrice;
    const newPaid=alreadyBought?null:item?.paidPrice;
    const paidPrice=!dup.bought?newPaid:!(alreadyBought||item?.bought)?existingPaid:
     existingPaid==null||newPaid==null?null:((existingPaid*dup.bought+newPaid*(alreadyBought?qty:item.bought))/bought);
    put('item',{...dup,quantity,bought:Math.round(bought*1000)/1000,paidPrice,...(!item&&{lastRequest:freshRequest(requesterName())})});
    if(item)remove(item.id);
   }else{
    const row={...item,...details,name,quantity:qty,note:f.note.trim(),requester:item?.requester||requesterName(),productId,generic:!productId,bought:item?.bought||0,createdAt:item?.createdAt||Date.now(),...(!item&&{lastRequest:freshRequest(requesterName())})};
    put('item',alreadyBought?purchaseItem(row,qty,null):row);
   }
  });
  closeModal();
  toast(alreadyBought?'Produto adicionado a No carrinho.':dup?'Produto existente: quantidade aumentada.':'Item salvo.');
 };
}
function finishDialog(){const items=records('item').filter(i=>i.bought>0);if(!items.length)return toast('Marque os produtos que você comprou primeiro.');showModal('Finalizar compra',`<form id="finish-form"><p>${items.length} produtos no carrinho · <strong>${money(items.reduce((s,i)=>s+i.bought*(i.paidPrice??0),0))}</strong></p>${items.some(i=>i.paidPrice==null)?'<div class="info-strip">Há produtos sem preço. O total ficará incompleto; você pode corrigir no histórico depois.</div>':''}<label>Mercado<input name="market" maxlength="120" placeholder="Onde você comprou?" required></label><label>Data da compra<input name="date" type="date" value="${today()}" max="${today()}" required></label><p class="micro">Os produtos comprados vão para o histórico. O que faltar continua na lista.</p><div class="modal-actions"><button type="button" class="secondary" data-cancel>Voltar</button><button class="primary">Finalizar compra</button></div></form>`);$('[data-cancel]').onclick=closeModal;$('#finish-form').onsubmit=e=>{e.preventDefault();const f=new FormData(e.target);savePurchase(records('item'),f.get('market'),f.get('date'));closeModal();toast('Compra finalizada. Os pendentes continuam na lista.');};}
function savePurchase(items,market,date,extra={}){return batch(()=>{const {purchase,remaining}=finishPurchase(items,market,date);put('purchase',{...purchase,createdAt:Date.now(),...extra});for(const i of items){const next=remaining.find(r=>r.id===i.id);if(next)put('item',next);else remove(i.id);}for(const l of purchase.lines){const p=get(l.productId);if(p)put('product',{...p,lastPrice:l.price??p.lastPrice,size:l.size||p.size,packUnit:l.packUnit||p.packUnit});}stopShoppingTrip();});}
function productDialog(p){showModal(p?'Editar produto':'Novo produto',`<form id="product-form"><label>Nome<input name="name" required maxlength="120" value="${esc(p?.name)}"></label><label>Setor<select name="sector">${sectorOptions(p?.sector||'Sem setor')}</select></label><label>Unidade<select name="unit">${units(p?.unit||'un')}</select></label><div class="modal-actions">${p?'<button type="button" class="danger-text" id="delete-product">Excluir produto</button>':'<button type="button" class="secondary" data-cancel>Cancelar</button>'}<button class="primary">Salvar produto</button></div><p id="form-error" class="form-error"></p></form>`);$('[data-cancel]')?.addEventListener('click',closeModal);$('#delete-product')?.addEventListener('click',()=>{remove(p.id);closeModal();toast('Produto excluído do catálogo.');});$('#product-form').onsubmit=e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.target));f.name=f.name.trim();if(!f.name)return;const duplicate=records('product').find(r=>r.id!==p?.id&&normalize(r.name)===normalize(f.name));if(duplicate){$('#form-error').textContent='Já existe um produto com este nome.';return;}put('product',{...p,...f});for(const i of records('item').filter(i=>i.productId===p?.id))put('item',{...i,sector:f.sector});closeModal();toast('Produto salvo.');};}
function sectorDialog(index){const old=index===undefined?'':sectors()[index];showModal(old?'Renomear setor':'Criar setor',`<form id="sector-form"><label>Nome do setor<input name="name" value="${esc(old)}" maxlength="50" required></label><p id="form-error" class="form-error"></p><div class="modal-actions"><button class="primary">Salvar setor</button></div></form>`);$('#sector-form').onsubmit=e=>{e.preventDefault();const name=new FormData(e.target).get('name').trim();if(!name||sectors().some(s=>s!==old&&normalize(s)===normalize(name))){$('#form-error').textContent='Escolha um nome diferente dos setores existentes.';return;}if(old==='Sem setor'){$('#form-error').textContent='O nome do setor padrão precisa permanecer.';return;}const list=[...sectors()];if(old){list[index]=name;for(const kind of ['item','product'])for(const r of records(kind).filter(r=>r.sector===old))put(kind,{...r,sector:name});}else list.splice(list.length-1,0,name);setSectors(list);closeModal();};}
function confirmDialog(title,text,fn){showModal(title,`<p>${esc(text)}</p><div class="modal-actions"><button class="secondary" data-cancel>Cancelar</button><button class="primary" id="confirm">Confirmar</button></div>`);$('[data-cancel]').onclick=closeModal;$('#confirm').onclick=()=>{fn();closeModal();};}
// ControlAI (finanças) lists the household's purchases marked with controlAIEligible for review.
function controlAIOption(name,checked){
 return `<label class="controlai-option"><input type="checkbox" name="${name}" ${checked?'checked':''}><span><strong>Importar para o ControlAI</strong><small>A compra aparece em “Cupons do Groceries” no ControlAI para você revisar e lançar. Depois de lançada lá, desmarcar aqui não a remove do ControlAI.</small></span></label>`;
}
function bindControlAIToggle(p){
 const toggle=$('[name=purchaseControlAI]');
 toggle.onchange=()=>{
  const current=get(p.id);
  if(!current)return;
  put('purchase',{...current,controlAIEligible:toggle.checked});
  toast(toggle.checked?'Compra enviada para o ControlAI.':'Compra retirada do ControlAI.',()=>put('purchase',current));
 };
}
function purchaseDialog(p){showModal(p.market,`<div class="summary-row"><span class="muted">${dateLabel(p.date)} · ${p.lines.length} produtos</span><button class="secondary" id="edit-market">${icon('pencil')}Editar mercado</button></div>${controlAIOption('purchaseControlAI',p.controlAIEligible===true)}<div class="purchase-lines">${p.lines.map((l,idx)=>`<label class="history-line"><input type="checkbox" name="repeat" value="${idx}"><span><strong>${esc(l.name)}</strong><small>${l.quantity} ${esc(l.unit||'un')}</small><small>Original: ${priceLabel(originalPrice(l))} · Pago: ${priceLabel(l.price)} por ${esc(l.unit||'un')}${l.allocatedDiscount>0?' · desconto geral rateado':''}</small></span><strong>${priceLabel(l.total)}</strong><button class="icon-btn" data-price-edit="${idx}" aria-label="Editar produto ${esc(l.name)}">${icon('pencil')}</button></label>`).join('')}</div><div class="summary-total"><strong>Total</strong><strong>${money(p.total)}</strong></div><div class="modal-actions"><button class="danger-text" id="delete-purchase">Excluir compra</button><button class="secondary" id="select-all">Selecionar todos</button><button class="primary" id="repeat-purchase">${icon('plus')}Adicionar selecionados à lista</button></div>`,true);$('#edit-market').onclick=()=>editMarket(p);bindControlAIToggle(p);$('#delete-purchase').onclick=()=>deletePurchase(p);$('#select-all').onclick=()=>document.querySelectorAll('[name=repeat]').forEach(el=>el.checked=true);$('#repeat-purchase').onclick=()=>{const selected=[...document.querySelectorAll('[name=repeat]:checked')].map(e=>p.lines[+e.value]);if(!selected.length)return toast('Selecione os produtos que quer comprar novamente.');for(const l of selected){const existing=records('item').find(i=>normalize(i.name)===normalize(l.name)&&i.unit===l.unit);if(!existing)put('item',{...l,id:undefined,quantity:l.quantity,bought:0,createdAt:Date.now(),requester:requesterName(),lastRequest:freshRequest(requesterName())});}closeModal();page='list';app();toast('Produtos adicionados. Os que já estavam na lista foram mantidos.');};document.querySelectorAll('[data-price-edit]').forEach(el=>el.onclick=e=>{e.preventDefault();priceEdit(p,+el.dataset.priceEdit);});}
function deletePurchase(p){
 confirmDialog('Excluir esta compra?', 'A compra será removida do histórico e o cupom poderá ser importado novamente. Os nomes corrigidos serão mantidos.',()=>{
  const current=get(p.id);
  if(!current)return;
  batch(()=>{
   const source=originalMarket(current);
   if(normalize(source)!==normalize(current.market)&&!records('alias').some(alias=>alias.key===marketAliasKey(source))){
    rememberName(marketAliasKey(source),current.market);
   }
   for(const line of current.lines){
    const key=normalize(line.sourceName);
    if(key&&key!==normalize(line.name)&&!records('alias').some(alias=>alias.key===key))rememberName(key,line.name);
   }
   remove(p.id);
  });
  toast('Compra excluída. Você já pode importar o cupom novamente.');
 });
}
function editMarket(p){
 showModal('Editar mercado','<form id="market-edit"><label>Nome do mercado<input name="market" maxlength="120" required value="'+esc(p.market)+'"></label><div class="modal-actions"><button type="button" class="secondary" id="back-purchase">Voltar</button><button class="primary">Salvar nome</button></div></form>');
 $('#back-purchase').onclick=()=>purchaseDialog(get(p.id)||p);
 $('#market-edit').onsubmit=event=>{
  event.preventDefault();
  const form=event.currentTarget,market=form.elements.market.value.trim();
  if(!market){form.elements.market.setCustomValidity('Informe o nome do mercado.');form.elements.market.reportValidity();return;}
  const current=get(p.id);
  if(!current){closeModal();return toast('Compra não encontrada.');}
  const marketSource=originalMarket(current);
  const updated={...current,market,marketSource};
  batch(()=>{rememberName(marketAliasKey(marketSource),market);rememberName(marketAliasKey(current.market),market);put('purchase',updated);});
  purchaseDialog(updated);
  toast('Nome do mercado atualizado.');
 };
 $('#market-edit input').oninput=event=>event.target.setCustomValidity('');
}
function priceEdit(p,idx){const l=p.lines[idx];showModal('Editar produto da compra',`<form id="price-edit"><label>Nome do produto<input name="name" required maxlength="120" value="${esc(l.name)}"></label><label>Preço por ${esc(l.unit||'un')}<input name="price" type="number" min="0" max="1000000" step="any" value="${l.price??''}"></label><label>Preço original por ${esc(l.unit||'un')}<input name="originalPrice" type="number" min="0" max="1000000" step="any" value="${originalPrice(l)??''}"></label><label>Marca / apresentação<input name="presentation" maxlength="120" value="${esc(l.presentation)}"></label><div class="form-row"><label>Tamanho da embalagem<input name="size" type="number" min="0.001" step="0.001" value="${l.size||1}" required></label><label>Unidade<select name="packUnit">${units(l.packUnit||l.unit||'un')}</select></label></div><div class="modal-actions"><button class="primary">Salvar correção</button></div></form>`);$('#price-edit').onsubmit=e=>{
 e.preventDefault();
 const form=e.currentTarget;
 const f=Object.fromEntries(new FormData(form)),name=f.name.trim();
 if(!name){form.elements.name.setCustomValidity('Informe o nome do produto.');form.elements.name.reportValidity();return;}
 const current=get(p.id);
 if(!current||!current.lines[idx]){closeModal();return toast('Produto não encontrado.');}
 const price=f.price===''?null:number(f.price),original=f.originalPrice===''?price:number(f.originalPrice);
 const lines=current.lines.map((v,i)=>i===idx?{...v,name,presentation:f.presentation,packUnit:f.packUnit,price,originalPrice:original,
  discount:original===originalPrice(v)&&price===v.price?v.discount:original==null||price==null?0:Math.round((original-price)*v.quantity*100)/100,
  allocatedDiscount:original===originalPrice(v)&&price===v.price?v.allocatedDiscount:0,
  size:number(f.size),total:price===v.price?v.total:price==null?null:Math.round(price*v.quantity*100)/100}:v);
 const oldLine=current.lines[idx];
 const updated={...current,lines,total:Math.round(lines.reduce((s,l)=>s+(l.total??0),0)*100)/100};
 batch(()=>{
  if(name!==oldLine.name){
   rememberName(normalize(oldLine.sourceName||oldLine.name),name);
   rememberName(normalize(oldLine.name),name);
   if(barcodeAliasKey(oldLine.barcode))rememberName(barcodeAliasKey(oldLine.barcode),name);
   const catalog=get(oldLine.productId);
   const duplicate=records('product').some(product=>product.id!==catalog?.id&&normalize(product.name)===normalize(name));
   if(catalog&&!duplicate&&normalize(catalog.name)===normalize(oldLine.name))put('product',{...catalog,name});
  }
  put('purchase',updated);
 });
 purchaseDialog(updated);
 toast('Produto atualizado.');
 };$('#price-edit [name=name]').oninput=event=>event.target.setCustomValidity('');}

function accountDialog(mode='login',message='',email=''){
 if(session.user&&!['reset','register'].includes(mode)){
  showModal('Minha conta',`<p>${esc(session.user.email)}</p><p id="account-error" role="alert"></p><div class="modal-actions"><button class="secondary" id="sign-out">Sair</button><button class="primary" id="change-password">Alterar senha</button></div>`);
  $('#change-password').onclick=()=>passwordDialog(false);
  $('#sign-out').onclick=async()=>{
   try{await logout();closeModal();}catch(error){const status=$('#account-error');if(status)status.textContent=error.message;}
  };
  return;
 }
 const reset=mode==='reset',register=mode==='register';
 const title=reset?'Esqueci minha senha':register?'Criar conta':'Entrar';
 const password=reset?'':`<label>Senha<input type="password" name="password" autocomplete="${register?'new-password':'current-password'}" ${register?'minlength="8"':''} required></label>`;
 showModal(title,`<form id="account-form">${register?'<label>Seu nome<input name="name" autocomplete="name" maxlength="60" required></label>':''}<label>E-mail<input type="email" name="email" value="${esc(email)}" required autocomplete="email"></label>${password}<p id="account-error" role="status">${esc(message)}</p><button class="primary" type="submit">${reset?'Enviar link de recuperação':title}</button></form><div class="modal-actions">${!reset&&!register?'<button class="text-btn" id="forgot-password">Esqueci minha senha</button><button class="secondary" id="register-account">Criar conta</button>':'<button class="text-btn" id="back-to-login">Voltar para entrar</button>'}</div>`);
 const form=$('#account-form'),status=$('#account-error'),submit=form.querySelector('button');
 const emailValue=()=>form.elements.email.value.trim();
 $('#forgot-password')?.addEventListener('click',()=>accountDialog('reset','',emailValue()));
 $('#register-account')?.addEventListener('click',()=>accountDialog('register','',emailValue()));
 $('#back-to-login')?.addEventListener('click',()=>accountDialog('login','',emailValue()));
 form.onsubmit=async event=>{
  event.preventDefault();
  submit.disabled=true;
  try{
   const email=emailValue();
   const url=appURL();
   if(reset){
    url.searchParams.set('recuperar','1');
    const {error}=await supabase.auth.resetPasswordForEmail(email,{redirectTo:url.href});
    if(error)throw error;
    status.textContent='Se houver uma conta para este e-mail, enviaremos um link para redefinir a senha.';
   }else if(register){
    const name=form.elements.name.value.trim();
    if(!name){status.textContent='Informe seu nome para criar a conta.';form.elements.name.focus();return;}
    const {data,error}=await supabase.auth.signUp({email,password:form.elements.password.value,options:{emailRedirectTo:url.href,data:{groceries_display_name:name}}});
    if(error)throw error;
    if(data.session){if(form.isConnected)closeModal();}
    else status.textContent='Confira seu e-mail para confirmar a conta. Se já tiver cadastro, entre ou recupere a senha.';
   }else{
    const {error}=await supabase.auth.signInWithPassword({email,password:form.elements.password.value});
    if(error)throw error;
    if(form.isConnected)closeModal();
   }
  }catch(error){status.textContent=authMessage(error);}
  finally{submit.disabled=false;}
 };
}
function cleanRecoveryURL(){
 const url=new URL(location.href);
 url.searchParams.delete('recuperar');
 url.hash='';
 history.replaceState(history.state,'',url.href);
}
function passwordDialog(recovery){
 showModal(recovery?'Redefinir senha':'Alterar senha',`<form id="password-form">${recovery?'':'<label>Senha atual<input type="password" name="current" required autocomplete="current-password"></label>'}<label>Nova senha<input type="password" name="password" minlength="8" required autocomplete="new-password"></label><label>Confirme a nova senha<input type="password" name="confirm" minlength="8" required autocomplete="new-password"></label><p id="password-status" role="alert"></p><button class="primary">Salvar nova senha</button></form>`);
 const form=$('#password-form'),status=$('#password-status'),submit=form.querySelector('button');
 form.onsubmit=async event=>{
  event.preventDefault();
  const password=form.elements.password.value;
  if(password!==form.elements.confirm.value){status.textContent='As duas senhas precisam ser iguais.';return;}
  submit.disabled=true;
  try{
   await changePassword(recovery?null:form.elements.current.value,password);
   if(recovery)cleanRecoveryURL();
   if(form.isConnected)closeModal();
   toast('Senha atualizada.');
   if(pendingInvitation())void houseDialog();
  }catch(error){status.textContent=authMessage(error);}
  finally{submit.disabled=false;}
 };
}
function renderHouseInvite(result){
 const status=$('#invite-code');
 if(!status)return;
 status.replaceChildren();
 if(!result.code){status.textContent='Convite revogado.';return;}
 const url=invitationURL(result.code);
 const label=document.createElement('label');
 label.textContent='Link de convite · válido por 7 dias';
 const input=Object.assign(document.createElement('input'),{type:'text',value:url,readOnly:true});
 input.onclick=()=>input.select();
 label.append(input);
 const copy=Object.assign(document.createElement('button'),{className:'secondary',textContent:'Copiar link'});
 copy.onclick=async()=>{
  try{await navigator.clipboard.writeText(url);toast('Link copiado.');}
  catch{input.select();toast('Selecione e copie o link.');}
 };
 status.append(label,copy);
}
async function houseDialog(){
 const invitation=pendingInvitation();
 if(!session.user)return accountDialog('login',invitation?'Entre ou crie uma conta para aceitar o convite.':'');
 const active=state.household;
 const choices='<div class="house-choices"><button type="button" class="secondary" data-house-mode="create">Criar casa <small>Ter sua própria lista compartilhada</small></button><button type="button" class="secondary" data-house-mode="join">Entrar por convite <small>Participar de uma casa existente</small></button></div><div id="house-flow"></div>';
 const details='<div id="house-details"></div>';
 showModal('Casas',(invitation?choices+details:details+choices)+'<p id="house-error" role="status"></p>');
 const pane=$('#house-details'),flow=$('#house-flow');
 const showError=error=>{
  const status=$('#house-error');
  if(status)status.textContent=error.message;
 };
 const selectMode=(mode,focus=true)=>{
  const joining=mode==='join';
  for(const option of document.querySelectorAll('[data-house-mode]'))option.setAttribute('aria-pressed',String(option.dataset.houseMode===mode));
  showError(Error(''));
  flow.innerHTML=joining?
   '<form id="join-house"><label>Código de convite<input name="value" autocomplete="off" required></label><button class="primary">Entrar na casa</button></form>':
   '<form id="create-house"><label>Nome da nova casa<input name="value" maxlength="100" required></label><button class="primary">Criar casa</button></form>';
  const form=flow.querySelector('form'),field=form.elements.value,submit=form.querySelector('button');
  if(joining&&invitation)field.value=invitation;
  if(focus)field.focus();
  form.onsubmit=async event=>{
   event.preventDefault();
   const value=field.value.trim();
   if(!value)return showError(Error(joining?'Informe o código do convite.':'Informe o nome da nova casa.'));
   if(state.queue.length)return showError(Error('Sincronize a lista antes de trocar de casa.'));
   submit.disabled=true;
   try{
    if(joining){await joinHouse(value);clearInvitation();}
    else await createHouse(value);
    if(pane.isConnected)void houseDialog();
   }catch(error){showError(error);}
   finally{submit.disabled=false;}
  };
 };
 for(const option of document.querySelectorAll('[data-house-mode]')){
  option.onclick=()=>selectMode(option.dataset.houseMode);
 }
 if(invitation)selectMode('join',false);
 try {
  const houses=await listHouses();
  const details=active?await manageHouse('list'):null;
  if(!pane.isConnected)return;
  pane.innerHTML='<div class="house-list"></div><p id="invite-code" role="status"></p>';
  for(const house of houses){
   const button=document.createElement('button');
   button.className='secondary';
   button.textContent=house.name+(house.id===active?.id?' · atual':'');
   button.disabled=house.id===active?.id;
   button.onclick=async()=>{try{await connectHousehold(house.id);void houseDialog();}catch(error){showError(error);}};
   pane.querySelector('.house-list').append(button);
  }
  if(!details)return;
  for(const member of details.members){
   const row=document.createElement('div');
   row.className='summary-row';
   row.textContent=member.name+(member.owner?' · responsável':'');
   if(details.owner&&!member.owner){
    const removeButton=document.createElement('button');
    removeButton.className='danger-text';
    removeButton.textContent='Remover';
    removeButton.onclick=async()=>{if(!window.confirm('Remover este participante?'))return;try{await manageHouse('remove',member.id);void houseDialog();}catch(error){showError(error);}};
    row.append(removeButton);
   }
   pane.append(row);
  }
  if(details.owner)for(const [action,label] of [['invite','Gerar convite por 7 dias'],['revoke','Revogar convite']]){
   const inviteButton=document.createElement('button');
   inviteButton.className='secondary';
   inviteButton.textContent=label;
   inviteButton.onclick=async()=>{try{const result=await manageHouse(action);renderHouseInvite(result);}catch(error){showError(error);}};
   pane.append(inviteButton);
  }
 } catch(error){showError(error);}
}
function install() {
 if (installPrompt) {
  void installPrompt.prompt();
  installPrompt = null;
 } else {
  showModal('Instalar Groceries', '<p>No iPhone, abra no Safari e escolha Compartilhar → Adicionar à Tela de Início. No Android, procure a opção Instalar app no menu do navegador.</p>');
 }
}
function exportBackup() {
 const blob = new Blob([JSON.stringify({schema:1,records:Object.values(state.records).filter(row=>!row.deleted).map(({id,kind,data})=>({id,kind,data}))},null,2)],{type:'application/json'});
 const url = URL.createObjectURL(blob);
 const link = Object.assign(document.createElement('a'),{href:url,download:'groceries-backup.json'});
 link.click();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
}
async function restoreBackup(event) {
 const file = event.target.files[0];
 if (!file) return;
 try {
  if (file.size>10_000_000) throw Error('O backup excede 10 MB.');
  const backup = JSON.parse(await file.text());
  const text = value => typeof value==='string' && value.length>0;
  const amount = value => Number.isFinite(value) && value>=0;
  const item = value => value && text(value.name) && amount(value.quantity) && value.quantity>0;
  const valid = ({id,kind,data}) => typeof id==='string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) && ({
   item: () => item(data) && amount(data.bought) && data.bought<=data.quantity,
   product: () => text(data?.name),
   purchase: () => text(data?.market) && /^\d{4}-\d{2}-\d{2}$/.test(data?.date) && amount(data.total) && Array.isArray(data.lines) && data.lines.every(item),
   alias: () => text(data?.key) && text(data?.name),
   settings: () => data?.key==='sectors' && Array.isArray(data.values) && data.values.every(text)
  })[kind]?.();
  if (backup.schema!==1 || !Array.isArray(backup.records) || !backup.records.every(valid)) throw Error('Backup inválido.');
  confirmDialog('Restaurar backup?', 'Os registros serão adicionados à lista atual.', ()=>{
   for (const {id,kind,data} of backup.records) {
    if (state.records[id]) continue;
    if (['product','item'].includes(kind) && records(kind).some(row=>normalize(row.name)===normalize(data.name))) continue;
    if (kind==='purchase' && data.fingerprint && records(kind).some(row=>row.fingerprint===data.fingerprint)) continue;
    if (kind==='settings' && records(kind).some(row=>row.key===data.key)) continue;
    put(kind,{...data,id});
   }
   toast('Backup restaurado.');
  });
 } catch (error) { toast(error.message); }
}
function conflictDialog() {
 showModal('Revisar alterações pendentes', state.conflicts.map((entry,index)=>'<div class="summary-row"><span>'+esc(entry.message)+' · '+entry.edits.length+' registro(s)</span><button class="secondary" data-discard="'+index+'">Descartar alteração</button><button class="primary" data-retry="'+index+'">Reaplicar lote</button></div>').join(''));
 for(const button of document.querySelectorAll('[data-discard],[data-retry]')){
  button.onclick=()=>{resolveConflict(Number(button.dataset.discard??button.dataset.retry),button.hasAttribute('data-retry'));closeModal();};
 }
}
async function reviewImportedReceipt(receipt,standalone){
 $('#receipt-status').textContent='Identificando os produtos…';
 const lines=await suggestReceiptNames(receipt.lines,records('product'),records('alias'),records('purchase').reverse());
 receiptDialog({...receipt,lines},standalone);
}
function receiptDialog(draft={lines:[],market:'',date:today()},standalone=false) {
 const aliases=records('alias'),history=records('purchase').reverse(),requests=standalone?[]:records('item');
 const marketSource=draft.market?.trim()||'';
 const displayMarket=marketName(marketSource,aliases,history);
 showModal(standalone?'Revisar cupom avulso':'Revisar cupom', `<div class="form-row"><label>Foto para OCR<input type="file" id="ocr" accept="image/*" capture="environment"></label><label>Imagem com QR Code<input type="file" id="qr" accept="image/*"></label><label>XML fiscal ou página HTML salva<input type="file" id="xml" multiple accept=".xml,.html,.htm,application/xml,text/xml,text/html"></label></div><p><a class="text-btn receipt-sefaz-link" href="https://nfeweb.sefaz.go.gov.br/nfeweb/sites/nfe/consulta-completa" target="_blank" rel="noopener noreferrer">Abrir consulta completa da SEFAZ para buscar pela chave do cupom</a></p><p id="receipt-status" role="status"></p><form id="receipt-form"><div class="form-row"><label>Mercado<input name="market" value="${esc(displayMarket)}" required></label><label>Data<input name="date" type="date" value="${esc(draft.date||today())}" required></label></div><label>Total do cupom (R$)<input name="expected" type="number" min="0" step=".01" value="${esc(draft.expected)}"></label><label>Desconto geral do cupom (R$)<input name="receiptDiscount" type="number" min="0" step=".01" value="${esc(draft.discount??0)}"></label><datalist id="receipt-products">${records('product').map(p=>`<option value="${esc(p.name)}"></option>`).join('')}</datalist><div id="receipt-review" class="receipt-review" hidden><span></span><button class="secondary" type="button">Ir ao primeiro sem vínculo</button></div><div id="receipt-lines"></div><button class="secondary" id="add-line" type="button">Adicionar linha</button><output id="receipt-total"></output>${controlAIOption('controlAI',!standalone)}<button class="primary">Salvar compra revisada</button></form>`,true);
 const form = $('#receipt-form');
 let nextOrder=draft.lines.length;
 const review=$('#receipt-review');
 review.querySelector('button').onclick=()=>form.querySelector('[data-review-needed] select[data-field=request]')?.focus();
 const linkOptions=requests.map(req=>'<option value="'+esc(req.id)+'">'+esc(req.name)+' · '+req.quantity+' '+esc(req.unit||'un')+'</option>').join('');
 function lines() {
  return [...form.querySelectorAll('fieldset')].map(row=>{
   const value = key=>row.querySelector(`[data-field="${key}"]`).value;
   const quantity=number(value('quantity')), price=number(value('price')), discount=number(value('discount'));
   return {name:value('name').trim(),quantity,unit:value('unit'),price,discount,size:number(value('size'))||undefined,packUnit:value('packUnit'),total:Math.round((quantity*price-discount)*100)/100,sourceName:row.dataset.source,barcode:row.dataset.barcode||undefined,requestId:value('request'),receiptOrder:Number(row.dataset.order),originalPrice:price===Number(row.dataset.importPrice)&&row.dataset.originalPrice!==undefined?Number(row.dataset.originalPrice):price};
  });
 }
 function totals(){
  const entries=lines(),suggestions=suggestRequestLinks(entries,requests,aliases);
  const allocated=new Map();
  let remainingReview=0;
  if(requests.length)[...form.querySelectorAll('fieldset')].forEach((row,index)=>{
   const select=row.querySelector('[data-field=request]');
   if(!row.dataset.manualLink)select.value=suggestions[index]||'';
   const request=requests.find(item=>item.id===select.value);
   row.toggleAttribute('data-review-needed',!request);
   if(!request)remainingReview++;
   const quantity=request?requestedQuantity(entries[index],request):null;
   const prior=allocated.get(request?.id)||0;
   const applied=request&&quantity!==null?Math.max(0,Math.min(quantity,request.quantity-prior)):0;
   if(request)allocated.set(request.id,prior+applied);
   row.querySelector('.receipt-link-status').textContent=request?
    quantity===null?'Unidades incompatíveis.':applied<=0?'Pedido já atendido pelas linhas anteriores.':
    (row.dataset.manualLink?'':'Vínculo sugerido · ')+'Baixa de '+applied.toLocaleString('pt-BR')+' '+(request.unit||'un'):
    '';
  });
  review.hidden=remainingReview===0;
  review.querySelector('span').textContent=remainingReview+' sem vínculo. Confira se são compras fora da lista.';
  const total=entries.reduce((sum,line)=>sum+line.total,0)-number(form.elements.receiptDiscount.value), expected=form.elements.expected.value;
  $('#receipt-total').textContent=`Soma das linhas: ${money(total)}${expected!=='' && Math.abs(number(expected)-total)>=.01 ? ' · Divergência de '+money(Math.abs(number(expected)-total)) : ''}`;
 }
 function add(line={},order=nextOrder++) {
  const row=document.createElement('fieldset');
  row.dataset.source=line.sourceName||line.name||'';
  if(line.barcode)row.dataset.barcode=line.barcode;
  row.dataset.order=order;
  if(line.originalPrice!=null){row.dataset.originalPrice=line.originalPrice;row.dataset.importPrice=line.price;}
  row.innerHTML=`<label>Produto<input data-field="name" list="receipt-products" value="${esc(line.name)}" required maxlength="120">${line.sourceName?`<small class="receipt-source">No cupom: ${esc(line.sourceName)}</small>`:''}</label><div class="form-row"><label>Quantidade<input data-field="quantity" type="number" min=".001" step=".001" value="${line.quantity??1}" required></label><label>Unidade<select data-field="unit">${units(line.unit)}</select></label><label>Preço unitário<input data-field="price" type="number" min="0" step="any" value="${line.price??''}" required></label><label>Desconto<input data-field="discount" type="number" min="0" step=".01" value="${line.discount??0}" required></label></div><div class="form-row receipt-package"><label>Tamanho da embalagem<input data-field="size" type="number" min=".001" step="any" placeholder="Ex.: 100" value="${esc(line.size)}"></label><label>Unidade da embalagem<select data-field="packUnit">${units(line.packUnit||'un')}</select></label></div>${requests.length?`<label class="receipt-request">Vincular a pedido da lista<select data-field="request"><option value="">Sem vínculo</option>${linkOptions}</select><small class="receipt-link-status"></small></label>`:'<input type="hidden" data-field="request">'}<button class="danger-text" type="button">Remover linha</button>`;
  enhanceMoneyFields(row);
  row.querySelector('[data-field=request]').oninput=()=>{row.dataset.manualLink='true';};
  row.querySelector('button').onclick=()=>{row.remove();totals();};
  $('#receipt-lines').append(row);
  totals();
 }
 const initialLinks=suggestRequestLinks(draft.lines,requests,aliases);
 draft.lines.map((line,index)=>({line,index,linked:Boolean(initialLinks[index])}))
  .sort((a,b)=>Number(a.linked)-Number(b.linked)).forEach(({line,index})=>add(line,index));
 form.oninput=totals;
 $('#add-line').onclick=()=>add();
 totals();
 for(const [id,read] of [['ocr',file=>readImage(file,n=>{$('#receipt-status').textContent=`Lendo imagem: ${n}%`;})],['xml',readReceiptFiles],['qr',readQR]]) {
  $('#'+id).onchange=async event=>{
   const file=event.target.files[0];
   if(!file)return;
   modalBusy=true;
   try {
    $('#receipt-status').textContent='Lendo arquivo…';
    const result=await read(id==='xml'?event.target.files:file);
    if(typeof result==='string'){
     try { await reviewImportedReceipt(await importFiscalURL(result),standalone); return; } catch {}
     const link=Object.assign(document.createElement('a'),{href:result,target:'_blank',rel:'noopener noreferrer',textContent:'Abrir portal fiscal'});
     $('#receipt-status').replaceChildren('QR reconhecido. O portal bloqueou a consulta direta ou usa formato incompatível. Abra a nota e importe o XML ou o HTML salvo. Você também pode usar a foto. ',link);
    }else await reviewImportedReceipt(result,standalone);
   } catch(error){$('#receipt-status').textContent=error.message;}
   finally{modalBusy=false;}
  };
 }
 form.onsubmit=event=>{
  event.preventDefault();
  const entries=lines().sort((a,b)=>a.receiptOrder-b.receiptOrder),market=form.elements.market.value.trim(),date=form.elements.date.value;
  const status=$('#receipt-status');
  if(!market||!entries.length||entries.some(line=>!line.name||line.total<0)){status.textContent='Confira o mercado, os produtos e os descontos.';return;}
  const fingerprint=receiptFingerprint(entries.map(line=>({...line,name:line.sourceName||line.name,price:line.total})),marketSource||market,date)+(number(form.elements.receiptDiscount.value)?'|desconto:'+form.elements.receiptDiscount.value:'');
  if(records('purchase').some(row=>row.fingerprint===fingerprint || (draft.key&&row.receiptKey===draft.key))){status.textContent='Este cupom já aparece no histórico.';return;}
  const pending=standalone?[]:records('item');
  for(const line of entries){
   if(!line.requestId)continue;
   const item=pending.find(row=>row.id===line.requestId);
   if(!item||requestedQuantity(line,item)===null){status.textContent='Confira o vínculo e as unidades de '+line.name+'.';return;}
  }
  const receiptDiscount=number(form.elements.receiptDiscount.value);
  const subtotal=entries.reduce((sum,line)=>sum+line.total,0);
  if(receiptDiscount<0||receiptDiscount>subtotal){status.textContent='O desconto geral não pode exceder a soma dos itens.';return;}
  const expected=form.elements.expected.value;
  if(expected!==''&&Math.abs(number(expected)-(subtotal-receiptDiscount))>=.01&&!window.confirm('A soma diverge do total do cupom. Salvar assim mesmo?'))return;
  batch(()=>{
  if(marketSource&&market!==displayMarket)rememberName(marketAliasKey(marketSource),market);
  let allocated=0,grossThroughLine=0;
  const discountCents=Math.round(receiptDiscount*100),subtotalCents=Math.round(subtotal*100);
  for(const line of entries){
   grossThroughLine+=Math.round(line.total*100);
   const next=subtotalCents?Math.round(discountCents*grossThroughLine/subtotalCents):0;
   const discount=(next-allocated)/100;
   line.allocatedDiscount=discount;
   line.discount=Math.round((line.discount+discount)*100)/100;
   line.total=Math.round((line.total-discount)*100)/100;
   allocated=next;
  }
  for(const line of entries){
   const product=records('product').find(row=>normalize(row.name)===normalize(line.name))||records('product').find(row=>normalize(row.name)===normalize(line.sourceName));
   const item=pending.find(row=>row.id===line.requestId);
   delete line.requestId;
   delete line.receiptOrder;
   const sector=product?.sector||item?.sector||suggestSector(line.name,sectors());
   if(isAdHocRequest(item)){line.adHoc=true;}
   else line.productId=put('product',{...product,name:line.name,unit:line.unit,sector,...(line.size?{size:line.size,packUnit:line.packUnit}:{}),lastPrice:line.total/line.quantity});
   line.sector=sector;
   line.price=line.total/line.quantity;
   if(item){
    item.receiptQuantity=(item.receiptQuantity||0)+requestedQuantity(line,item);
    if(normalize(item.name)!==normalize(line.name))rememberName(requestSearchKey(item.name,line.name),line.name);
   }
   if(line.sourceName&&line.name!==line.sourceName)rememberName(normalize(line.sourceName),line.name);
   // The barcode identifies the product in any market, however each one abbreviates it.
   if(barcodeAliasKey(line.barcode)&&line.name!==line.sourceName)rememberName(barcodeAliasKey(line.barcode),line.name);
  }
  put('purchase',{market,marketSource:marketSource||market,date,createdAt:Date.now(),lines:entries,total:Math.round(entries.reduce((sum,line)=>sum+line.total,0)*100)/100,fingerprint,receiptKey:draft.key,controlAIEligible:form.elements.controlAI.checked});
  for(const item of pending.filter(row=>row.receiptQuantity)){
   const {receiptQuantity,...data}=item;
   const balance=Math.round((data.quantity-receiptQuantity)*1000)/1000;
   if(balance>0)put('item',{...data,quantity:balance,bought:Math.max(0,Math.round((data.bought-receiptQuantity)*1000)/1000)});
   else remove(data.id);
  }
  });
  closeModal();
  toast('Cupom salvo no histórico.');
 };
}
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();installPrompt=event;});
window.addEventListener('keydown',event=>{if(event.key==='Escape'&&!modalBusy)closeModal();});
onChange(()=>{app();showShoppingNotifications(toast);});
app();
const incomingInvite=pendingInvitation();
const recoveryReturn=new URLSearchParams(location.search).has('recuperar');
let recoveryOpened=false;
void initialize((event,next)=>{
 if(event==='PASSWORD_RECOVERY'&&next){recoveryOpened=true;passwordDialog(true);}
 if(event==='SIGNED_IN'&&next&&pendingInvitation()&&!recoveryReturn&&!recoveryOpened)void houseDialog();
}).then(()=>{
 if(incomingInvite&&!recoveryOpened&&!recoveryReturn)void houseDialog();
 if(recoveryReturn&&!recoveryOpened&&location.hash.includes('error=')){
  cleanRecoveryURL();
  accountDialog('reset','O link expirou ou já foi usado. Solicite outro.');
 }
}).catch(error=>toast(error.message));

if(import.meta.env.PROD&&'serviceWorker' in navigator){
 window.addEventListener('load',()=>{void navigator.serviceWorker.register(import.meta.env.BASE_URL+'sw.js').catch(error=>console.error('Falha ao ativar modo offline',error));});
}
