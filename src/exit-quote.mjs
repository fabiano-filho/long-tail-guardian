// Read-only exact-input quote. Never constructs or submits a swap.
const USDC='EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const MINT=/^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const RAW=/^\d{1,20}$/;
const MAX_U64=18446744073709551615n;

function formatRaw(raw, decimals){
  const padded=raw.padStart(decimals+1,'0');
  if(!decimals)return padded;
  return (padded.slice(0,-decimals)+'.'+padded.slice(-decimals)).replace(/\.?0+$/, '');
}

export function toRawUnits(units,decimals){
  if(!Number.isInteger(decimals)||decimals<0||decimals>18)return null;
  const str=String(units);
  let raw;
  if(/^\d{1,20}(?:\.\d{1,18})?$/.test(str)){
    const [integer,frac='']=str.split('.');
    raw=BigInt(integer+frac.slice(0,decimals).padEnd(decimals,'0'));
  }else if(typeof units==='number'&&Number.isFinite(units)&&units>0){
    const scaled=Math.floor(units*10**decimals);
    if(!Number.isSafeInteger(scaled))return null;
    raw=BigInt(scaled);
  }else return null;
  return raw>0n&&raw<=MAX_U64?raw.toString():null;
}

export async function quoteExit({mint,units,compare=false,target},{
  request=fetch,
  key=process.env.JUPITER_API_KEY,
  allowPublic=process.env.GUARDIAN_PUBLIC_APIS==='1',
  rpc=process.env.SOLANA_RPC_URL||'https://api.mainnet-beta.solana.com',
  now=()=>new Date()
}={}){
  const coverage='Jupiter Metis routes on Solana → USDC only';
  const unavailable=reason=>({status:'unavailable',reason,coverage});
  if(!key&&!allowPublic)return unavailable('Exit quote provider is not configured.');
  if(!MINT.test(mint||'')||mint===USDC)return unavailable('This mint cannot be quoted to USDC.');
  try{
    const sol=await request(rpc,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'getTokenSupply',params:[mint]}),signal:AbortSignal.timeout(5000),redirect:'error'});
    const decimals=(await sol.json())?.result?.value?.decimals;
    const input=toRawUnits(units,decimals);
    if(!sol.ok||!input)return unavailable('Could not verify a valid amount in the mint’s smallest units.');
    async function forAmount(input){
      if(input==='0')return unavailable('Below the smallest token unit.');
      try{
        const url=new URL('https://api.jup.ag/swap/v1/quote');
        url.search=new URLSearchParams({inputMint:mint,outputMint:USDC,amount:input,swapMode:'ExactIn',slippageBps:'50'});
        const response=await request(url.href,{headers:{accept:'application/json',...(key?{'x-api-key':key}:{})},signal:AbortSignal.timeout(5000),redirect:'error'});
        const body=await response.json();
        const checkedAt=now().toISOString();
        const context={coverage,checkedAt,quantity:formatRaw(input,decimals)};
        if(!response.ok){
          if(response.status===400&&['NO_ROUTES_FOUND','COULD_NOT_FIND_ANY_ROUTE'].includes(body.errorCode))
            return {status:'no-route',reason:'No quote found in the routes consulted.',...context};
          return {...unavailable('Exit quote provider is unavailable or rejected this request.'),...context};
        }
        if(body.inputMint!==mint||body.outputMint!==USDC||body.inAmount!==input||body.swapMode!=='ExactIn'||
          !Array.isArray(body.routePlan)||!body.routePlan.length||typeof body.outAmount!=='string'||
          !RAW.test(body.outAmount)||BigInt(body.outAmount)<=0n||BigInt(body.outAmount)>MAX_U64)
          return {...unavailable('Exit quote could not be verified for this exact amount.'),...context};
        return {status:'quoted',...context,estimatedUsdc:formatRaw(body.outAmount,6)};
      }catch{
        return unavailable('Exit quote provider is temporarily unavailable.');
      }
    }
    const full=await forAmount(input);
    if(!compare||full.status!=='quoted')return full;
    const fractions=await Promise.all([25,50,75].map(async percent=>{
      const raw=BigInt(input)*BigInt(percent)/100n;
      return {percent,...await forAmount(raw.toString())};
    }));
    const result={...full,fractions};
    if(!(target>0)||Number(full.estimatedUsdc)<target)return result;
    // Probe near break-even, keeping only independently verified quotes.
    const total=BigInt(input);
    const goal=BigInt(Math.round(target*100))*10000n;
    let best=full, size=total;
    for(const row of fractions){
      if(row.status==='quoted'&&Number(row.estimatedUsdc)>=target){
        best=row;
        size=total*BigInt(row.percent)/100n;
        break;
      }
    }
    let low=0n;
    for(let attempt=0;attempt<2;attempt++){
      const output=BigInt(toRawUnits(best.estimatedUsdc,6));
      let probe=(size*goal+output-1n)/output;
      if(probe<=low)probe=(low+size)/2n;
      if(probe<=low||probe>=size)break;
      const quote=await forAmount(String(probe));
      if(quote.status!=='quoted')break;
      if(BigInt(toRawUnits(quote.estimatedUsdc,6))>=goal){best=quote;size=probe;}
      else low=probe;
    }
    result.recovery={quantity:best.quantity,remaining:formatRaw(String(total-size),decimals),
      percent:Number(size*10000n/total)/100,estimatedUsdc:best.estimatedUsdc,checkedAt:best.checkedAt};
    return result;
  }catch{
    return unavailable('Exit quote provider is temporarily unavailable.');
  }
}
