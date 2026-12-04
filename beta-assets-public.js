const IDS=['casual','practice','private','quick','normal','singles','doubles','portal','mass'];
const KEY='public-v1:beta-assets';
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const safe=(id,x)=>IDS.includes(id)&&x&&typeof x.key==='string'&&new RegExp('^beta-assets/'+id+'-[0-9a-f-]{36}\\.(png|gif)$').test(x.key)&&['image/png','image/gif'].includes(x.mime)&&x.key.endsWith(x.mime==='image/gif'?'.gif':'.png')&&(id!=='portal'||x.mime==='image/gif');
export async function betaAssetsPublic(request,env,url){
 if(request.method!=='GET')return json({error:'Método no permitido.'},405);
 if(!env.PUBLIC_CONTENT||!env.PUBLIC_SPRITES)return json({error:'Recursos no conectados.'},503);
 const m=await env.PUBLIC_CONTENT.get(KEY,'json')||{revision:null,assets:{}};
 if(url.pathname==='/api/beta-assets'){
  const assets={};for(const [id,x] of Object.entries(m.assets||{}))if(safe(id,x))assets[id]='/api/beta-assets/'+id+'?v='+encodeURIComponent(m.revision||'0');
  return json({ok:true,assets});
 }
 const id=url.pathname.slice('/api/beta-assets/'.length),entry=m.assets?.[id];if(!safe(id,entry))return json({error:'Recurso no publicado.'},404);
 const object=await env.PUBLIC_SPRITES.get(entry.key);return object?new Response(object.body,{headers:{'Content-Type':entry.mime,'Cache-Control':'public, max-age=300','X-Content-Type-Options':'nosniff'}}):json({error:'Recurso no encontrado.'},404);
}
