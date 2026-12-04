import test from 'node:test'
import assert from 'node:assert/strict'
import {applyTableRoll,readTable,heldTotal,validTableAction,availableSpots,TABLE_POINTS} from '../lib/pny-table-engine.js'
const fresh=()=>({balance:6666,history:[]})
const play=(w,dice,add=[],remove=[])=>applyTableRoll(w,{game:'craps-table',add,remove},dice)
const bet=(spot,stake=10)=>({spot,stake})
const point=(n,bets=[])=>({...fresh(),crapsTable:{point:n,bets}})
const rolls=Array.from({length:36},(_,i)=>[1+Math.floor(i/6),1+i%6])
const profit=(stake,n,d)=>Math.floor(stake*n/d)
test('every come-out total settles both flat contracts and point correctly',()=>{
 for(const dice of rolls){
  const n=dice[0]+dice[1],r=play(fresh(),dice,[bet('pass'),bet('dont-pass')])
  const expected=[7,11].includes(n)?20:[2,3].includes(n)?20:n===12?10:0
  assert.equal(r.result.payout,expected)
  assert.equal(r.wallet.balance,6646+expected)
  assert.equal(r.result.point,TABLE_POINTS.includes(n)?n:null)
  assert.equal(r.result.held,TABLE_POINTS.includes(n)?20:0)
 }
})
test('field, horn and proposition bets settle all 36 rolls independently',()=>{
 for(const dice of rolls){
  const n=dice[0]+dice[1],r=play(fresh(),dice,[bet('field'),bet('any-seven'),bet('any-craps'),bet('horn',40)])
  const field=[2,12].includes(n)?30:[3,4,9,10,11].includes(n)?20:0
  const seven=n===7?50:0,craps=[2,3,12].includes(n)?80:0,horn=[2,12].includes(n)?310:[3,11].includes(n)?160:0
  assert.equal(r.result.payout,field+seven+craps+horn);assert.equal(r.result.held,0);assert.equal(r.wallet.balance,6596+r.result.payout)
 }
})
test('place, buy and lay payouts across all six point numbers',()=>{
 for(const n of TABLE_POINTS){
  const dice=rolls.find(d=>d[0]+d[1]===n),ratio=[4,10].includes(n)?[2,1]:[5,9].includes(n)?[3,2]:[6,5],place=[4,10].includes(n)?[9,5]:[5,9].includes(n)?[7,5]:[7,6]
  const add=[bet('place-'+n,100),bet('buy-'+n,100),bet('lay-'+n,100)]
  const r=play(point(8),dice,add)
  assert.equal(r.result.payout,200+profit(100,...place)+profit(100,...ratio)-5);assert.equal(r.result.held,0)
  const loss=play(point(8),[1,6],add)
  assert.equal(loss.result.payout,100+profit(100,ratio[1],ratio[0])-Math.ceil(100*ratio[1]/ratio[0]*.05));assert.equal(loss.result.held,0)
 }
})
test('hardways, big 6/8, off-state and removable wager behavior',()=>{
 const a=play(fresh(),[3,3],[bet('hard-6'),bet('place-6'),bet('big-6')])
 assert.equal(a.result.payout,20);assert.equal(a.result.held,20);assert.equal(a.result.point,6)
 const b=play(a.wallet,[2,4]);assert.equal(b.result.payout,21);assert.equal(b.result.held,0)
 const c=play(point(5),[3,3],[bet('hard-6'),bet('big-6')]);assert.equal(c.result.payout,120)
 const d=play(point(5),[2,2],[bet('hard-4')]);assert.equal(d.result.payout,80)
 const e=play(point(5),[1,1],[bet('place-8')]);assert.equal(e.result.held,10)
 const f=play(e.wallet,[1,6],[],['place-8']);assert.equal(f.result.refund,10);assert.equal(f.wallet.balance,6666)
})
test('legacy contract migration, line odds, and held balance survive JSON and slot history',()=>{
 const old={balance:6656,history:[],craps:{side:'pass',bet:10,point:4}}
 assert.equal(heldTotal(readTable(old)),10)
 const r=play(JSON.parse(JSON.stringify(old)),[2,2],[bet('odds-pass',30)])
 assert.equal(r.result.payout,110);assert.equal(r.wallet.balance,6736);assert.equal(r.wallet.craps,null);assert.equal(r.result.point,null)
 const d=play(point(4,[{spot:'dont-pass',stake:10,point:4}]),[1,6],[bet('odds-dont-pass',20)])
 assert.equal(d.result.payout,50)
 assert.throws(()=>play(old,[1,1],[bet('odds-pass',50)]),/Odds limited/)
})
test('come and dont come move independently; come odds off and refunded at come-out',()=>{
 const r=play(point(5),[2,2],[bet('come'),bet('dont-come')])
 assert.deepEqual(readTable(r.wallet).bets.map(x=>x.point),[4,4])
 const s=play(r.wallet,[2,3],[bet('odds-come-4',20),bet('odds-dont-come-4',20)])
 assert.equal(s.result.point,null);assert.equal(s.result.held,60)
 const t=play(s.wallet,[2,2]);assert.equal(t.result.payout,40);assert.equal(t.result.held,0)
})
test('reject invalid actions, insufficient balance, contract take-down and forged rolls',()=>{
 assert.equal(validTableAction({game:'craps-table',add:[bet('horn',10)],remove:[]}),false)
 assert.equal(validTableAction({game:'craps-table',add:[bet('field'),bet('field')],remove:[]}),false)
 assert.equal(validTableAction({game:'craps-table',add:[{spot:'field',stake:10,payout:1e9}],remove:[]}),false)
 assert.throws(()=>play({...fresh(),balance:0},[1,1],[bet('field')]),/Insufficient/)
 assert.throws(()=>play(fresh(),[0,2]),/Invalid/)
 assert.throws(()=>play(point(5,[{spot:'pass',stake:10,point:5}]),[1,6],[],['pass']),/Cannot remove/)
 assert.throws(()=>play(fresh(),[1,1],[bet('come')]),/not open/)
 assert.equal(availableSpots(readTable(fresh())).length>0,true)
})
