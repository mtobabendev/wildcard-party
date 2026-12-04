// Fictional PNY only. Table conventions are fixed and documented in the UI.
export const TABLE_POINTS=[4,5,6,8,9,10];
export const CHIPS=[10,25,50,100];
const pointSet=new Set(TABLE_POINTS);
const hardPoints=[4,6,8,10];
const contracts=['pass','dont-pass','come','dont-come'];
const props=['field','big-6','big-8','any-seven','any-craps','horn'];
export const SPOT_GROUPS=[
 ['Line',[['pass','Pass line'],['dont-pass',"Don't pass"],['come','Come'],['dont-come',"Don't come"]]],
 ['Place',TABLE_POINTS.map(n=>['place-'+n,'Place '+n])],
 ['Buy',TABLE_POINTS.map(n=>['buy-'+n,'Buy '+n])],
 ['Lay',TABLE_POINTS.map(n=>['lay-'+n,'Lay '+n])],
 ['Hardways',hardPoints.map(n=>['hard-'+n,'Hard '+n])],
 ['Field & propositions',props.map((s,i)=>[s,['Field','Big 6','Big 8','Any seven','Any craps','Horn (4 chips)'][i]])],
 ['Odds',[['odds-pass','Pass odds'],['odds-dont-pass',"Don't pass odds"],...TABLE_POINTS.flatMap(n=>[['odds-come-'+n,'Come '+n+' odds'],['odds-dont-come-'+n,"Don't come "+n+' odds']])]]
];
const labels=new Map(SPOT_GROUPS.flatMap(([,spots])=>spots));
export const spotLabel=spot=>labels.get(spot)||spot;
const number=spot=>Number(spot.split('-').at(-1));
const key=b=>contracts.includes(b.spot)&&['come','dont-come'].includes(b.spot)&&b.point?b.spot+'@'+b.point:b.spot;
export const betKey=key;
export const removable=b=>!contracts.includes(b.spot);
const parent=(table,spot)=>{
 if(spot==='odds-pass'||spot==='odds-dont-pass')return table.bets.find(b=>b.spot===spot.slice(5)&&b.point);
 if(spot.startsWith('odds-come-')||spot.startsWith('odds-dont-come-'))return table.bets.find(b=>b.spot===spot.slice(5,spot.lastIndexOf('-'))&&b.point===number(spot));
 return undefined;
};
export function readTable(wallet){
 const t=wallet?.crapsTable;
 if(t && (t.point===null||pointSet.has(t.point))&&Array.isArray(t.bets))return {point:t.point,bets:t.bets.map(b=>({...b}))};
 const r=wallet?.craps;
 if(r&&['pass','dont-pass'].includes(r.side)&&pointSet.has(r.point)&&CHIPS.includes(r.bet))return {point:r.point,bets:[{spot:r.side,stake:r.bet,point:r.point}]};
 return {point:null,bets:[]};
}
export const heldTotal=table=>table.bets.reduce((sum,b)=>sum+b.stake,0);
export function availableSpots(table){
 return SPOT_GROUPS.flatMap(([,spots])=>spots.map(([spot])=>spot)).filter(spot=>{
  if(spot.startsWith('odds-'))return !!parent(table,spot)&&!table.bets.some(b=>b.spot===spot);
  if(spot==='pass'||spot==='dont-pass')return table.point===null&&!table.bets.some(b=>b.spot===spot);
  if(spot==='come'||spot==='dont-come')return table.point!==null;
  return !table.bets.some(b=>b.spot===spot);
 });
}
const validStake=(spot,n)=>Number.isSafeInteger(n)&&n>=10&&n<=1000&&n%5===0&&(spot!=='horn'||n%20===0);
export function validTableAction(action){
 if(!action||action.game!=='craps-table'||Object.keys(action).length!==3||!Array.isArray(action.add)||!Array.isArray(action.remove)||action.add.length>60||action.remove.length>60)return false;
 const seen=new Set();
 for(const b of action.add){
  if(!b||Object.keys(b).length!==2||!labels.has(b.spot)||seen.has(b.spot)||!validStake(b.spot,b.stake))return false;
  seen.add(b.spot);
 }
 return action.remove.every(x=>typeof x==='string'&&labels.has(x))&&new Set(action.remove).size===action.remove.length;
}
const trueOdds=n=>[4,10].includes(n)?[2,1]:[5,9].includes(n)?[3,2]:[6,5];
const placeOdds=n=>[4,10].includes(n)?[9,5]:[5,9].includes(n)?[7,5]:[7,6];
function win(stake,ratio=[1,1],fee=0){return stake+Math.max(0,Math.floor(stake*ratio[0]/ratio[1])-fee);}
function decision(b,point,dice){
 const {spot,stake}=b,total=dice[0]+dice[1],n=number(spot);
 const pending={outcome:'pending',payout:0,bet:b};
 const lose={outcome:'loss',payout:0};
 const paid=(ratio=[1,1],fee=0)=>({outcome:'win',payout:win(stake,ratio,fee)});
 const push={outcome:'push',payout:stake};
 if(contracts.includes(spot)){
  const pass=spot==='pass'||spot==='come';
  if(!b.point){
   if([7,11].includes(total))return pass?paid():lose;
   if(total===12)return pass?lose:push;
   if([2,3].includes(total))return pass?lose:paid();
   return {...pending,bet:{...b,point:total}};
  }
  if(total===b.point)return pass?paid():lose;
  if(total===7)return pass?lose:paid();
  return pending;
 }
 if(spot.startsWith('odds-')){
  const p=b.point;
  const dont=spot.includes('dont-');
  if(spot.startsWith('odds-come-')&&point===null)return total===7||total===p?push:pending;
  if(total!==7&&total!==p)return pending;
  if((dont&&total!==7)||(!dont&&total===7))return lose;
  const ratio=trueOdds(p);
  return paid(dont?[ratio[1],ratio[0]]:ratio);
 }
 if(spot.startsWith('place-')||spot.startsWith('buy-')||spot.startsWith('lay-')){
  const lay=spot.startsWith('lay-'),buy=spot.startsWith('buy-');
  if(point===null&&!lay)return pending;
  if(total!==7&&total!==n)return pending;
  if((lay&&total!==7)||(!lay&&total===7))return lose;
  if(!lay&&!buy)return paid(placeOdds(n));
  const ratio=trueOdds(n),r=lay?[ratio[1],ratio[0]]:ratio;
  const fee=Math.ceil((lay?stake*r[0]/r[1]:stake)*.05);
  return paid(r,fee);
 }
 if(spot.startsWith('hard-')){
  if(point===null)return pending;
  if(total===7)return lose;
  if(total!==n)return pending;
  return dice[0]===dice[1]?paid([n===6||n===8?9:7,1]):lose;
 }
 if(spot.startsWith('big-'))return total===n?paid():total===7?lose:pending;
 if(spot==='field')return [2,3,4,9,10,11,12].includes(total)?paid([total===2||total===12?2:1,1]):lose;
 if(spot==='any-seven')return total===7?paid([4,1]):lose;
 if(spot==='any-craps')return [2,3,12].includes(total)?paid([7,1]):lose;
 if(spot==='horn')return [2,3,11,12].includes(total)?{outcome:'win',payout:win(stake/4,[total===2||total===12?30:15,1])}:lose;
 throw new RangeError('Unknown table wager');
}
export function applyTableRoll(wallet,action,dice){
 if(!validTableAction(action)||!Array.isArray(dice)||dice.length!==2||dice.some(n=>!Number.isInteger(n)||n<1||n>6))throw new RangeError('Invalid table roll');
 const table=readTable(wallet),remove=new Set(action.remove),taken=[];
 for(const spot of remove){
  const b=table.bets.find(b=>b.spot===spot&&removable(b));
  if(!b)throw new RangeError('Cannot remove that wager');
  taken.push(b);
 }
 table.bets=table.bets.filter(b=>!taken.includes(b));
 const refund=taken.reduce((n,b)=>n+b.stake,0);
 const allowed=new Set(availableSpots(table));
 for(const add of action.add){
  if(!allowed.has(add.spot))throw new RangeError('That spot is not open');
  const p=parent(table,add.spot);
  if(p&&add.stake>p.stake*3)throw new RangeError('Odds limited to 3 times the flat stake');
  table.bets.push({...add,point:p?.point??null});
 }
 const wager=action.add.reduce((n,b)=>n+b.stake,0);
 if(wallet.balance+refund<wager)throw new RangeError('Insufficient PNY');
 const total=dice[0]+dice[1],results=[],next=[];
 for(const b of table.bets){
  const r=decision(b,table.point,dice);
  results.push({spot:b.spot,point:b.point,stake:b.stake,outcome:r.outcome,payout:r.payout});
  if(r.outcome==='pending')next.push(r.bet);
 }
 const point=table.point===null?(pointSet.has(total)?total:null):(total===7||total===table.point?null:table.point);
 const payout=results.reduce((n,r)=>n+r.payout,refund);
 const balance=wallet.balance-wager+payout;
 if(!Number.isSafeInteger(balance)||balance<0)throw new RangeError('Balance limit');
 const crapsTable={point,bets:next};
 const result={dice,total,point,wager,payout,refund,held:heldTotal(crapsTable),bets:results};
 const history=[{game:'Craps table',time:Date.now(),wager,payout,balance,total,held:result.held},...wallet.history].slice(0,30);
 return {wallet:{...wallet,balance,history,craps:null,crapsTable},result};
}
