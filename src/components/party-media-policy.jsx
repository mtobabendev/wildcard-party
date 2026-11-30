import {createContext,useContext} from 'react'
export const StillMediaContext=createContext(false)
export const useStillMedia=()=>useContext(StillMediaContext)
export function initialStillMedia(){try{return localStorage.getItem('wildcard-party:still-media')==='1'}catch{return false}}
