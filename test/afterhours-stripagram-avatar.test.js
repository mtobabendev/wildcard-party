import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext,Script} from 'node:vm'
const html=readFileSync(new URL('../public/stripagram/index.html',import.meta.url),'utf8')
test('StripaGram profile avatar expands and collapses for every creator without replacing media',()=>{
 const source=html.slice(html.indexOf('function profileAvatar('),html.indexOf('function renderProfile('))
 for(const who of ['penny','kandy','ashley']){
  const result=runInNewContext(`
    let avatarExpanded=false;
    const people={penny:{name:'Penny'},kandy:{name:'Kandy'},ashley:{name:'Ashley'}};
    const media={who};
    const ring=()=>media;
    const button=(text,cls,onclick)=>({onclick,attrs:{},append(x){this.child=x},setAttribute(k,v){this.attrs[k]=v}});
    const top={expanded:false,classList:{toggle(k,v){top.expanded=v}}};
    ${source}
    const b=profileAvatar(who,top);
    const initial=[top.expanded,b.attrs['aria-pressed'],b.attrs['aria-label']];
    b.onclick();
    const open=[top.expanded,b.attrs['aria-pressed'],b.attrs['aria-label'],b.child===media];
    b.onclick();
    ({initial,open,closed:[top.expanded,b.attrs['aria-pressed'],b.child===media]})
  `,{who});
  const name=who[0].toUpperCase()+who.slice(1);
  assert.equal(JSON.stringify(result.initial),JSON.stringify([false,'false','Enlarge '+name+' profile picture']));
  assert.equal(JSON.stringify(result.open),JSON.stringify([true,'true','Reduce '+name+' profile picture',true]));
  assert.equal(JSON.stringify(result.closed),JSON.stringify([false,'false',true]));
 }
 assert.match(html,/top\.append\(profileAvatar\(person,top\),info\)/)
 assert.match(html,/if\(person!==who\)avatarExpanded=false/)
 assert.match(html,/if\(v!=='profile'\)avatarExpanded=false/)
 assert.match(html,/width:min\(100%,320px\)/)
 assert.doesNotThrow(()=>new Script(html.match(/<script>([\s\S]*?)<\/script>/)[1]))
})

test('profile creator rail reuses animated avatars without changing static collaboration badges',()=>{
 const railSource=html.split('\n').find(line=>line.includes("const rail=node('div','creator-rail')"))
 assert.ok(railSource)
 const source=html.slice(html.indexOf('function publicDirectorMedia('),html.indexOf('function publicPostImage('))
 const assetSource=html.slice(html.indexOf('function getAsset('),html.indexOf('const clipDimensions='))
 const result=runInNewContext(`
  const people={penny:{name:'Penny',mark:'♠'},jenna:{name:'Jenna',mark:'J',poster:'/jenna.webp',avatarIntro:'/jenna.mp4'},beth:{name:'Beth',mark:'B'},annie:{name:'Annie',mark:'A'},erica:{name:'Erica',mark:'E'}};
  const person='erica', card={append(x){this.rail=x}}, visited=[];
  const managed=new Map([
   ['penny',{content:{avatarId:'video'},media:[{id:'video',type:'video/mp4',hasThumbnail:true}]}],
   ['beth',{content:{avatarId:'image'},media:[{id:'image',type:'image/webp'}]}]
  ]);
  const mediaUrl=id=>'/media/'+id,thumbnailUrl=id=>mediaUrl(id)+'?thumbnail=1';
  const node=(tag,cls,text)=>({tag,cls,text,children:[],append(...items){this.children.push(...items)},setAttribute(){}});
  const button=(text,cls,onclick)=>({...node('button',cls,text),onclick});
  const document={createTextNode:text=>({tag:'text',text})};
  const window={matchMedia:()=>({matches:false})};
  const decorativeSource=(el,src)=>{el.source=src};
  const profile=who=>visited.push(who);
  ${assetSource}
  ${source}
  ${railSource}
  const circles=card.rail.children.map(b=>b.children[0].children[0].children[0]);
  card.rail.children[1].onclick();
  ({circles,visited})
 `,{})
 const [penny,jenna,beth,annie]=result.circles
 assert.equal(penny.tag,'video');assert.equal(penny.source,'/media/video');assert.equal(penny.poster,'/media/video?thumbnail=1')
 assert.equal(jenna.tag,'video');assert.equal(jenna.source,'/jenna.mp4');assert.equal(jenna.poster,'/jenna.webp')
 for(const avatar of [penny,jenna]){assert.equal(avatar.muted,true);assert.equal(avatar.loop,true);assert.equal(avatar.playsInline,true)}
 assert.equal(beth.tag,'img');assert.equal(beth.src,'/media/image')
 assert.equal(annie.tag,'text');assert.equal(annie.text,'A')
 assert.equal(result.circles.length,4);assert.equal(result.visited.join(','),'jenna')
 assert.match(html,/function collaboratorBand\(p\)\{[\s\S]*?b\.append\(staticRing\(who\)/)
})
