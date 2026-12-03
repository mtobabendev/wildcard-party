import {randomInt} from './pny-slots-engine.js';

export const POINTS = [4,5,6,8,9,10];
export const BETS = [10,25,50,100];
export const SIDES = ['pass','dont-pass'];
export const sideLabel = side => side === 'pass' ? 'Pass Line' : "Don't Pass";
export const rollPair = (random=randomInt) => [1+random(6),1+random(6)];

export function readRound(wallet) {
  const r=wallet.craps;
  return r && SIDES.includes(r.side) && BETS.includes(r.bet) && POINTS.includes(r.point)
    ? {side:r.side,bet:r.bet,point:r.point} : null;
}

export function resolveCraps(side,point,total) {
  if(!SIDES.includes(side)||!(point===null||POINTS.includes(point))||!Number.isInteger(total)||total<2||total>12)
    throw new RangeError('Invalid craps roll');
  const pass=side==='pass';
  if(point===null){
    if(total===7||total===11)return {outcome:pass?'win':'loss',point:null,reason:'natural'};
    if(total===12)return {outcome:pass?'loss':'push',point:null,reason:'bar-12'};
    if(total===2||total===3)return {outcome:pass?'loss':'win',point:null,reason:'craps'};
    return {outcome:'pending',point:total,reason:'point-established'};
  }
  if(total===point)return {outcome:pass?'win':'loss',point:null,reason:'point-made'};
  if(total===7)return {outcome:pass?'loss':'win',point:null,reason:'seven-out'};
  return {outcome:'pending',point,reason:'point-continues'};
}

export function applyCrapsRoll(wallet,selection,dice) {
  if(!Array.isArray(dice)||dice.length!==2||dice.some(n=>!Number.isInteger(n)||n<1||n>6))
    throw new RangeError('Invalid dice');
  const active=readRound(wallet);
  const {side,bet}=active??selection;
  if(!SIDES.includes(side)||!BETS.includes(bet))throw new RangeError('Invalid wager');
  const wager=active?0:bet;
  if(wallet.balance<wager)throw new RangeError('Insufficient PNY');
  const total=dice[0]+dice[1];
  const result=resolveCraps(side,active?.point??null,total);
  const payout=result.outcome==='win'?2*bet:result.outcome==='push'?bet:0;
  const balance=wallet.balance-wager+payout;
  if(!Number.isSafeInteger(balance)||balance<0)throw new RangeError('Balance limit');
  const craps=result.outcome==='pending'?{side,bet,point:result.point}:null;
  const entry={game:'Craps',time:Date.now(),wager,payout,balance,stake:bet,side,outcome:result.outcome,total};
  const history=wager||result.outcome!=='pending'?[entry,...wallet.history].slice(0,30):wallet.history;
  return {wallet:{...wallet,balance,history,craps},result:{...result,side,bet,payout,total,dice}};
}
