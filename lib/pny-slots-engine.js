export const STARTING_BALANCE = 6666;
export const WALLET_KEY = 'wildcard-pennycoin-wallet-v1';
export const SYMBOLS = [
  ['black-cat','Black cat',11,[4,10,25],'🐈‍⬛'],
  ['kiss','Kiss',12,[4,10,20],'💋'],
  ['heart','Heart',11,[5,15,40],'♥'],
  ['dice','Dice',10,[5,12,35],'🎲'],
  ['trident','Trident',11,[4,10,25],'♆'],
  ['lucky-seven','Lucky seven',9,[8,20,60],'7'],
  ['tarot-moon','Tarot moon',8,[10,30,100],'☾'],
  ['pny-coin','PennyCoin',7,[8,25,80],'PNY'],
  ['crowned-skull','Crowned skull',4,[15,50,150],'☠'],
  ['wild-penny','Wild Penny',14,[20,75,250],'WILD'],
  ['hellfire-jackpot','Hellfire jackpot',1,[25,100,500],'🔥'],
  ['tarot-scatter','Tarot scatter',2,null,'SCATTER'],
].map(([id,label,weight,pays,mark])=>({id,label,weight,pays,mark}));
export const TOTAL_WEIGHT = SYMBOLS.reduce((n,s)=>n+s.weight,0);
export const PAYLINES = [
 [1,1,1,1,1],[0,0,0,0,0],[2,2,2,2,2],[0,1,2,1,0],[2,1,0,1,2],
 [0,0,1,2,2],[2,2,1,0,0],[1,0,1,2,1],[1,2,1,0,1],[0,1,1,1,0],
];
export function randomInt(max) {
  const a=new Uint32Array(1), limit=Math.floor(2**32/max)*max;
  do { globalThis.crypto.getRandomValues(a); } while(a[0]>=limit);
  return a[0]%max;
}
export function drawSymbol(random=randomInt) {
  let n=random(TOTAL_WEIGHT);
  for(const s of SYMBOLS){if(n<s.weight)return s.id;n-=s.weight;}
  throw new RangeError('Invalid random result');
}
export const makeGrid = (random=randomInt)=>Array.from({length:5},()=>Array.from({length:3},()=>drawSymbol(random)));
export function lineWin(ids) {
  let best=null;
  for(const s of SYMBOLS) {
    if(!s.pays)continue;
    let count=0;
    const allowWild=s.id!=='hellfire-jackpot' && s.id!=='wild-penny';
    for(const id of ids){
      if(id===s.id || (allowWild && id==='wild-penny'))count++; else break;
    }
    if(count<2 || (count===2 && s.id==='hellfire-jackpot'))continue;
    const multiplier=count===2?2:s.pays[count-3];
    if(!best || multiplier>best.multiplier)best={symbol:s.id,count,multiplier};
  }
  return best;
}
export function settleSpin(grid,bet,lines) {
  if(!Number.isSafeInteger(bet)||bet<1||![1,5,10].includes(lines))throw new RangeError('Invalid wager');
  const wins=PAYLINES.slice(0,lines).flatMap((rows,i)=>{
    const win=lineWin(rows.map((row,col)=>grid[col][row]));
    return win?[{...win,line:i+1,payout:win.multiplier*bet}]:[];
  });
  const scatter=grid.flat().filter(s=>s==='tarot-scatter').length;
  const wager=bet*lines;
  const bonus=scatter>=3?2*wager:0;
  return {wager,wins,scatter,bonus,payout:wins.reduce((n,w)=>n+w.payout,bonus)};
}
export function readWallet(storage) {
  try{
    const data=JSON.parse((storage ?? globalThis.localStorage).getItem(WALLET_KEY));
    if(data && Number.isSafeInteger(data.balance) && data.balance>=0 && Array.isArray(data.history))return data;
  }catch{}
  return {balance:STARTING_BALANCE,history:[]};
}
export function applySpin(wallet,result) {
  if(wallet.balance<result.wager)throw new RangeError('Insufficient PNY');
  const balance=wallet.balance-result.wager+result.payout;
  if(!Number.isSafeInteger(balance))throw new RangeError('Balance limit');
  return {...wallet,balance,history:[{game:'Lucky 666',time:Date.now(),wager:result.wager,payout:result.payout,balance},...wallet.history].slice(0,30)};
}
