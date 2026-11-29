import {discoveryParts} from './discovery-model.js'
import './discovery.css'
export default function LinkedText({value,onSearch}){
 return discoveryParts(value).map((p,i)=>p.search?<button key={i} type="button" className="discovery-link" onClick={()=>onSearch(p.search,p.type)}>{p.text}</button>:<span key={i}>{p.text}</span>)
}
