import {afterEach,describe,expect,it,vi} from 'vitest';
import sharp from 'sharp';
import {mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {normalizeImage,foundryImagePath,tokenCrop,browseLibrary} from '../src/services/arena/mediaService.js';
import {publicUploadPathAllowed} from '../src/lib/arenaMediaPolicy.js';

afterEach(()=>vi.unstubAllEnvs());
describe('Arena raster images and authorized sources',()=> {
  it('decodes raster input, strips metadata and normalizes orientation/size into WebP',async()=> {
    const source=await sharp({create:{width:2400,height:1200,channels:3,background:'#a35020'}}).jpeg().withMetadata({orientation:6}).toBuffer();
    const normalized=await normalizeImage(source),meta=await sharp(normalized.data).metadata();
    expect(meta.format).toBe('webp');expect(meta.width).toBe(1024);expect(meta.height).toBe(2048);
    expect(meta.exif).toBeUndefined();expect(meta.orientation).toBeUndefined();
  });
  it('rejects executable/vector, malformed and oversized images before storage',async()=> {
    await expect(normalizeImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><script>alert(1)</script></svg>'))).rejects.toThrow('PNG, JPEG');
    await expect(normalizeImage(Buffer.from('not an image'))).rejects.toThrow('Imagem inválida');
    vi.stubEnv('ARENA_MEDIA_MAX_BYTES','65536');await expect(normalizeImage(Buffer.alloc(65537))).rejects.toMatchObject({statusCode:413});
    const tooManyPixels=await sharp({create:{width:6000,height:5000,channels:3,background:'black'}}).png().toBuffer();
    await expect(normalizeImage(tooManyPixels)).rejects.toThrow();
  });
  it('limits Foundry imports to configured origins and raster paths under approved roots',()=> {
    vi.stubEnv('FOUNDRY_PUBLIC_URL','https://foundry.example.invalid');vi.stubEnv('FOUNDRY_URL','http://127.0.0.1:30001');vi.stubEnv('FOUNDRY_ASSET_ORIGIN','');
    expect(foundryImagePath('worlds/campaign/My Token.png')).toBe('worlds/campaign/My%20Token.png');
    expect(foundryImagePath('https://foundry.example.invalid/worlds/campaign/token.webp')).toBe('worlds/campaign/token.webp');
    expect(foundryImagePath('/modules/tokens/orc.jpg')).toBe('modules/tokens/orc.jpg');
    expect(foundryImagePath('tokenizer/pc-images/Human Token.webp?1793300000000')).toBe('tokenizer/pc-images/Human%20Token.webp?1793300000000');
    expect(foundryImagePath('https://foundry.example.invalid/tokenizer/pc-images/token.webp?1793300000000')).toBe('tokenizer/pc-images/token.webp?1793300000000');
    for(const value of ['tokenizer/../Config/a.webp?123','tokenizer/a.webp?secret=123','tokenizer/a.webp?123#fragment','tokenizer/a.webp?123&url=https://evil.invalid','tokenizer/a.webp?123456789012345678901','https://evil.invalid/tokenizer/a.webp?123'])expect(foundryImagePath(value)).toBeNull();
    for(const source of ['https://evil.invalid/worlds/token.png','//evil.invalid/token.png','data:image/png;base64,x','file:///private.png','/worlds/../Config/options.png','worlds/%2e%2e/private.png','worlds/%252e%252e/private.png','worlds/a%2fb/..%2ftoken.png','worlds\\token.png','Config/options.png','worlds/a.svg','worlds/a.png?secret=yes','https://foundry.example.invalid/worlds/a.png#x','https://user:pass@foundry.example.invalid/worlds/a.png'])expect(foundryImagePath(source),source).toBeNull();
  });
  it('blocks public uploads access to private snapshots, including nested encoding',()=> {
    for(const value of ['/.arena-private/a.webp','/%2earena-private/a.webp','/%252earena-private/a.webp','/x/../.ARENA-PRIVATE/a.webp','/x\\.arena-private\\a.webp','/%invalid'])expect(publicUploadPathAllowed(value),value).toBe(false);
    expect(publicUploadPathAllowed('/avatars/normal.webp')).toBe(true);
    expect(publicUploadPathAllowed('/normal%20portrait.png')).toBe(true);
  });
  it('clamps portrait crop to real pixels at edges and rejects invalid transforms',()=> {
    expect(tokenCrop(1000,500,{centerX:0,centerY:1,zoom:2})).toEqual({left:0,top:250,width:250,height:250});
    expect(tokenCrop(1000,500,{centerX:1,centerY:0,zoom:1})).toEqual({left:500,top:0,width:500,height:500});
    for(const options of [{centerX:-1},{centerY:2},{zoom:0},{zoom:9},{zoom:NaN}])expect(()=>tokenCrop(100,100,options)).toThrow('Recorte inválido');
  });
  it('browses only configured directories and rejects traversal before filesystem access',async()=> {
    const temporary=await mkdtemp(path.join(os.tmpdir(),'nimrod-media-test-'));
    try {
      await mkdir(path.join(temporary,'tokens'));await writeFile(path.join(temporary,'tokens','allowed.png'),'fixture');await writeFile(path.join(temporary,'tokens','forbidden.svg'),'fixture');
      vi.stubEnv('ARENA_MEDIA_LIBRARY_ROOTS',JSON.stringify({game:temporary}));
      expect((await browseLibrary()).roots).toEqual(['game']);
      expect((await browseLibrary('game','tokens')).entries.map(e=>e.name)).toEqual(['allowed.png']);
      await expect(browseLibrary('game','../')).rejects.toThrow('não autorizado');
      await expect(browseLibrary('unknown')).rejects.toThrow('não autorizado');
      await expect(browseLibrary('game','C:\\private')).rejects.toThrow('não autorizado');
    } finally {
      const resolved=path.resolve(temporary),parent=path.resolve(os.tmpdir());
      if(!resolved.startsWith(parent+path.sep) || !path.basename(resolved).startsWith('nimrod-media-test-'))throw Error('Unsafe test cleanup path');
      await rm(resolved,{recursive:true,force:true});
    }
  });
});
