import {test, expect} from '@playwright/test';
import {createServer} from 'node:http';
import {initialProfile} from '../shared/candidate-profile';
import {emptyCapabilities, emptyParameters} from '../shared/models';
import {pdfFixture} from './material-fixtures';
import {launch, dataDir} from './o7-web-fixture';

test('one ten-page CV is routed in batches and saved only after both pass; a ten-screen site sends 8+2 images',async()=>{
  const calls:{model:string; images:number; body:string}[]=[];
  let readable=false;
  const server=createServer(async(req,res)=>{
    let body=''; for await(const part of req) body+=part;
    const request=JSON.parse(body);
    calls.push({model:request.model,images:request.messages[1].content.filter((p:{type:string})=>p.type==='image_url').length,body});
    const content=body.includes('You may instead delegate')?'{"delegate":"read_sources"}':
      body.includes('Return only JSON')?JSON.stringify({readable:readable || calls.at(-1)?.images===8,notes:'Reviewed fictional CV page 2.'}):'Reviewed site sections.';
    res.setHeader('content-type','application/json');
    res.end(JSON.stringify({choices:[{index:0,finish_reason:'stop',message:{role:'assistant',content}}]}));
  });
  await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
  const {app,page}=await launch(dataDir());
  try{
    await page.evaluate(async({url,bytes,caps,params,profile})=>{
      const api=window.career!;
      const provider=await api.ai.registry.saveProvider({name:'Test',baseUrl:url,protocol:'chat-completions',apiKey:'LOCAL'});
      if(!provider.ok)throw Error('provider');
      const pid=provider.catalog.providers[0].id;
      for(const name of ['Main','Visual']){
        const m=await api.ai.registry.saveModel({name,modelId:name,providerId:pid,protocol:'inherit',parameters:{},
          forceStream:false,parameterSupport:params,capabilities:{...caps,images:name==='Main'?'unsupported':'unknown'}});
        if(!m.ok)throw Error('model');
        const id=m.catalog.models.find(row=>row.modelId===name)!.id;
        if(name==='Main') await api.ai.registry.selectModel('resume',id,{},m.catalog.pages.resume.revision);
        else await api.savePreferences({...((await api.load()).preferences),helperModelId:id});
      }
      const file=await api.materials.stageFiles('resume',[{name:'example.pdf',bytes:Uint8Array.from(bytes)}]);
      if(!file.ok || !file.draft)throw Error('file');
      await api.materials.importPickedFiles('resume',file.draft.id,[{id:file.draft.files[0].id,purpose:'resume'}]);
      const other=await api.materials.importText('resume','evidence',{title:'Other item',text:'PRIVATE-OTHER-EVIDENCE'});
      if(!other.ok)throw Error('item');
      const item=other.items.find(i=>i.purpose==='evidence')!;
      await api.materials.select('resume',item.id,item.revision,true);
      const site='https://portfolio.example.com/';
      const images=Array.from({length:10},(_,i)=>'data:image/jpeg;base64,'+btoa('image-'+i));
      await api.profile.save({...profile,details:{allowUse:true,basic:{},lists:{个人网站:[{id:'p',values:{网址:site}}]}},
        websites:[{url:site,title:'Long page',text:'Captured project',capturedAt:new Date().toISOString(),image:images[0],extraImages:images.slice(1),coverage:'partial'}]});
    },{url:'http://127.0.0.1:'+(server.address() as {port:number}).port+'/v1',bytes:Array.from(pdfFixture(10)),caps:emptyCapabilities(),params:emptyParameters(),profile:initialProfile});
    await page.reload();
    const button=(name:string)=>page.getByRole('button',{name,exact:true});
    await button('简历设计').click();
    const card=page.locator('.cv-tile').filter({hasText:'example.pdf'});
    await card.getByRole('button',{name:'读取参考简历'}).click();
    const dialog=page.getByRole('dialog');
    await expect(button('确认读取这份简历')).toBeDisabled();
    await dialog.getByLabel('读取模型').selectOption('auto');
    await expect(dialog).toContainText('最多请求次数 4');
    await button('确认读取这份简历').click();
    await expect(dialog.getByRole('alert')).toContainText('模型未确认成功读取');
    expect(await page.evaluate(async()=>(await window.career!.materials.list('resume'))[0].reading)).toBeUndefined();
    readable=true;
    await button('确认读取这份简历').click();
    await expect(dialog).toHaveCount(0);
    const round=[['Main',0],['Visual',8],['Main',0],['Visual',2]];
    expect(calls.map(c=>[c.model,c.images])).toEqual([...round,...round]);
    expect(calls.some(c=>c.body.includes('PRIVATE-OTHER-EVIDENCE'))).toBe(false);
    await expect(card).toContainText('Reviewed fictional CV page 2.');
    await expect(card.getByRole('checkbox',{name:/发送资料/})).not.toBeChecked();
    const reused=await page.evaluate(async()=>{
      const api=window.career!.materials;
      const file=(await api.list('resume')).find(i=>i.purpose==='resume')!;
      await api.select('resume',file.id,file.revision,true);
      const withImages=await api.manifest('resume',true);
      const textOnly=await api.manifest('resume',false);
      const resume=textOnly.items.find(i=>i.purpose==='resume')!;
      return {
        images:withImages.imageCount,
        textOnlyImages:textOnly.imageCount,
        pages:resume.pages.length,
        notes:resume.reading?.notes,
        reader:file.modelRead,
      };
    });
    expect(reused).toMatchObject({images:10,textOnlyImages:0,pages:10,reader:{images:10,model:'Test / Visual'}});
    expect(reused.notes).toContain('Reviewed fictional CV page 2.');
    await page.evaluate(async()=>{
      const registry=window.career!.ai.registry;
      const catalog=await registry.catalog();
      const selected=await registry.selectModel('resume',catalog.models.find(m=>m.modelId==='Visual')!.id,{},catalog.pages.resume.revision);
      if (!selected.ok) throw Error('Could not select the visual primary model.');
    });
    await page.reload();
    await button('简历设计').click();
    await card.getByRole('button',{name:'读取参考简历'}).click();
    await expect(dialog.getByLabel('读取模型')).toHaveValue('main');
    await button('确认读取这份简历').click();
    await expect(dialog).toHaveCount(0);
    expect(calls.slice(-2).map(c=>[c.model,c.images])).toEqual([['Visual',8],['Visual',2]]);
    await page.getByRole('navigation').getByRole('button',{name:/个人履历/}).click();
    await button('网页链接读取').click();
    await page.getByLabel('解读模型').selectOption('helper');
    await button('核对解读资料').click();
    await expect(dialog).toContainText('10 张图');
    await dialog.getByText('预览本次发送内容',{exact:true}).click();
    await expect(dialog.locator('details[open] img')).toHaveCount(10);
    await button('确认发送并解读').click();
    await expect(dialog).toContainText('Reviewed site sections.');
    expect(calls.slice(-2).map(c=>c.images)).toEqual([8,2]);
    expect(calls.at(-1)?.body).toContain('Partial capture');
    expect(calls.at(-1)?.body).toContain(Buffer.from('image-9').toString('base64'));
  }finally{await app.close();server.closeAllConnections();server.close();}
});
