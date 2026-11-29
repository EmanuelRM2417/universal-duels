/* Parse GIF blocks and double the delay in each Graphic Control Extension.
   Pixel data, palettes, transparency, and disposal remain byte-identical. */
export function slowGif(bytes, factor=2){
 const src=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes),a=new Uint8Array(src);
 const sig=String.fromCharCode(...a.slice(0,6));if(!['GIF89a','GIF87a'].includes(sig)||a.length<14)throw Error('GIF inválido.');
 let p=13,frames=0;if(a[10]&0x80)p+=3*(1<<((a[10]&7)+1));
 const skipBlocks=()=>{while(p<a.length){const n=a[p++];if(!n)return;p+=n;if(p>a.length)throw Error('GIF truncado.');}throw Error('GIF truncado.');};
 while(p<a.length){const marker=a[p++];if(marker===0x3b)break;
  if(marker===0x21){const label=a[p++];if(label===0xf9){const n=a[p++];if(n!==4||p+4>=a.length)throw Error('Extensión GIF inválida.');const delay=a[p+1]|(a[p+2]<<8),slower=Math.min(65535,Math.max(2,Math.round(Math.max(2,delay)*factor)));a[p+1]=slower&255;a[p+2]=slower>>8;p+=4;if(a[p++]!==0)throw Error('Extensión GIF inválida.');}
   else skipBlocks();
  }else if(marker===0x2c){if(p+9>=a.length)throw Error('Imagen GIF truncada.');const flags=a[p+8];p+=9;if(flags&0x80)p+=3*(1<<((flags&7)+1));p++;skipBlocks();frames++;
  }else throw Error('Bloque GIF no reconocido.');
 }
 if(!frames)throw Error('El GIF no contiene fotogramas.');return {bytes:a,frames};
}
