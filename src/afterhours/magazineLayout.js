// Stable editorial IDs: legacy pages retain their IDs even when reordered.
export const magazineOrder=[0,1,2,3,4,12,13,14,5,6,7,9,8,15,16,17,18,19,20,21,22,23,24,25,10,11];
export const magazineTitles={
 0:'From the editor',1:'Contents',2:'Letters I',3:'Letters II',4:'Letters III',
 12:'Letters IV',13:'Letters V',14:'Letters VI',5:'Penny’s web directory',6:'October pictorial',7:'Behind the scenes',
 9:'The Queen of Spades',8:'October fold-out',15:'Companion pictorial 1',16:'Companion pictorial 2',
 17:'Companion pictorial 3',18:'Companion pictorial 4',19:'Companion pictorial 5',20:'Companion pictorial 6',21:'Companion pictorial 7',
 22:'Pictorial I',23:'Pictorial II',24:'Pictorial III',25:'Anime Penny',10:'Until next time',11:'WildCard DEV'
};
export const magazineSlots=magazineOrder.filter(id=>id!==1).map(id=>[id,magazineTitles[id]]);
export const magazineStaff=['Penny','Erica','Lucy'];
export const magazineLinkLimit=40;
export function extraImageLimit(id){
 return [2,3,4,12,13,14].includes(Number(id))?2:[22,23,24].includes(Number(id))?7:Number(id)===25?19:Number(id)===6?5:Number(id)===7?8:0;
}
export function magazineHref(value){
 if(typeof value!=='string'||!value||value.length>2048||/[\\\s\u0000-\u001f\u007f]/u.test(value))return null;
 if(/^\/(?!\/)[a-zA-Z0-9/_-]+$/.test(value))return value;
 if(!/^https:\/\//i.test(value))return null;
 try{const url=new URL(value);return url.protocol==='https:'&&url.hostname&&!url.username&&!url.password?url.href:null}catch{return null}
}
